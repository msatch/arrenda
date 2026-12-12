use axum::extract::{Path, Query, State};
use axum::Json;
use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::chile::income::RentSpec;
use crate::domain::chile::verification::{
    AfpContributionRecord, CommercialReportRecord, PaystubRecord, VerificationInput,
};
use crate::domain::entities::{
    Application, ApplicationStatus, Document, DocumentType, DocumentUploadStatus, Extraction,
    LandlordShare, Participant, ParticipantRole, Property, VerificationCheck, VerificationSeverity,
};
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::handlers::intake::checklist_for_employment;
use crate::http::state::AppState;

const DEFAULT_UF_VALUE_CLP: f64 = 38_500.0;

#[derive(Debug, Deserialize)]
pub struct ListApplicationsQuery {
    pub status: Option<ApplicationStatus>,
}

#[derive(Debug, Serialize)]
pub struct ApplicationSummary {
    pub application: Application,
    pub primary_name: String,
    pub primary_email: Option<String>,
    pub primary_whatsapp: Option<String>,
    pub valid_docs_count: usize,
    pub required_docs_count: usize,
    pub red_count: usize,
    pub amber_count: usize,
    pub pass_count: usize,
}

#[derive(Debug, Serialize)]
pub struct ListApplicationsResponse {
    pub items: Vec<ApplicationSummary>,
}

#[derive(Debug, Serialize)]
pub struct ApplicationDetailResponse {
    pub application: Application,
    pub property: Property,
    pub participants: Vec<Participant>,
    pub documents: Vec<Document>,
    pub extractions: Vec<Extraction>,
    pub verification_checks: Vec<VerificationCheck>,
    pub latest_landlord_share: Option<LandlordShare>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateApplicationRequest {
    pub status: Option<ApplicationStatus>,
    pub broker_notes: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct MissingDocsMessageResponse {
    pub whatsapp_phone: String,
    pub missing_docs: Vec<String>,
    pub message_text: String,
    pub whatsapp_url: String,
}

#[derive(Debug, Serialize)]
pub struct PresignViewResponse {
    pub view_url: String,
    pub expires_in_seconds: u64,
}

#[derive(Debug, Serialize)]
pub struct VerificationSummary {
    pub pass_count: usize,
    pub amber_count: usize,
    pub red_count: usize,
    pub active_red_count: usize,
    pub active_amber_count: usize,
}

#[derive(Debug, Serialize)]
pub struct VerifyApplicationResponse {
    pub checks: Vec<VerificationCheck>,
    pub summary: VerificationSummary,
}

#[derive(Debug, Deserialize)]
pub struct OverrideCheckRequest {
    pub broker_dismissed: bool,
    pub broker_override_note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CompareQuery {
    pub ids: String,
}

#[derive(Debug, Serialize)]
pub struct CandidateComparison {
    pub application_id: Uuid,
    pub status: ApplicationStatus,
    pub full_name: String,
    pub declared_income_clp: i64,
    pub has_co_applicant: bool,
    pub has_aval: bool,
    pub desired_move_in_date: Option<String>,
    pub has_pets: bool,
    pub active_red_count: usize,
    pub active_amber_count: usize,
    pub dismissed_alerts_count: usize,
    pub checks: Vec<VerificationCheck>,
}

#[derive(Debug, Serialize)]
pub struct CompareCandidatesResponse {
    pub property: Property,
    pub candidates: Vec<CandidateComparison>,
}

pub async fn list_property_applications(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(property_id): Path<Uuid>,
    Query(query): Query<ListApplicationsQuery>,
) -> Result<Json<ListApplicationsResponse>, ApiError> {
    let property = state
        .repo
        .find_property_by_id(auth.broker_id, property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    let mut apps = state
        .repo
        .list_applications_by_property(auth.broker_id, property.id)
        .await?;
    if let Some(status) = query.status {
        apps.retain(|a| a.status == status);
    }

    let mut items = Vec::with_capacity(apps.len());
    for app in apps {
        let participants = state.repo.list_participants_by_application(app.id).await?;
        let primary = participants
            .iter()
            .find(|p| p.role == ParticipantRole::Primary);
        let docs = state.repo.list_documents_by_application(app.id).await?;
        let checks = state.repo.list_verification_checks(app.id).await?;

        let req_count = primary
            .map(|p| {
                checklist_for_employment(p.employment_type, &property.rules.required_docs).len()
            })
            .unwrap_or(0);
        let valid_count = docs
            .iter()
            .filter(|d| d.upload_status == DocumentUploadStatus::Valid)
            .count();

        items.push(ApplicationSummary {
            primary_name: primary
                .map(|p| p.full_name.clone())
                .unwrap_or_else(|| "Postulante".to_string()),
            primary_email: primary.and_then(|p| p.email.clone()),
            primary_whatsapp: primary.and_then(|p| p.whatsapp_phone.clone()),
            valid_docs_count: valid_count,
            required_docs_count: req_count,
            red_count: checks
                .iter()
                .filter(|c| c.severity == VerificationSeverity::Red && !c.broker_dismissed)
                .count(),
            amber_count: checks
                .iter()
                .filter(|c| c.severity == VerificationSeverity::Amber && !c.broker_dismissed)
                .count(),
            pass_count: checks
                .iter()
                .filter(|c| c.severity == VerificationSeverity::Pass)
                .count(),
            application: app,
        });
    }

    Ok(Json(ListApplicationsResponse { items }))
}

pub async fn compare_candidates(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(property_id): Path<Uuid>,
    Query(query): Query<CompareQuery>,
) -> Result<Json<CompareCandidatesResponse>, ApiError> {
    let property = state
        .repo
        .find_property_by_id(auth.broker_id, property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    let mut candidates = Vec::new();
    for raw_id in query
        .ids
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let app_id = Uuid::parse_str(raw_id).map_err(|_| {
            ApiError::validation(format!("UUID de postulación inválido: '{raw_id}'"))
        })?;
        let Some(app) = state
            .repo
            .find_application_by_id(auth.broker_id, app_id)
            .await?
        else {
            continue;
        };
        if app.property_id != property.id {
            continue;
        }

        let participants = state.repo.list_participants_by_application(app.id).await?;
        let checks = state.repo.list_verification_checks(app.id).await?;
        let primary = participants
            .iter()
            .find(|p| p.role == ParticipantRole::Primary);

        candidates.push(CandidateComparison {
            application_id: app.id,
            status: app.status,
            full_name: primary
                .map(|p| p.full_name.clone())
                .unwrap_or_else(|| "Postulante".to_string()),
            declared_income_clp: primary.and_then(|p| p.declared_income_clp).unwrap_or(0),
            has_co_applicant: participants
                .iter()
                .any(|p| p.role == ParticipantRole::CoApplicant),
            has_aval: participants.iter().any(|p| p.role == ParticipantRole::Aval),
            desired_move_in_date: app
                .prequal_answers
                .get("desired_move_in_date")
                .and_then(|v| v.as_str())
                .map(ToOwned::to_owned),
            has_pets: app
                .prequal_answers
                .get("has_pets")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            active_red_count: checks
                .iter()
                .filter(|c| c.severity == VerificationSeverity::Red && !c.broker_dismissed)
                .count(),
            active_amber_count: checks
                .iter()
                .filter(|c| c.severity == VerificationSeverity::Amber && !c.broker_dismissed)
                .count(),
            dismissed_alerts_count: checks.iter().filter(|c| c.broker_dismissed).count(),
            checks,
        });
    }

    Ok(Json(CompareCandidatesResponse {
        property,
        candidates,
    }))
}

pub async fn get_application_detail(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(application_id): Path<Uuid>,
) -> Result<Json<ApplicationDetailResponse>, ApiError> {
    let app = state
        .repo
        .find_application_by_id(auth.broker_id, application_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let property = state
        .repo
        .find_property_by_id(auth.broker_id, app.property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    let participants = state.repo.list_participants_by_application(app.id).await?;
    let documents = state.repo.list_documents_by_application(app.id).await?;
    let extractions = state.repo.list_extractions_by_application(app.id).await?;
    let verification_checks = state.repo.list_verification_checks(app.id).await?;
    let shares = state
        .repo
        .list_landlord_shares_by_application(app.id)
        .await?;

    Ok(Json(ApplicationDetailResponse {
        application: app,
        property,
        participants,
        documents,
        extractions,
        verification_checks,
        latest_landlord_share: shares.into_iter().next(),
    }))
}

pub async fn patch_application(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(application_id): Path<Uuid>,
    Json(req): Json<UpdateApplicationRequest>,
) -> Result<Json<Application>, ApiError> {
    let mut app = state
        .repo
        .find_application_by_id(auth.broker_id, application_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    if let Some(status) = req.status {
        app.status = status;
    }
    if req.broker_notes.is_some() {
        app.broker_notes = req.broker_notes;
    }

    let updated = state.repo.update_application(&app).await?;
    Ok(Json(updated))
}

pub async fn get_missing_docs_message(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(application_id): Path<Uuid>,
) -> Result<Json<MissingDocsMessageResponse>, ApiError> {
    let app = state
        .repo
        .find_application_by_id(auth.broker_id, application_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Postulación no encontrada"))?;

    let property = state
        .repo
        .find_property_by_id(auth.broker_id, app.property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    let participants = state.repo.list_participants_by_application(app.id).await?;
    let primary = participants
        .iter()
        .find(|p| p.role == ParticipantRole::Primary)
        .ok_or_else(|| ApiError::not_found("Postulante principal no encontrado"))?;

    let mut missing_docs = Vec::new();
    for p in &participants {
        let docs = state.repo.list_documents_by_participant(p.id).await?;
        let required = checklist_for_employment(p.employment_type, &property.rules.required_docs);
        for dt in required {
            let has_valid = docs
                .iter()
                .any(|d| d.doc_type == dt && d.upload_status == DocumentUploadStatus::Valid);
            if !has_valid {
                let label = match p.role {
                    ParticipantRole::Primary => dt.display_label_es().to_string(),
                    ParticipantRole::CoApplicant => {
                        format!("{} (Co-postulante)", dt.display_label_es())
                    }
                    ParticipantRole::Aval => format!("{} (Aval)", dt.display_label_es()),
                };
                missing_docs.push(label);
            }
        }
    }

    let first_name = primary
        .full_name
        .split_whitespace()
        .next()
        .unwrap_or("postulante");
    let resume_url = format!(
        "{}/apply/{}",
        state.config.public_base_url(),
        app.resume_token
    );
    let missing_list = if missing_docs.is_empty() {
        "revisión final de antecedentes".to_string()
    } else {
        missing_docs.join(", ")
    };

    let message_text = format!(
        "Hola {first_name}, para avanzar con tu postulación a {} solo nos falta: {missing_list}. Puedes subirlos aquí: {resume_url}",
        property.title
    );

    let phone = primary.whatsapp_phone.clone().unwrap_or_default();
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    let encoded_msg = message_text.replace(' ', "%20");
    let whatsapp_url = format!("https://wa.me/{digits}?text={encoded_msg}");

    Ok(Json(MissingDocsMessageResponse {
        whatsapp_phone: phone,
        missing_docs,
        message_text,
        whatsapp_url,
    }))
}

pub async fn presign_document_view(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(document_id): Path<Uuid>,
) -> Result<Json<PresignViewResponse>, ApiError> {
    let doc = state
        .repo
        .find_document_by_id(document_id)
        .await?
        .filter(|d| d.broker_id == auth.broker_id)
        .ok_or_else(|| ApiError::not_found("Documento no encontrado"))?;

    let bucket = state
        .config
        .docs_bucket
        .clone()
        .unwrap_or_else(|| format!("arrenda-{}-applicant-docs", state.config.stage));
    let expires_in = 300;
    let view_url = state
        .storage
        .presign_download_url(&bucket, &doc.storage_path, expires_in)
        .await?;

    Ok(Json(PresignViewResponse {
        view_url,
        expires_in_seconds: expires_in,
    }))
}

pub async fn verify_application(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(application_id): Path<Uuid>,
) -> Result<Json<VerifyApplicationResponse>, ApiError> {
    let checks = recompute_application_checks(&state, auth.broker_id, application_id).await?;
    let summary = summarize_checks(&checks);
    Ok(Json(VerifyApplicationResponse { checks, summary }))
}

pub async fn override_verification_check(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path((application_id, check_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<OverrideCheckRequest>,
) -> Result<Json<VerificationCheck>, ApiError> {
    let updated = state
        .repo
        .update_verification_check(
            auth.broker_id,
            application_id,
            check_id,
            req.broker_dismissed,
            req.broker_override_note,
        )
        .await?
        .ok_or_else(|| ApiError::not_found("Verificación no encontrada"))?;

    Ok(Json(updated))
}

/// Recomputes deterministic Chilean verification checks from stored extractions and updates
/// `applications.status` to `ready_for_review` when all required documents are valid.
pub async fn recompute_application_checks(
    state: &AppState,
    broker_id: Uuid,
    application_id: Uuid,
) -> Result<Vec<VerificationCheck>, ApiError> {
    let mut app = state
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

    let primary = participants
        .iter()
        .find(|p| p.role == ParticipantRole::Primary)
        .ok_or_else(|| ApiError::not_found("Postulante principal no encontrado"))?;

    let mut paystubs = Vec::new();
    let mut afp_contributions = Vec::new();
    let mut document_ruts = Vec::new();
    let mut document_names = Vec::new();
    let mut cedula_expiry_date = None;
    let mut commercial_report = None;
    let mut independent_monthly_net_clp = None;

    for ext in &extractions {
        let Some(doc) = docs.iter().find(|d| d.id == ext.document_id) else {
            continue;
        };
        let raw = &ext.raw_json;
        match doc.doc_type {
            DocumentType::Cedula => {
                if let Some(rut) = raw.get("rut").and_then(|v| v.as_str()) {
                    document_ruts.push(("cedula".to_string(), rut.to_string()));
                }
                if let Some(name) = raw.get("full_name").and_then(|v| v.as_str()) {
                    document_names.push(("cedula".to_string(), name.to_string()));
                }
                if let Some(exp) = raw.get("expiry_date").and_then(|v| v.as_str()) {
                    cedula_expiry_date = NaiveDate::parse_from_str(exp, "%Y-%m-%d").ok();
                }
            }
            DocumentType::Liquidacion => {
                paystubs.push(PaystubRecord {
                    period: raw
                        .get("period_ym")
                        .and_then(|v| v.as_str())
                        .unwrap_or("2026-10")
                        .to_string(),
                    employee_rut: raw
                        .get("employee_rut")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string(),
                    employer_rut: raw
                        .get("employer_rut")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string(),
                    net_income_clp: raw
                        .get("net_salary_clp")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(0),
                    taxable_income_clp: raw
                        .get("taxable_salary_clp")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(0),
                    pdf_producer: raw
                        .get("pdf_producer")
                        .and_then(|v| v.as_str())
                        .map(ToOwned::to_owned),
                });
            }
            DocumentType::Afp12m => {
                if let Some(rut) = raw.get("affiliate_rut").and_then(|v| v.as_str()) {
                    document_ruts.push(("afp_12m".to_string(), rut.to_string()));
                }
                if let Some(periods) = raw.get("periods").and_then(|v| v.as_array()) {
                    for p in periods {
                        afp_contributions.push(AfpContributionRecord {
                            period: p
                                .get("period_ym")
                                .and_then(|v| v.as_str())
                                .unwrap_or_default()
                                .to_string(),
                            employer_rut: p
                                .get("employer_rut")
                                .and_then(|v| v.as_str())
                                .unwrap_or_default()
                                .to_string(),
                            taxable_income_clp: p
                                .get("taxable_salary_clp")
                                .and_then(|v| v.as_i64())
                                .unwrap_or(0),
                            paid: p.get("status").and_then(|v| v.as_str()) == Some("paid"),
                        });
                    }
                }
            }
            DocumentType::CarpetaSii
            | DocumentType::F22
            | DocumentType::Boletas
            | DocumentType::F29 => {
                if let Some(net) = raw.get("average_monthly_net_clp").and_then(|v| v.as_i64()) {
                    independent_monthly_net_clp = Some(net);
                }
            }
            DocumentType::DicomCmf => {
                if let Some(rut) = raw.get("subject_rut").and_then(|v| v.as_str()) {
                    document_ruts.push(("dicom_cmf".to_string(), rut.to_string()));
                }
                if let Some(rdate) = raw
                    .get("report_date")
                    .and_then(|v| v.as_str())
                    .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
                {
                    commercial_report = Some(CommercialReportRecord {
                        report_date: rdate,
                        total_overdue_clp: raw
                            .get("total_overdue_clp")
                            .and_then(|v| v.as_i64())
                            .unwrap_or(0),
                        active_adverse_records: raw
                            .get("active_adverse_records")
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32,
                    });
                }
            }
            DocumentType::Contrato => {}
        }
    }

    let co_incomes: Vec<i64> = participants
        .iter()
        .filter(|p| p.role == ParticipantRole::CoApplicant)
        .filter_map(|p| p.declared_income_clp)
        .collect();

    let input = VerificationInput {
        application_id: app.id,
        broker_id: app.broker_id,
        evaluation_date: Utc::now().date_naive(),
        rent: RentSpec {
            rent_amount: property.rent_amount as f64,
            rent_currency: property.rent_currency,
            uf_value_clp: Some(DEFAULT_UF_VALUE_CLP),
            common_expenses_clp: property.common_expenses_clp,
            include_common_expenses: property.rules.include_gc,
        },
        required_multiplier: property.rules.income_multiplier,
        allow_co_applicant: property.rules.allow_co_applicant,
        min_tenure_months: property.rules.min_tenure_months,
        primary_rut: primary
            .rut
            .clone()
            .unwrap_or_else(|| "12.345.678-5".to_string()),
        primary_name: Some(primary.full_name.clone()),
        document_ruts,
        document_names,
        cedula_expiry_date,
        commercial_report_date: commercial_report.as_ref().map(|r| r.report_date),
        commercial_report,
        paystubs,
        afp_contributions,
        independent_monthly_net_clp,
        co_applicant_net_incomes_clp: if co_incomes.is_empty() {
            None
        } else {
            Some(co_incomes)
        },
    };

    let checks = state.verification_service.evaluate(&input);
    let saved = state
        .repo
        .replace_verification_checks(app.id, &checks)
        .await?;

    // Transition to ready_for_review if primary has all required docs valid.
    if app.status == ApplicationStatus::IncompleteDocs {
        let req_docs =
            checklist_for_employment(primary.employment_type, &property.rules.required_docs);
        let primary_docs: Vec<&Document> = docs
            .iter()
            .filter(|d| {
                d.participant_id == primary.id && d.upload_status == DocumentUploadStatus::Valid
            })
            .collect();
        let all_valid = req_docs
            .iter()
            .all(|dt| primary_docs.iter().any(|d| d.doc_type == *dt));
        if all_valid {
            app.status = ApplicationStatus::ReadyForReview;
            let _ = state.repo.update_application(&app).await;
        }
    }

    Ok(saved)
}

pub fn summarize_checks(checks: &[VerificationCheck]) -> VerificationSummary {
    VerificationSummary {
        pass_count: checks
            .iter()
            .filter(|c| c.severity == VerificationSeverity::Pass)
            .count(),
        amber_count: checks
            .iter()
            .filter(|c| c.severity == VerificationSeverity::Amber)
            .count(),
        red_count: checks
            .iter()
            .filter(|c| c.severity == VerificationSeverity::Red)
            .count(),
        active_red_count: checks
            .iter()
            .filter(|c| c.severity == VerificationSeverity::Red && !c.broker_dismissed)
            .count(),
        active_amber_count: checks
            .iter()
            .filter(|c| c.severity == VerificationSeverity::Amber && !c.broker_dismissed)
            .count(),
    }
}
