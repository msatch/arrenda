use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::chile::rut::Rut;
use crate::domain::entities::{
    Application, ApplicationStatus, AvalPolicy, Document, DocumentType, DocumentUploadStatus,
    EmploymentType, Extraction, Participant, ParticipantRole, Property, PropertyRules,
    PropertyStatus, RentCurrency,
};
use crate::domain::extraction::{DocumentExtractionInput, UploadSanityInput};
use crate::http::error::ApiError;
use crate::http::handlers::properties::PublicPropertyBroker;
use crate::http::handlers::triage::recompute_application_checks;
use crate::http::state::AppState;
use crate::infrastructure::auth::generate_token;

const DEFAULT_UF_VALUE_CLP: f64 = 38_500.0;
const MAX_UPLOAD_BYTES: u64 = 15 * 1024 * 1024;

#[derive(Debug, Deserialize)]
pub struct PreQualifyRequest {
    pub full_name: String,
    pub whatsapp_phone: String,
    pub email: String,
    pub rut: Option<String>,
    pub desired_move_in_date: Option<String>,
    #[serde(default = "default_occupants")]
    pub occupants_count: u32,
    #[serde(default)]
    pub has_pets: bool,
    pub pet_details: Option<String>,
    pub employment_type: EmploymentType,
    pub declared_income_clp: i64,
    #[serde(default)]
    pub will_complement_income: bool,
    pub partner_declared_income_clp: Option<i64>,
    #[serde(default)]
    pub has_aval: bool,
    #[serde(default)]
    pub consent_accepted: bool,
}

fn default_occupants() -> u32 {
    1
}

#[derive(Debug, Serialize)]
pub struct PreQualifyResponse {
    pub application: Application,
    pub participant: Participant,
    pub prequal_passed: bool,
    pub resume_token: String,
    pub message: String,
    pub soft_filter_reasons: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ParticipantSummary {
    pub id: Uuid,
    pub role: ParticipantRole,
    pub employment_type: EmploymentType,
    pub full_name: String,
    pub delegate_url: Option<String>,
    pub required_docs_count: usize,
    pub valid_docs_count: usize,
}

#[derive(Debug, Serialize)]
pub struct DelegateProgressSummary {
    pub participant_id: Uuid,
    pub full_name: String,
    pub role: ParticipantRole,
    pub employment_type: EmploymentType,
    pub delegate_token: Option<String>,
    pub completed_docs: usize,
    pub required_docs: usize,
}

#[derive(Debug, Serialize)]
pub struct ResumeApplicationResponse {
    pub application: Application,
    pub property: Property,
    pub broker: PublicPropertyBroker,
    pub primary_participant: Participant,
    pub participants: Vec<Participant>,
    pub documents: Vec<Document>,
    pub required_docs: Vec<DocumentType>,
    pub checklist: Vec<DocumentType>,
    pub delegate_summaries: Vec<DelegateProgressSummary>,
    pub participants_summary: Vec<ParticipantSummary>,
}

#[derive(Debug, Serialize)]
pub struct ConsentResponse {
    pub consent_accepted_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateDelegateRequest {
    pub role: ParticipantRole,
    pub employment_type: EmploymentType,
    pub full_name: String,
    pub email: Option<String>,
    pub whatsapp_phone: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CreateDelegateResponse {
    pub participant: Participant,
    pub delegate_token: String,
    pub delegate_url: String,
}

#[derive(Debug, Serialize)]
pub struct DelegatePropertySummary {
    pub title: String,
    pub comuna: String,
    pub rules: PropertyRules,
}

#[derive(Debug, Serialize)]
pub struct DelegatePortalResponse {
    pub participant: Participant,
    pub property: DelegatePropertySummary,
    pub broker: PublicPropertyBroker,
    pub documents: Vec<Document>,
    pub required_docs: Vec<DocumentType>,
    pub checklist: Vec<DocumentType>,
    pub consent_accepted: bool,
    pub consent_accepted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize)]
pub struct PresignUploadRequest {
    pub token_type: String,
    pub token: String,
    pub participant_id: Uuid,
    pub doc_type: DocumentType,
    pub mime_type: String,
    pub file_size_bytes: u64,
}

#[derive(Debug, Serialize)]
pub struct PresignUploadResponse {
    pub document_id: Uuid,
    pub upload_url: String,
    pub storage_path: String,
    pub expires_in_seconds: u64,
}

#[derive(Debug, Deserialize)]
pub struct CompleteUploadRequest {
    pub token_type: String,
    pub token: String,
}

#[derive(Debug, Serialize)]
pub struct CompleteUploadResponse {
    pub document: Document,
    pub sanity_feedback: Option<String>,
}

pub async fn submit_prequalification(
    State(state): State<AppState>,
    Path(slug): Path<String>,
    Json(req): Json<PreQualifyRequest>,
) -> Result<(StatusCode, Json<PreQualifyResponse>), ApiError> {
    let property = state
        .repo
        .find_property_by_slug(&slug)
        .await?
        .filter(|p| p.status == PropertyStatus::Active)
        .ok_or_else(|| ApiError::not_found("Propiedad no disponible o no encontrada"))?;

    let normalized_rut = match req.rut.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(raw) => Some(Rut::parse(raw)?.formatted()),
        None => None,
    };

    let rent_clp = match property.rent_currency {
        RentCurrency::Clp => property.rent_amount as f64,
        RentCurrency::Uf => (property.rent_amount as f64) * DEFAULT_UF_VALUE_CLP,
    };
    let obligation = rent_clp
        + if property.rules.include_gc {
            property.common_expenses_clp as f64
        } else {
            0.0
        };
    let required_income = obligation * property.rules.income_multiplier;
    let combined_declared = req.declared_income_clp
        + if property.rules.allow_co_applicant && req.will_complement_income {
            req.partner_declared_income_clp.unwrap_or(0)
        } else {
            0
        };

    let pets_ok = !req.has_pets || property.pets_allowed;
    let income_ok = (combined_declared as f64) >= (required_income * 0.85)
        || req.will_complement_income
        || req.has_aval;
    let aval_ok = property.rules.aval_policy != AvalPolicy::AlwaysRequired || req.has_aval;
    let prequal_passed = pets_ok && income_ok && aval_ok;

    let mut soft_filter_reasons = Vec::new();
    if !pets_ok {
        soft_filter_reasons.push("La propiedad no admite mascotas.".to_string());
    }
    if !income_ok {
        soft_filter_reasons.push(format!(
            "La renta declarada no alcanza el criterio mínimo de {:.1}x.",
            property.rules.income_multiplier
        ));
    }
    if !aval_ok {
        soft_filter_reasons
            .push("Esta propiedad requiere contar con aval / codeudor solidario.".to_string());
    }

    let resume_token = generate_token(24);
    let now = Utc::now();
    let app_id = Uuid::new_v4();
    let status = if prequal_passed {
        ApplicationStatus::IncompleteDocs
    } else {
        ApplicationStatus::Prequalifying
    };

    let prequal_answers = serde_json::json!({
        "desired_move_in_date": req.desired_move_in_date,
        "occupants_count": req.occupants_count,
        "has_pets": req.has_pets,
        "pet_details": req.pet_details,
        "will_complement_income": req.will_complement_income,
        "partner_declared_income_clp": req.partner_declared_income_clp,
        "has_aval": req.has_aval,
    });

    let app = Application {
        id: app_id,
        property_id: property.id,
        broker_id: property.broker_id,
        status,
        prequal_passed: Some(prequal_passed),
        prequal_answers,
        resume_token: resume_token.clone(),
        consent_accepted_at: if req.consent_accepted {
            Some(now)
        } else {
            None
        },
        broker_notes: None,
        created_at: now,
    };
    let created_app = state.repo.create_application(&app).await?;

    let participant = Participant {
        id: Uuid::new_v4(),
        application_id: created_app.id,
        broker_id: property.broker_id,
        role: ParticipantRole::Primary,
        employment_type: req.employment_type,
        full_name: req.full_name.trim().to_string(),
        rut: normalized_rut,
        email: Some(req.email.trim().to_string()),
        whatsapp_phone: Some(req.whatsapp_phone.trim().to_string()),
        declared_income_clp: Some(req.declared_income_clp.max(0)),
        delegate_token: None,
        created_at: now,
    };
    let created_participant = state.repo.create_participant(&participant).await?;

    let ttl_30d = (now + Duration::days(30)).timestamp();
    let _ = state
        .sessions
        .put_item(
            &format!("SESSION#{resume_token}"),
            "META",
            &serde_json::json!({ "application_id": created_app.id }),
            Some(ttl_30d),
        )
        .await;

    let message = if prequal_passed {
        "Pre-calificación aprobada. Ahora puedes subir tus documentos.".to_string()
    } else {
        "Recibimos tus datos; el corredor revisará tu postulación y te contactará por WhatsApp."
            .to_string()
    };

    Ok((
        StatusCode::CREATED,
        Json(PreQualifyResponse {
            application: created_app,
            participant: created_participant,
            prequal_passed,
            resume_token,
            message,
            soft_filter_reasons,
        }),
    ))
}

pub async fn get_resume_application(
    State(state): State<AppState>,
    Path(resume_token): Path<String>,
) -> Result<Json<ResumeApplicationResponse>, ApiError> {
    let app = state
        .repo
        .find_application_by_resume_token(&resume_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let property = state
        .repo
        .find_property_by_id(app.broker_id, app.property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    let broker = state
        .repo
        .find_broker_by_id(app.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;

    let participants = state.repo.list_participants_by_application(app.id).await?;
    let primary = participants
        .iter()
        .find(|p| p.role == ParticipantRole::Primary)
        .cloned()
        .ok_or_else(|| ApiError::not_found("Postulante principal no encontrado"))?;

    let primary_docs = state.repo.list_documents_by_participant(primary.id).await?;
    let checklist =
        checklist_for_employment(primary.employment_type, &property.rules.required_docs);

    let mut summaries = Vec::with_capacity(participants.len());
    let mut delegate_summaries = Vec::new();
    for p in &participants {
        let docs = state.repo.list_documents_by_participant(p.id).await?;
        let req_docs = checklist_for_employment(p.employment_type, &property.rules.required_docs);
        let valid_count = req_docs
            .iter()
            .filter(|dt| {
                docs.iter()
                    .any(|d| d.doc_type == **dt && d.upload_status == DocumentUploadStatus::Valid)
            })
            .count();
        let delegate_url = p
            .delegate_token
            .as_ref()
            .map(|t| format!("{}/delegate/{t}", state.config.public_base_url()));

        if p.role != ParticipantRole::Primary {
            delegate_summaries.push(DelegateProgressSummary {
                participant_id: p.id,
                full_name: p.full_name.clone(),
                role: p.role,
                employment_type: p.employment_type,
                delegate_token: p.delegate_token.clone(),
                completed_docs: valid_count,
                required_docs: req_docs.len(),
            });
        }

        summaries.push(ParticipantSummary {
            id: p.id,
            role: p.role,
            employment_type: p.employment_type,
            full_name: p.full_name.clone(),
            delegate_url,
            required_docs_count: req_docs.len(),
            valid_docs_count: valid_count,
        });
    }

    Ok(Json(ResumeApplicationResponse {
        application: app,
        property,
        broker: PublicPropertyBroker {
            full_name: broker.full_name,
            agency_name: broker.agency_name,
            whatsapp_phone: broker.whatsapp_phone,
            logo_url: broker.logo_url,
        },
        primary_participant: primary,
        participants,
        documents: primary_docs,
        required_docs: checklist.clone(),
        checklist,
        delegate_summaries,
        participants_summary: summaries,
    }))
}

pub async fn accept_consent(
    State(state): State<AppState>,
    Path(resume_token): Path<String>,
) -> Result<Json<ConsentResponse>, ApiError> {
    let mut app = state
        .repo
        .find_application_by_resume_token(&resume_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let accepted_at = app.consent_accepted_at.unwrap_or_else(Utc::now);
    app.consent_accepted_at = Some(accepted_at);
    state.repo.update_application(&app).await?;

    Ok(Json(ConsentResponse {
        consent_accepted_at: accepted_at,
    }))
}

pub async fn add_delegate_participant(
    State(state): State<AppState>,
    Path(resume_token): Path<String>,
    Json(req): Json<CreateDelegateRequest>,
) -> Result<(StatusCode, Json<CreateDelegateResponse>), ApiError> {
    if req.role == ParticipantRole::Primary {
        return Err(ApiError::validation(
            "Solo se pueden agregar participantes con rol co_applicant o aval",
        ));
    }
    if req.full_name.trim().is_empty() {
        return Err(ApiError::validation(
            "El nombre del co-postulante o aval es obligatorio",
        ));
    }

    let app = state
        .repo
        .find_application_by_resume_token(&resume_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let delegate_token = generate_token(24);
    let now = Utc::now();
    let participant = Participant {
        id: Uuid::new_v4(),
        application_id: app.id,
        broker_id: app.broker_id,
        role: req.role,
        employment_type: req.employment_type,
        full_name: req.full_name.trim().to_string(),
        rut: None,
        email: req.email,
        whatsapp_phone: req.whatsapp_phone,
        declared_income_clp: None,
        delegate_token: Some(delegate_token.clone()),
        created_at: now,
    };
    let created = state.repo.create_participant(&participant).await?;

    let ttl_30d = (now + Duration::days(30)).timestamp();
    let _ = state
        .sessions
        .put_item(
            &format!("DELEGATE#{delegate_token}"),
            "META",
            &serde_json::json!({
                "application_id": app.id,
                "participant_id": created.id,
            }),
            Some(ttl_30d),
        )
        .await;

    let delegate_url = format!(
        "{}/delegate/{delegate_token}",
        state.config.public_base_url()
    );
    Ok((
        StatusCode::CREATED,
        Json(CreateDelegateResponse {
            participant: created,
            delegate_token,
            delegate_url,
        }),
    ))
}

/// Strictly isolated delegate portal — exposes ONLY that delegate's checklist & documents.
pub async fn get_delegate_portal(
    State(state): State<AppState>,
    Path(delegate_token): Path<String>,
) -> Result<Json<DelegatePortalResponse>, ApiError> {
    let participant = state
        .repo
        .find_participant_by_delegate_token(&delegate_token)
        .await?
        .ok_or_else(|| ApiError::not_found("Enlace de aval o co-postulante no encontrado"))?;

    let app = state
        .repo
        .find_application_by_id(participant.broker_id, participant.application_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let property = state
        .repo
        .find_property_by_id(app.broker_id, app.property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    let broker = state
        .repo
        .find_broker_by_id(app.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;

    let docs = state
        .repo
        .list_documents_by_participant(participant.id)
        .await?;
    let checklist =
        checklist_for_employment(participant.employment_type, &property.rules.required_docs);

    Ok(Json(DelegatePortalResponse {
        participant,
        property: DelegatePropertySummary {
            title: property.title,
            comuna: property.comuna,
            rules: property.rules,
        },
        broker: PublicPropertyBroker {
            full_name: broker.full_name,
            agency_name: broker.agency_name,
            whatsapp_phone: broker.whatsapp_phone,
            logo_url: broker.logo_url,
        },
        documents: docs,
        required_docs: checklist.clone(),
        checklist,
        consent_accepted: false,
        consent_accepted_at: None,
    }))
}

pub async fn presign_document_upload(
    State(state): State<AppState>,
    Json(req): Json<PresignUploadRequest>,
) -> Result<(StatusCode, Json<PresignUploadResponse>), ApiError> {
    if req.file_size_bytes == 0 || req.file_size_bytes > MAX_UPLOAD_BYTES {
        return Err(ApiError::validation(
            "El archivo debe pesar entre 1 byte y 15 MB",
        ));
    }

    let ext = match req.mime_type.as_str() {
        "application/pdf" => "pdf",
        "image/jpeg" => "jpg",
        "image/png" => "png",
        _ => {
            return Err(ApiError::validation(
                "Tipo de archivo no permitido (solo PDF, JPG o PNG)",
            ));
        }
    };

    let (broker_id, application_id, participant_id) =
        resolve_upload_scope(&state, &req.token_type, &req.token, req.participant_id).await?;

    let doc_id = Uuid::new_v4();
    let storage_path = format!("{broker_id}/{application_id}/{participant_id}/{doc_id}.{ext}");
    let bucket = state
        .config
        .docs_bucket
        .clone()
        .unwrap_or_else(|| format!("arrenda-{}-applicant-docs", state.config.stage));

    let expires_in = 600;
    let upload_url = state
        .storage
        .presign_upload_url(&bucket, &storage_path, &req.mime_type, expires_in)
        .await?;

    let now = Utc::now();
    let doc = Document {
        id: doc_id,
        participant_id,
        broker_id,
        doc_type: req.doc_type,
        storage_path: storage_path.clone(),
        mime_type: req.mime_type,
        upload_status: DocumentUploadStatus::Uploaded,
        rejection_reason: None,
        uploaded_at: now,
        expires_at: now + Duration::days(30),
    };
    state.repo.create_document(&doc).await?;

    Ok((
        StatusCode::CREATED,
        Json(PresignUploadResponse {
            document_id: doc_id,
            upload_url,
            storage_path,
            expires_in_seconds: expires_in,
        }),
    ))
}

pub async fn complete_document_upload(
    State(state): State<AppState>,
    Path(document_id): Path<Uuid>,
    Json(req): Json<CompleteUploadRequest>,
) -> Result<Json<CompleteUploadResponse>, ApiError> {
    let mut doc = state
        .repo
        .find_document_by_id(document_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Documento no encontrado"))?;

    let (_broker_id, application_id, _participant_id) =
        resolve_upload_scope(&state, &req.token_type, &req.token, doc.participant_id).await?;

    let job_pk = format!("JOB#{}", doc.id);
    let job_ttl = (Utc::now() + Duration::days(7)).timestamp();
    let _ = state
        .sessions
        .put_item(
            &job_pk,
            "STATUS",
            &serde_json::json!({
                "application_id": application_id,
                "document_id": doc.id,
                "status": "processing",
            }),
            Some(job_ttl),
        )
        .await;

    let sanity = state
        .extractor
        .classify_upload(&UploadSanityInput {
            document_id: doc.id,
            expected_doc_type: doc.doc_type,
            storage_path: doc.storage_path.clone(),
            mime_type: doc.mime_type.clone(),
        })
        .await?;

    let mut sanity_feedback = if !sanity.is_readable {
        doc.upload_status = DocumentUploadStatus::RejectedUnreadable;
        doc.rejection_reason = sanity.rejection_reason.clone();
        sanity.rejection_reason
    } else if !sanity.matches_expected_type {
        doc.upload_status = DocumentUploadStatus::WrongType;
        doc.rejection_reason = sanity.rejection_reason.clone();
        sanity.rejection_reason
    } else {
        doc.upload_status = DocumentUploadStatus::Valid;
        doc.rejection_reason = None;
        None
    };

    let updated_doc = state.repo.update_document(&doc).await?;

    if updated_doc.upload_status == DocumentUploadStatus::Valid {
        let participants = state
            .repo
            .list_participants_by_application(application_id)
            .await?;
        if let Some(participant) = participants
            .iter()
            .find(|p| p.id == updated_doc.participant_id)
        {
            let extracted = state
                .extractor
                .extract_document(&DocumentExtractionInput {
                    document_id: updated_doc.id,
                    doc_type: updated_doc.doc_type,
                    storage_path: updated_doc.storage_path.clone(),
                    mime_type: updated_doc.mime_type.clone(),
                    participant_name: participant.full_name.clone(),
                    participant_rut: participant.rut.clone(),
                    declared_income_clp: participant.declared_income_clp,
                })
                .await?;

            let extraction_entity = Extraction {
                id: Uuid::new_v4(),
                document_id: updated_doc.id,
                broker_id: updated_doc.broker_id,
                schema_version: extracted.schema_version,
                raw_json: extracted.raw_json,
                confidence: extracted.confidence,
                extracted_at: Utc::now(),
            };
            state.repo.create_extraction(&extraction_entity).await?;

            if updated_doc.doc_type == DocumentType::Liquidacion && sanity_feedback.is_none() {
                let participant_docs = state
                    .repo
                    .list_documents_by_participant(participant.id)
                    .await?;
                let all_extractions = state
                    .repo
                    .list_extractions_by_application(application_id)
                    .await?;
                let periods: Vec<String> = all_extractions
                    .iter()
                    .filter(|ext| {
                        participant_docs.iter().any(|d| {
                            d.id == ext.document_id
                                && d.doc_type == DocumentType::Liquidacion
                                && d.upload_status == DocumentUploadStatus::Valid
                        })
                    })
                    .filter_map(|ext| {
                        ext.raw_json
                            .get("period_ym")
                            .and_then(|v| v.as_str())
                            .map(ToOwned::to_owned)
                    })
                    .collect();
                sanity_feedback = detect_missing_paystub_months_feedback(&periods);
            }
        }

        let _ = state
            .sessions
            .put_item(
                &job_pk,
                "STATUS",
                &serde_json::json!({
                    "application_id": application_id,
                    "document_id": updated_doc.id,
                    "status": "completed",
                }),
                Some(job_ttl),
            )
            .await;

        let _ = recompute_application_checks(&state, updated_doc.broker_id, application_id).await;
    } else {
        let _ = state
            .sessions
            .put_item(
                &job_pk,
                "STATUS",
                &serde_json::json!({
                    "application_id": application_id,
                    "document_id": updated_doc.id,
                    "status": "failed",
                    "reason": updated_doc.rejection_reason,
                }),
                Some(job_ttl),
            )
            .await;
    }

    Ok(Json(CompleteUploadResponse {
        document: updated_doc,
        sanity_feedback,
    }))
}

fn detect_missing_paystub_months_feedback(periods: &[String]) -> Option<String> {
    let mut parsed: Vec<(i32, u32)> = periods
        .iter()
        .filter_map(|p| {
            let mut parts = p.split('-');
            let y = parts.next()?.parse::<i32>().ok()?;
            let m = parts.next()?.parse::<u32>().ok()?;
            if (1..=12).contains(&m) {
                Some((y, m))
            } else {
                None
            }
        })
        .collect();

    parsed.sort_unstable();
    parsed.dedup();

    if parsed.len() < 2 {
        return None;
    }

    let first = parsed[0];
    let last = *parsed.last()?;
    let start_idx = first.0 * 12 + (first.1 as i32 - 1);
    let end_idx = last.0 * 12 + (last.1 as i32 - 1);

    if end_idx - start_idx > 12 {
        return None;
    }

    let mut missing = Vec::new();
    for idx in start_idx..=end_idx {
        let ym = (idx.div_euclid(12), (idx.rem_euclid(12) + 1) as u32);
        if !parsed.contains(&ym) {
            missing.push(spanish_month_label(ym.0, ym.1));
        }
    }

    if missing.is_empty() {
        return None;
    }

    let present_labels: Vec<String> = parsed
        .iter()
        .map(|(y, m)| spanish_month_label(*y, *m))
        .collect();
    Some(format!(
        "Detectamos liquidaciones de {}; falta {}.",
        present_labels.join(" y "),
        missing.join(", ")
    ))
}

fn spanish_month_label(year: i32, month: u32) -> String {
    let name = match month {
        1 => "Enero",
        2 => "Febrero",
        3 => "Marzo",
        4 => "Abril",
        5 => "Mayo",
        6 => "Junio",
        7 => "Julio",
        8 => "Agosto",
        9 => "Septiembre",
        10 => "Octubre",
        11 => "Noviembre",
        12 => "Diciembre",
        _ => "Mes",
    };
    format!("{name} {year}")
}

async fn resolve_upload_scope(
    state: &AppState,
    token_type: &str,
    token: &str,
    participant_id: Uuid,
) -> Result<(Uuid, Uuid, Uuid), ApiError> {
    match token_type {
        "resume" => {
            let app = state
                .repo
                .find_application_by_resume_token(token)
                .await?
                .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;
            let participants = state.repo.list_participants_by_application(app.id).await?;
            let exists = participants.iter().any(|p| p.id == participant_id);
            if !exists {
                return Err(ApiError::forbidden(
                    "Participante no pertenece a esta postulación",
                ));
            }
            Ok((app.broker_id, app.id, participant_id))
        }
        "delegate" => {
            let participant = state
                .repo
                .find_participant_by_delegate_token(token)
                .await?
                .ok_or_else(|| ApiError::not_found("Enlace de delegado no encontrado"))?;
            if participant.id != participant_id {
                return Err(ApiError::forbidden(
                    "El enlace privado solo permite subir documentos del delegado asignado",
                ));
            }
            Ok((
                participant.broker_id,
                participant.application_id,
                participant.id,
            ))
        }
        _ => Err(ApiError::validation(
            "token_type debe ser 'resume' o 'delegate'",
        )),
    }
}

pub fn checklist_for_employment(
    employment_type: EmploymentType,
    property_required: &[DocumentType],
) -> Vec<DocumentType> {
    let defaults: Vec<DocumentType> = match employment_type {
        EmploymentType::Dependent => vec![
            DocumentType::Cedula,
            DocumentType::Liquidacion,
            DocumentType::Afp12m,
            DocumentType::DicomCmf,
        ],
        EmploymentType::Independent => vec![
            DocumentType::Cedula,
            DocumentType::CarpetaSii,
            DocumentType::F22,
            DocumentType::DicomCmf,
        ],
        EmploymentType::Mixed => vec![
            DocumentType::Cedula,
            DocumentType::Liquidacion,
            DocumentType::Afp12m,
            DocumentType::CarpetaSii,
            DocumentType::DicomCmf,
        ],
    };

    if property_required.is_empty() {
        return defaults;
    }

    let mut result = Vec::new();
    for dt in defaults {
        if property_required.contains(&dt)
            || matches!(
                dt,
                DocumentType::Cedula | DocumentType::CarpetaSii | DocumentType::F22
            )
        {
            result.push(dt);
        }
    }
    result
}
