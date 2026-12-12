use std::collections::HashMap;

use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::chile::income::RentSpec;
use crate::domain::entities::{
    ApplicationStatus, DocumentType, DocumentUploadStatus, EmploymentType, LandlordDecision,
    LandlordShare, ParticipantRole, PlanTier, RentCurrency, VerificationCheck,
};
use crate::domain::error::DomainError;
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::handlers::intake::checklist_for_employment;
use crate::http::handlers::triage::{
    compute_application_metrics, participant_verified_or_declared_income,
    summarize_checks_with_metrics, CommercialSummaryData, IncomeTrendRow, VerificationSummary,
    DEFAULT_UF_VALUE_CLP,
};
use crate::http::state::AppState;
use crate::infrastructure::auth::{
    generate_token, hash_secret, sign_jwt_for_audience, verify_jwt_for_audience, verify_secret,
    JWT_AUD_FICHA_VIEW,
};

const MAX_PIN_ATTEMPTS_PER_WINDOW: u64 = 5;
const FICHA_VIEW_TOKEN_TTL_SECS: i64 = 60 * 60 * 2;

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
    pub plan_tier: PlanTier,
    pub show_watermark: bool,
}

#[derive(Debug, Serialize)]
pub struct FichaPropertySummary {
    pub title: String,
    pub comuna: String,
    pub rent_amount: i64,
    pub rent_currency: RentCurrency,
    pub common_expenses_clp: i64,
}

#[derive(Debug, Serialize)]
pub struct FichaApplicantSummary {
    pub full_name: String,
    pub employment_type: EmploymentType,
    pub verified_monthly_income_clp: i64,
    pub rent_to_income_ratio: f64,
    pub meets_requirements: bool,
    pub employer_name: Option<String>,
    pub tenure_months: Option<u32>,
    pub afp_paid_months_12m: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct FichaCoParticipantSummary {
    pub full_name: String,
    pub role: ParticipantRole,
    pub employment_type: EmploymentType,
    pub verified_income_clp: Option<i64>,
    pub summary_note: Option<String>,
}

/// Executive 1-page Ficha payload aligned 1-to-1 with `frontend/src/features/landlord/api.ts`
/// and `specs/05-module5-ficha-landlord.md`.
#[derive(Debug, Serialize)]
pub struct FichaPayload {
    pub share_id: Uuid,
    pub application_id: Uuid,
    pub include_raw_docs: bool,
    pub landlord_decision: LandlordDecision,
    pub landlord_comment: Option<String>,
    pub decided_at: Option<DateTime<Utc>>,
    pub broker: FichaBrokerBranding,
    pub property: FichaPropertySummary,
    pub applicant: FichaApplicantSummary,
    pub income_trend: Vec<IncomeTrendRow>,
    pub co_participants: Vec<FichaCoParticipantSummary>,
    pub commercial_summary: Option<CommercialSummaryData>,
    pub verification_checks: Vec<VerificationCheck>,
    pub summary: VerificationSummary,
    pub broker_notes: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct PublicFichaResponse {
    pub pin_required: bool,
    pub expired: bool,
    pub ficha: Option<FichaPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_token: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UnlockFichaRequest {
    pub pin: String,
}

#[derive(Debug, Serialize)]
pub struct BundleFileItem {
    pub display_name: String,
    pub doc_type: DocumentType,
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
    let docs = state.repo.list_documents_by_application(app.id).await?;
    let extractions = state.repo.list_extractions_by_application(app.id).await?;
    let metrics = compute_application_metrics(&property, &participants, &docs, &extractions);

    let primary_name = participants
        .iter()
        .find(|p| p.role == ParticipantRole::Primary)
        .map(|p| p.full_name.clone())
        .unwrap_or_else(|| "Postulante".to_string());

    let share_url = format!("{}/ficha/{share_token}", state.config.public_base_url());
    let whatsapp_message = match metrics.income_ratio {
        Some(ratio) if ratio > 0.0 => format!(
            "Hola, te comparto la Ficha del Postulante para {} ({primary_name}, renta verificada {ratio:.1}x). Puedes revisarla y aprobar en 1 clic aquí: {share_url}",
            property.title
        ),
        _ => format!(
            "Hola, te comparto la Ficha del Postulante para {} ({primary_name}). Puedes revisarla y aprobar en 1 clic aquí: {share_url}",
            property.title
        ),
    };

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
            view_token: None,
        }));
    }

    let ficha =
        build_ficha_payload(&state, share.broker_id, share.application_id, Some(&share)).await?;
    Ok(Json(PublicFichaResponse {
        pin_required: false,
        expired: false,
        ficha: Some(ficha),
        view_token: None,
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

    let view_token = sign_jwt_for_audience(
        share.id,
        &format!("ficha:{share_token}"),
        JWT_AUD_FICHA_VIEW,
        &state.config.jwt_secret(),
        FICHA_VIEW_TOKEN_TTL_SECS,
    )?;

    let ficha =
        build_ficha_payload(&state, share.broker_id, share.application_id, Some(&share)).await?;
    Ok(Json(PublicFichaResponse {
        pin_required: false,
        expired: false,
        ficha: Some(ficha),
        view_token: Some(view_token),
    }))
}

pub async fn get_public_ficha_bundle(
    State(state): State<AppState>,
    Path(share_token): Path<String>,
    headers: HeaderMap,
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

    verify_share_view_token_if_pin_set(&state, &share, &headers)?;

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

    let valid_docs: Vec<_> = docs
        .iter()
        .filter(|d| d.upload_status == DocumentUploadStatus::Valid && !d.storage_path.is_empty())
        .collect();

    let mut type_totals: HashMap<(Uuid, DocumentType), usize> = HashMap::new();
    for d in &valid_docs {
        *type_totals
            .entry((d.participant_id, d.doc_type))
            .or_insert(0) += 1;
    }

    let mut type_indices: HashMap<(Uuid, DocumentType), usize> = HashMap::new();
    let expires_in = 600;
    let mut files = Vec::with_capacity(valid_docs.len());
    for doc in valid_docs {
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
        let total_for_type = type_totals
            .get(&(doc.participant_id, doc.doc_type))
            .copied()
            .unwrap_or(1);
        let next_idx = {
            let entry = type_indices
                .entry((doc.participant_id, doc.doc_type))
                .or_insert(0);
            *entry += 1;
            *entry
        };

        let display_name = if total_for_type > 1 || doc.doc_type == DocumentType::Liquidacion {
            format!(
                "{role_prefix}{}_{next_idx}.{ext}",
                doc.doc_type.bundle_filename_prefix()
            )
        } else {
            format!(
                "{role_prefix}{}.{ext}",
                doc.doc_type.bundle_filename_prefix()
            )
        };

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
    headers: HeaderMap,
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

    verify_share_view_token_if_pin_set(&state, &share, &headers)?;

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

fn verify_share_view_token_if_pin_set(
    state: &AppState,
    share: &LandlordShare,
    headers: &HeaderMap,
) -> Result<(), ApiError> {
    if share.pin_hash.is_none() {
        return Ok(());
    }

    let raw_auth = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::unauthorized("Se requiere desbloquear la Ficha con PIN"))?;

    let token = raw_auth
        .strip_prefix("Bearer ")
        .or_else(|| raw_auth.strip_prefix("bearer "))
        .ok_or_else(|| ApiError::unauthorized("Token de visualización inválido"))?;

    let claims =
        verify_jwt_for_audience(token.trim(), &state.config.jwt_secret(), JWT_AUD_FICHA_VIEW)?;
    let expected_scope = format!("ficha:{}", share.share_token);
    if claims.sub != share.id || claims.user_id != expected_scope {
        return Err(ApiError::unauthorized(
            "Token de visualización no corresponde a esta Ficha",
        ));
    }

    Ok(())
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
    let docs = state.repo.list_documents_by_application(app.id).await?;
    let extractions = state.repo.list_extractions_by_application(app.id).await?;
    let checks = state.repo.list_verification_checks(app.id).await?;

    let primary = participants
        .iter()
        .find(|p| p.role == ParticipantRole::Primary)
        .ok_or_else(|| ApiError::not_found("Postulante principal no encontrado"))?;

    let metrics = compute_application_metrics(&property, &participants, &docs, &extractions);
    let summary =
        summarize_checks_with_metrics(&checks, metrics.verified_income_clp, metrics.income_ratio);

    let fallback_declared = primary.declared_income_clp.unwrap_or(0)
        + if property.rules.allow_co_applicant {
            participants
                .iter()
                .filter(|p| p.role == ParticipantRole::CoApplicant)
                .filter_map(|p| p.declared_income_clp)
                .sum::<i64>()
        } else {
            0
        };
    let effective_income_clp = metrics.verified_income_clp.unwrap_or(fallback_declared);

    let obligation_clp = RentSpec {
        rent_amount: property.rent_amount as f64,
        rent_currency: property.rent_currency,
        uf_value_clp: Some(DEFAULT_UF_VALUE_CLP),
        common_expenses_clp: property.common_expenses_clp,
        include_common_expenses: property.rules.include_gc,
    }
    .monthly_obligation_clp()
    .unwrap_or(1)
    .max(1);

    let effective_ratio = metrics
        .income_ratio
        .unwrap_or_else(|| (effective_income_clp as f64) / (obligation_clp as f64));

    let meets_requirements =
        summary.active_red_count == 0 && effective_ratio + 1e-6 >= property.rules.income_multiplier;

    let co_participants: Vec<FichaCoParticipantSummary> = participants
        .iter()
        .filter(|p| p.role != ParticipantRole::Primary)
        .map(|p| {
            let req_docs =
                checklist_for_employment(p.employment_type, &property.rules.required_docs);
            let valid_count = req_docs
                .iter()
                .filter(|dt| {
                    docs.iter().any(|d| {
                        d.participant_id == p.id
                            && d.doc_type == **dt
                            && d.upload_status == DocumentUploadStatus::Valid
                    })
                })
                .count();
            FichaCoParticipantSummary {
                full_name: p.full_name.clone(),
                role: p.role,
                employment_type: p.employment_type,
                verified_income_clp: participant_verified_or_declared_income(
                    p,
                    &docs,
                    &extractions,
                ),
                summary_note: Some(format!(
                    "{valid_count}/{} documentos verificados",
                    req_docs.len()
                )),
            }
        })
        .collect();

    Ok(FichaPayload {
        share_id: share.map(|s| s.id).unwrap_or_else(Uuid::nil),
        application_id: app.id,
        include_raw_docs: share.map(|s| s.include_raw_docs).unwrap_or(false),
        landlord_decision: share
            .map(|s| s.landlord_decision)
            .unwrap_or(LandlordDecision::Pending),
        landlord_comment: share.and_then(|s| s.landlord_comment.clone()),
        decided_at: share.and_then(|s| s.decided_at),
        broker: FichaBrokerBranding {
            full_name: broker.full_name,
            agency_name: broker.agency_name,
            whatsapp_phone: broker.whatsapp_phone,
            logo_url: broker.logo_url,
            plan_tier: broker.plan_tier,
            show_watermark: broker.plan_tier != PlanTier::Pro,
        },
        property: FichaPropertySummary {
            title: property.title,
            comuna: property.comuna,
            rent_amount: property.rent_amount,
            rent_currency: property.rent_currency,
            common_expenses_clp: property.common_expenses_clp,
        },
        applicant: FichaApplicantSummary {
            full_name: primary.full_name.clone(),
            employment_type: primary.employment_type,
            verified_monthly_income_clp: effective_income_clp,
            rent_to_income_ratio: effective_ratio,
            meets_requirements,
            employer_name: metrics.employer_name,
            tenure_months: metrics.tenure_months,
            afp_paid_months_12m: metrics.afp_months_paid,
        },
        income_trend: metrics.income_trend,
        co_participants,
        commercial_summary: metrics.commercial_summary,
        verification_checks: checks,
        summary,
        broker_notes: app.broker_notes,
    })
}
