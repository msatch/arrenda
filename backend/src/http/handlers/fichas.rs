use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::entities::{
    Application, ApplicationStatus, DocumentUploadStatus, LandlordDecision, LandlordShare,
    Participant, ParticipantRole, PlanTier, Property, VerificationCheck,
};
use crate::domain::error::DomainError;
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::handlers::triage::{summarize_checks, VerificationSummary};
use crate::http::state::AppState;
use crate::infrastructure::auth::{generate_token, hash_secret, verify_secret};

const MAX_PIN_ATTEMPTS_PER_WINDOW: u64 = 5;

#[derive(Debug, Deserialize)]
pub struct CreateFichaRequest {
    pub pin: Option<String>,
    #[serde(default)]
    pub include_raw_docs: bool,
    #[serde(default = "default_expiry_days")]
    pub expires_in_days: i64,
}

fn default_expiry_days() -> i64 {
    14
}

#[derive(Debug, Serialize)]
pub struct CreateFichaResponse {
    pub share: LandlordShare,
    pub share_url: String,
    pub whatsapp_message: String,
}

#[derive(Debug, Serialize)]
pub struct FichaBrokerBranding {
    pub full_name: String,
    pub agency_name: Option<String>,
    pub whatsapp_phone: String,
    pub logo_url: Option<String>,
    pub show_watermark: bool,
}

#[derive(Debug, Serialize)]
pub struct FichaPayload {
    pub broker: FichaBrokerBranding,
    pub property: Property,
    pub application: Application,
    pub participants: Vec<Participant>,
    pub verification_checks: Vec<VerificationCheck>,
    pub summary: VerificationSummary,
    pub include_raw_docs: bool,
    pub landlord_decision: LandlordDecision,
    pub landlord_comment: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct PublicFichaResponse {
    pub pin_required: bool,
    pub expired: bool,
    pub ficha: Option<FichaPayload>,
}

#[derive(Debug, Deserialize)]
pub struct UnlockFichaRequest {
    pub pin: String,
}

#[derive(Debug, Serialize)]
pub struct BundleFileItem {
    pub display_name: String,
    pub doc_type: crate::domain::entities::DocumentType,
    pub download_url: String,
    pub expires_in_seconds: u64,
}

#[derive(Debug, Serialize)]
pub struct FichaBundleResponse {
    pub files: Vec<BundleFileItem>,
}

#[derive(Debug, Deserialize)]
pub struct LandlordDecisionRequest {
    pub landlord_decision: LandlordDecision,
    pub landlord_comment: Option<String>,
}

pub async fn create_ficha(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(application_id): Path<Uuid>,
    Json(req): Json<CreateFichaRequest>,
) -> Result<(StatusCode, Json<CreateFichaResponse>), ApiError> {
    let mut app = state
        .repo
        .find_application_by_id(auth.broker_id, application_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let property = state
        .repo
        .find_property_by_id(auth.broker_id, app.property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    // Credit gating: charge 1 credit on the first Ficha generated for this application.
    let existing_shares = state
        .repo
        .list_landlord_shares_by_application(app.id)
        .await?;
    if existing_shares.is_empty() {
        state.repo.decrement_broker_credit(auth.broker_id).await?;
    }

    let pin_hash = match req.pin.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(pin) => {
            if !(4..=6).contains(&pin.len()) || !pin.chars().all(|c| c.is_ascii_digit()) {
                return Err(ApiError::validation(
                    "El PIN debe tener entre 4 y 6 dígitos numéricos",
                ));
            }
            Some(hash_secret(pin))
        }
        None => None,
    };

    let days = req.expires_in_days.clamp(1, 30);
    let now = Utc::now();
    let expires_at = now + Duration::days(days);
    let share_token = generate_token(24);

    let share = LandlordShare {
        id: Uuid::new_v4(),
        application_id: app.id,
        broker_id: auth.broker_id,
        share_token: share_token.clone(),
        pin_hash,
        include_raw_docs: req.include_raw_docs,
        expires_at,
        landlord_decision: LandlordDecision::Pending,
        landlord_comment: None,
        decided_at: None,
        created_at: now,
    };
    let created = state.repo.create_landlord_share(&share).await?;

    app.status = ApplicationStatus::SentToLandlord;
    state.repo.update_application(&app).await?;

    let _ = state
        .sessions
        .put_item(
            &format!("SHARE#{share_token}"),
            "META",
            &serde_json::json!({
                "application_id": app.id,
                "share_id": created.id,
            }),
            Some(expires_at.timestamp()),
        )
        .await;

    let participants = state.repo.list_participants_by_application(app.id).await?;
    let primary_name = participants
        .iter()
        .find(|p| p.role == ParticipantRole::Primary)
        .map(|p| p.full_name.clone())
        .unwrap_or_else(|| "Postulante".to_string());

    let share_url = format!("{}/ficha/{share_token}", state.config.public_base_url());
    let whatsapp_message = format!(
        "Hola, te comparto la Ficha del Postulante para {} ({primary_name}). Puedes revisarla y aprobar en 1 clic aquí: {share_url}",
        property.title
    );

    Ok((
        StatusCode::CREATED,
        Json(CreateFichaResponse {
            share: created,
            share_url,
            whatsapp_message,
        }),
    ))
}

pub async fn preview_ficha(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(application_id): Path<Uuid>,
) -> Result<Json<FichaPayload>, ApiError> {
    let payload = build_ficha_payload(&state, auth.broker_id, application_id, None).await?;
    Ok(Json(payload))
}

pub async fn get_public_ficha(
    State(state): State<AppState>,
    Path(share_token): Path<String>,
) -> Result<Json<PublicFichaResponse>, ApiError> {
    let share = state
        .repo
        .find_landlord_share_by_token(&share_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Ficha del Postulante no encontrada"))?;

    if share.expires_at < Utc::now() {
        return Err(ApiError::from(DomainError::Expired(
            "Este enlace ha expirado. Solicita uno nuevo a tu corredor.".to_string(),
        )));
    }

    if share.pin_hash.is_some() {
        return Ok(Json(PublicFichaResponse {
            pin_required: true,
            expired: false,
            ficha: None,
        }));
    }

    let ficha =
        build_ficha_payload(&state, share.broker_id, share.application_id, Some(&share)).await?;
    Ok(Json(PublicFichaResponse {
        pin_required: false,
        expired: false,
        ficha: Some(ficha),
    }))
}

pub async fn unlock_public_ficha(
    State(state): State<AppState>,
    Path(share_token): Path<String>,
    Json(req): Json<UnlockFichaRequest>,
) -> Result<Json<PublicFichaResponse>, ApiError> {
    let share = state
        .repo
        .find_landlord_share_by_token(&share_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Ficha del Postulante no encontrada"))?;

    if share.expires_at < Utc::now() {
        return Err(ApiError::from(DomainError::Expired(
            "Este enlace ha expirado. Solicita uno nuevo a tu corredor.".to_string(),
        )));
    }

    let rl_pk = format!("RATELIMIT#ficha_pin#{share_token}");
    let window = Utc::now().timestamp() / 900;
    let rl_sk = format!("WINDOW#{window}");
    let attempts = state
        .sessions
        .get_item(&rl_pk, &rl_sk)
        .await
        .ok()
        .flatten()
        .and_then(|v| v.get("count").and_then(|c| c.as_u64()))
        .unwrap_or(0);

    if attempts >= MAX_PIN_ATTEMPTS_PER_WINDOW {
        return Err(ApiError::from(DomainError::RateLimited(
            "Demasiados intentos de PIN. Intenta nuevamente en 15 minutos.".to_string(),
        )));
    }

    let ok = share
        .pin_hash
        .as_deref()
        .map(|h| verify_secret(req.pin.trim(), h))
        .unwrap_or(true);

    if !ok {
        let ttl = (Utc::now() + Duration::minutes(15)).timestamp();
        let _ = state
            .sessions
            .put_item(
                &rl_pk,
                &rl_sk,
                &serde_json::json!({ "count": attempts + 1 }),
                Some(ttl),
            )
            .await;
        return Err(ApiError::unauthorized("PIN incorrecto"));
    }

    let ficha =
        build_ficha_payload(&state, share.broker_id, share.application_id, Some(&share)).await?;
    Ok(Json(PublicFichaResponse {
        pin_required: false,
        expired: false,
        ficha: Some(ficha),
    }))
}

pub async fn get_public_ficha_bundle(
    State(state): State<AppState>,
    Path(share_token): Path<String>,
) -> Result<Json<FichaBundleResponse>, ApiError> {
    let share = state
        .repo
        .find_landlord_share_by_token(&share_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Ficha del Postulante no encontrada"))?;

    if share.expires_at < Utc::now() {
        return Err(ApiError::from(DomainError::Expired(
            "Este enlace ha expirado. Solicita uno nuevo a tu corredor.".to_string(),
        )));
    }

    if !share.include_raw_docs {
        return Err(ApiError::forbidden(
            "El corredor no habilitó la descarga de documentos de respaldo para esta Ficha",
        ));
    }

    let participants = state
        .repo
        .list_participants_by_application(share.application_id)
        .await?;
    let docs = state
        .repo
        .list_documents_by_application(share.application_id)
        .await?;
    let bucket = state
        .config
        .docs_bucket
        .clone()
        .unwrap_or_else(|| format!("arrenda-{}-applicant-docs", state.config.stage));

    let expires_in = 600;
    let mut files = Vec::new();
    for (idx, doc) in docs
        .iter()
        .filter(|d| d.upload_status == DocumentUploadStatus::Valid)
        .enumerate()
    {
        let role_prefix = participants
            .iter()
            .find(|p| p.id == doc.participant_id)
            .map(|p| match p.role {
                ParticipantRole::Primary => "",
                ParticipantRole::CoApplicant => "Copostulante_",
                ParticipantRole::Aval => "Aval_",
            })
            .unwrap_or("");
        let ext = doc.storage_path.rsplit('.').next().unwrap_or("pdf");
        let display_name = format!(
            "{role_prefix}{}_{}.{ext}",
            doc.doc_type.bundle_filename_prefix(),
            idx + 1
        );
        let download_url = state
            .storage
            .presign_download_url(&bucket, &doc.storage_path, expires_in)
            .await?;

        files.push(BundleFileItem {
            display_name,
            doc_type: doc.doc_type,
            download_url,
            expires_in_seconds: expires_in,
        });
    }

    Ok(Json(FichaBundleResponse { files }))
}

pub async fn submit_landlord_decision(
    State(state): State<AppState>,
    Path(share_token): Path<String>,
    Json(req): Json<LandlordDecisionRequest>,
) -> Result<Json<LandlordShare>, ApiError> {
    if req.landlord_decision == LandlordDecision::Pending {
        return Err(ApiError::validation(
            "La decisión debe ser approved, more_info o rejected",
        ));
    }

    let mut share = state
        .repo
        .find_landlord_share_by_token(&share_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Ficha del Postulante no encontrada"))?;

    if share.expires_at < Utc::now() {
        return Err(ApiError::from(DomainError::Expired(
            "Este enlace ha expirado. Solicita uno nuevo a tu corredor.".to_string(),
        )));
    }

    share.landlord_decision = req.landlord_decision;
    share.landlord_comment = req.landlord_comment;
    share.decided_at = Some(Utc::now());
    let updated_share = state.repo.update_landlord_share(&share).await?;

    if let Some(mut app) = state
        .repo
        .find_application_by_id(share.broker_id, share.application_id)
        .await?
    {
        match req.landlord_decision {
            LandlordDecision::Approved => {
                app.status = ApplicationStatus::Approved;
                let _ = state.repo.update_application(&app).await;
            }
            LandlordDecision::Rejected => {
                app.status = ApplicationStatus::Rejected;
                let _ = state.repo.update_application(&app).await;
            }
            LandlordDecision::MoreInfo | LandlordDecision::Pending => {}
        }
    }

    Ok(Json(updated_share))
}

async fn build_ficha_payload(
    state: &AppState,
    broker_id: Uuid,
    application_id: Uuid,
    share: Option<&LandlordShare>,
) -> Result<FichaPayload, ApiError> {
    let broker = state
        .repo
        .find_broker_by_id(broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;

    let app = state
        .repo
        .find_application_by_id(broker_id, application_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let property = state
        .repo
        .find_property_by_id(broker_id, app.property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    let participants = state.repo.list_participants_by_application(app.id).await?;
    let checks = state.repo.list_verification_checks(app.id).await?;
    let summary = summarize_checks(&checks);

    Ok(FichaPayload {
        broker: FichaBrokerBranding {
            full_name: broker.full_name,
            agency_name: broker.agency_name,
            whatsapp_phone: broker.whatsapp_phone,
            logo_url: broker.logo_url,
            show_watermark: broker.plan_tier != PlanTier::Pro,
        },
        property,
        application: app,
        participants,
        verification_checks: checks,
        summary,
        include_raw_docs: share.map(|s| s.include_raw_docs).unwrap_or(false),
        landlord_decision: share
            .map(|s| s.landlord_decision)
            .unwrap_or(LandlordDecision::Pending),
        landlord_comment: share.and_then(|s| s.landlord_comment.clone()),
    })
}
