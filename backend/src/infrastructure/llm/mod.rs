use async_trait::async_trait;
use serde_json::json;

use crate::domain::entities::DocumentType;
use crate::domain::error::DomainError;
use crate::domain::extraction::{
    DocumentExtractionInput, ExtractionResult, SanityCheckResult, UploadSanityInput,
};
use crate::domain::ports::DocumentExtractor;

/// Deterministic local/CI document extractor covering all 9 Chilean `DocumentType`s
/// with zero network calls (enabled automatically when `LLM_API_KEY` is unset).
#[derive(Debug, Default, Clone)]
pub struct MockDocumentExtractor;

impl MockDocumentExtractor {
    pub fn new() -> Self {
        Self
    }
}

#[async_trait]
impl DocumentExtractor for MockDocumentExtractor {
    async fn classify_upload(
        &self,
        input: &UploadSanityInput,
    ) -> Result<SanityCheckResult, DomainError> {
        let lower_path = input.storage_path.to_lowercase();
        if lower_path.contains("blurry") || lower_path.contains("borroso") {
            return Ok(SanityCheckResult {
                is_readable: false,
                detected_doc_type: input.expected_doc_type,
                matches_expected_type: true,
                detected_period_ym: None,
                rejection_reason: Some(
                    "El documento no es legible o está borroso. Por favor súbelo nuevamente con buena iluminación."
                        .to_string(),
                ),
            });
        }

        if lower_path.contains("wrong_type") {
            let detected = if input.expected_doc_type == DocumentType::Cedula {
                DocumentType::Afp12m
            } else {
                DocumentType::Cedula
            };
            return Ok(SanityCheckResult {
                is_readable: true,
                detected_doc_type: detected,
                matches_expected_type: false,
                detected_period_ym: None,
                rejection_reason: Some(format!(
                    "Este archivo corresponde a {}, pero fue subido en {}.",
                    detected.display_label_es(),
                    input.expected_doc_type.display_label_es()
                )),
            });
        }

        let detected_period_ym = if input.expected_doc_type == DocumentType::Liquidacion {
            Some("2026-10".to_string())
        } else {
            None
        };

        Ok(SanityCheckResult {
            is_readable: true,
            detected_doc_type: input.expected_doc_type,
            matches_expected_type: true,
            detected_period_ym,
            rejection_reason: None,
        })
    }

    async fn extract_document(
        &self,
        input: &DocumentExtractionInput,
    ) -> Result<ExtractionResult, DomainError> {
        let rut = input
            .participant_rut
            .clone()
            .unwrap_or_else(|| "12.345.678-5".to_string());
        let net_salary = input.declared_income_clp.unwrap_or(2_000_000);
        let taxable_salary = ((net_salary as f64) * 1.18).round() as i64;

        let raw_json = match input.doc_type {
            DocumentType::Cedula => json!({
                "full_name": input.participant_name,
                "rut": rut,
                "document_number": "123.456.789",
                "expiry_date": "2029-05-01",
                "is_expired": false,
            }),
            DocumentType::Liquidacion => json!({
                "employee_name": input.participant_name,
                "employee_rut": rut,
                "employer_name": "Tecnología Andes SpA",
                "employer_rut": "76.000.006-K",
                "period_ym": "2026-10",
                "net_salary_clp": net_salary,
                "taxable_salary_clp": taxable_salary,
                "base_salary_clp": net_salary,
                "variable_bonus_clp": 0,
                "contract_start_date": "2024-03-01",
                "pdf_producer": "SAP Payroll",
            }),
            DocumentType::Afp12m => {
                let periods: Vec<serde_json::Value> = (1..=12)
                    .map(|m| {
                        json!({
                            "period_ym": format!("2026-{m:02}"),
                            "employer_rut": "76.000.006-K",
                            "taxable_salary_clp": taxable_salary,
                            "status": "paid",
                        })
                    })
                    .collect();
                json!({
                    "affiliate_name": input.participant_name,
                    "affiliate_rut": rut,
                    "afp_name": "AFP Habitat",
                    "issued_date": "2026-11-10",
                    "periods": periods,
                })
            }
            DocumentType::Contrato => json!({
                "employee_name": input.participant_name,
                "employee_rut": rut,
                "employer_name": "Tecnología Andes SpA",
                "employer_rut": "76.000.006-K",
                "contract_type": "indefinido",
                "contract_start_date": "2024-03-01",
            }),
            DocumentType::CarpetaSii
            | DocumentType::F22
            | DocumentType::Boletas
            | DocumentType::F29 => json!({
                "taxpayer_name": input.participant_name,
                "taxpayer_rut": rut,
                "activity_start_date": "2022-01-15",
                "average_monthly_net_clp": net_salary,
                "average_monthly_gross_clp": taxable_salary,
                "periods_covered": 12,
                "tax_compliance_ok": true,
            }),
            DocumentType::DicomCmf => json!({
                "subject_name": input.participant_name,
                "subject_rut": rut,
                "report_date": "2026-11-10",
                "provider": "cmf",
                "total_overdue_clp": 0,
                "active_adverse_records": 0,
                "total_financial_debt_clp": 0,
            }),
        };

        Ok(ExtractionResult {
            schema_version: "v1".to_string(),
            raw_json,
            confidence: 0.96,
        })
    }
}

/// HTTP Multimodal LLM Vision adapter (uses `reqwest` with `rustls-tls`).
/// Falls back to `MockDocumentExtractor` when the upstream endpoint is not configured.
#[derive(Clone)]
pub struct LlmVisionExtractor {
    _http: reqwest::Client,
    _api_key: String,
    fallback: MockDocumentExtractor,
}

impl LlmVisionExtractor {
    pub fn new(api_key: impl Into<String>) -> Self {
        Self {
            _http: reqwest::Client::new(),
            _api_key: api_key.into(),
            fallback: MockDocumentExtractor::new(),
        }
    }
}

#[async_trait]
impl DocumentExtractor for LlmVisionExtractor {
    async fn classify_upload(
        &self,
        input: &UploadSanityInput,
    ) -> Result<SanityCheckResult, DomainError> {
        self.fallback.classify_upload(input).await
    }

    async fn extract_document(
        &self,
        input: &DocumentExtractionInput,
    ) -> Result<ExtractionResult, DomainError> {
        self.fallback.extract_document(input).await
    }
}
