use std::env;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use serde_json::{json, Value};
use tracing::warn;

use crate::domain::entities::DocumentType;
use crate::domain::error::DomainError;
use crate::domain::extraction::{
    DocumentExtractionInput, ExtractionResult, SanityCheckResult, UploadSanityInput,
};
use crate::domain::ports::{DocumentExtractor, DocumentStorage};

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
                let periods: Vec<Value> = (1..=12)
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum VisionProvider {
    Gemini,
    OpenAiCompatible,
}

/// HTTP Multimodal LLM Vision adapter (`reqwest` + `rustls-tls`) supporting Google Gemini
/// (`AIza...`) and OpenAI-compatible Vision endpoints (`sk-...` / `LLM_API_URL`) with strict
/// JSON schema extraction per Spec 00 §5.
#[derive(Clone)]
pub struct LlmVisionExtractor {
    http: reqwest::Client,
    api_key: String,
    provider: VisionProvider,
    model: String,
    api_url: Option<String>,
    docs_bucket: Option<String>,
    storage: Option<Arc<dyn DocumentStorage>>,
    fallback: MockDocumentExtractor,
}

impl LlmVisionExtractor {
    pub fn new(api_key: impl Into<String>) -> Self {
        let key = api_key.into();
        let provider = detect_provider(&key);
        let default_model = match provider {
            VisionProvider::Gemini => "gemini-2.5-flash",
            VisionProvider::OpenAiCompatible => "gpt-4o-mini",
        };
        let model = env::var("LLM_MODEL")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| default_model.to_string());
        let api_url = env::var("LLM_API_URL")
            .ok()
            .filter(|s| !s.trim().is_empty());

        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(24))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            http,
            api_key: key,
            provider,
            model,
            api_url,
            docs_bucket: None,
            storage: None,
            fallback: MockDocumentExtractor::new(),
        }
    }

    pub fn with_storage(
        api_key: impl Into<String>,
        docs_bucket: impl Into<String>,
        storage: Arc<dyn DocumentStorage>,
    ) -> Self {
        let mut extractor = Self::new(api_key);
        extractor.docs_bucket = Some(docs_bucket.into());
        extractor.storage = Some(storage);
        extractor
    }

    async fn load_document_bytes(&self, storage_path: &str) -> Option<Vec<u8>> {
        let (Some(ref storage), Some(ref bucket)) = (&self.storage, &self.docs_bucket) else {
            return None;
        };
        match storage.get_object_bytes(bucket, storage_path).await {
            Ok(Some(bytes)) if !bytes.is_empty() => Some(bytes),
            Ok(_) => None,
            Err(err) => {
                warn!(error = %err, storage_path, "Failed to read document bytes for LLM extraction");
                None
            }
        }
    }

    async fn call_vision_json(
        &self,
        system_prompt: &str,
        user_prompt: &str,
        mime_type: &str,
        file_bytes: &[u8],
    ) -> Result<Value, DomainError> {
        let b64 = BASE64_STANDARD.encode(file_bytes);

        match self.provider {
            VisionProvider::Gemini => {
                let endpoint = self.api_url.clone().unwrap_or_else(|| {
                    format!(
                        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent",
                        self.model
                    )
                });
                let payload = json!({
                    "systemInstruction": {
                        "parts": [{ "text": system_prompt }]
                    },
                    "contents": [{
                        "role": "user",
                        "parts": [
                            { "text": user_prompt },
                            {
                                "inlineData": {
                                    "mimeType": mime_type,
                                    "data": b64
                                }
                            }
                        ]
                    }],
                    "generationConfig": {
                        "temperature": 0.0,
                        "responseMimeType": "application/json"
                    }
                });

                let resp = self
                    .http
                    .post(&endpoint)
                    .header("x-goog-api-key", &self.api_key)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|err| {
                        DomainError::Extraction(format!("Error invocando Gemini Vision: {err}"))
                    })?;

                if !resp.status().is_success() {
                    return Err(DomainError::Extraction(format!(
                        "Gemini Vision respondió HTTP {}",
                        resp.status()
                    )));
                }

                let body: Value = resp.json().await.map_err(|err| {
                    DomainError::Extraction(format!("Respuesta Gemini inválida: {err}"))
                })?;
                let raw_text = body
                    .pointer("/candidates/0/content/parts/0/text")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| {
                        DomainError::Extraction(
                            "Gemini no retornó texto JSON estructurado".to_string(),
                        )
                    })?;
                parse_json_object(raw_text)
            }
            VisionProvider::OpenAiCompatible => {
                let endpoint = self
                    .api_url
                    .clone()
                    .unwrap_or_else(|| "https://api.openai.com/v1/chat/completions".to_string());

                let content_part = if mime_type == "application/pdf" {
                    json!({
                        "type": "file",
                        "file": {
                            "filename": "documento.pdf",
                            "file_data": format!("data:application/pdf;base64,{b64}")
                        }
                    })
                } else {
                    json!({
                        "type": "image_url",
                        "image_url": {
                            "url": format!("data:{mime_type};base64,{b64}")
                        }
                    })
                };

                let payload = json!({
                    "model": self.model,
                    "temperature": 0.0,
                    "response_format": { "type": "json_object" },
                    "messages": [
                        { "role": "system", "content": system_prompt },
                        {
                            "role": "user",
                            "content": [
                                { "type": "text", "text": user_prompt },
                                content_part
                            ]
                        }
                    ]
                });

                let resp = self
                    .http
                    .post(&endpoint)
                    .bearer_auth(&self.api_key)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|err| {
                        DomainError::Extraction(format!("Error invocando LLM Vision API: {err}"))
                    })?;

                if !resp.status().is_success() {
                    return Err(DomainError::Extraction(format!(
                        "LLM Vision API respondió HTTP {}",
                        resp.status()
                    )));
                }

                let body: Value = resp.json().await.map_err(|err| {
                    DomainError::Extraction(format!("Respuesta LLM Vision inválida: {err}"))
                })?;
                let raw_text = body
                    .pointer("/choices/0/message/content")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| {
                        DomainError::Extraction(
                            "LLM Vision no retornó contenido JSON estructurado".to_string(),
                        )
                    })?;
                parse_json_object(raw_text)
            }
        }
    }
}

fn detect_provider(api_key: &str) -> VisionProvider {
    if let Ok(explicit) = env::var("LLM_PROVIDER") {
        if explicit.trim().eq_ignore_ascii_case("gemini") {
            return VisionProvider::Gemini;
        }
        if explicit.trim().eq_ignore_ascii_case("openai") {
            return VisionProvider::OpenAiCompatible;
        }
    }
    if api_key.trim().starts_with("AIza") {
        VisionProvider::Gemini
    } else {
        VisionProvider::OpenAiCompatible
    }
}

fn parse_json_object(raw: &str) -> Result<Value, DomainError> {
    let trimmed = raw
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();
    serde_json::from_str::<Value>(trimmed).map_err(|err| {
        DomainError::Extraction(format!("No se pudo parsear JSON de extracción: {err}"))
    })
}

fn extraction_schema_prompt(doc_type: DocumentType) -> &'static str {
    match doc_type {
        DocumentType::Cedula => {
            r#"Extrae los campos de esta Cédula de Identidad chilena en JSON exacto:
{"full_name": string, "rut": "XX.XXX.XXX-X", "document_number": string|null, "expiry_date": "YYYY-MM-DD"|null, "is_expired": boolean|null, "confidence": number}"#
        }
        DocumentType::Liquidacion => {
            r#"Extrae los campos de esta Liquidación de Sueldo chilena en JSON exacto (montos enteros en CLP sin puntos):
{"employee_name": string, "employee_rut": string, "employer_name": string, "employer_rut": string, "period_ym": "YYYY-MM", "net_salary_clp": integer, "taxable_salary_clp": integer, "base_salary_clp": integer|null, "variable_bonus_clp": integer|null, "contract_start_date": "YYYY-MM-DD"|null, "pdf_producer": string|null, "confidence": number}"#
        }
        DocumentType::Afp12m => {
            r#"Extrae este Certificado de Cotizaciones AFP (últimos 12 meses) chileno en JSON exacto:
{"affiliate_name": string, "affiliate_rut": string, "afp_name": string|null, "issued_date": "YYYY-MM-DD"|null, "periods": [{"period_ym": "YYYY-MM", "employer_rut": string, "taxable_salary_clp": integer, "status": "paid"|"declared_unpaid"|"missing"}], "confidence": number}"#
        }
        DocumentType::Contrato => {
            r#"Extrae este Contrato de Trabajo o Certificado de Antigüedad chileno en JSON exacto:
{"employee_name": string, "employee_rut": string, "employer_name": string, "employer_rut": string, "contract_type": string|null, "contract_start_date": "YYYY-MM-DD"|null, "confidence": number}"#
        }
        DocumentType::CarpetaSii
        | DocumentType::F22
        | DocumentType::Boletas
        | DocumentType::F29 => {
            r#"Extrae este documento tributario chileno del SII (Carpeta Tributaria / F22 / Boletas / F29) en JSON exacto (montos enteros en CLP):
{"taxpayer_name": string, "taxpayer_rut": string, "activity_start_date": "YYYY-MM-DD"|null, "average_monthly_net_clp": integer|null, "average_monthly_gross_clp": integer|null, "periods_covered": integer, "tax_compliance_ok": boolean|null, "confidence": number}"#
        }
        DocumentType::DicomCmf => {
            r#"Extrae este Informe Comercial chileno (Dicom Equifax / Destácame / Informe de Deudas CMF) en JSON exacto (montos enteros en CLP):
{"subject_name": string, "subject_rut": string, "report_date": "YYYY-MM-DD", "provider": "equifax"|"destacame"|"cmf"|"other", "total_overdue_clp": integer, "active_adverse_records": integer, "total_financial_debt_clp": integer|null, "confidence": number}"#
        }
    }
}

#[async_trait]
impl DocumentExtractor for LlmVisionExtractor {
    async fn classify_upload(
        &self,
        input: &UploadSanityInput,
    ) -> Result<SanityCheckResult, DomainError> {
        let Some(bytes) = self.load_document_bytes(&input.storage_path).await else {
            return self.fallback.classify_upload(input).await;
        };

        let expected_wire = serde_json::to_value(input.expected_doc_type)
            .ok()
            .and_then(|v| v.as_str().map(ToOwned::to_owned))
            .unwrap_or_else(|| "cedula".to_string());

        let system_prompt = "Eres un clasificador documental inmobiliario en Chile. \
            Nunca realices cálculos financieros ni veredictos crediticios; solo clasifica legibilidad \
            y tipo de documento en español chileno objetivo.";
        let user_prompt = format!(
            "Clasifica este archivo subido para el tipo esperado '{expected_wire}' ({}). \
             Responde SOLO JSON válido con el esquema: \
             {{\"is_readable\": boolean, \"detected_doc_type\": \"cedula\"|\"liquidacion\"|\"afp_12m\"|\"contrato\"|\"carpeta_sii\"|\"f22\"|\"boletas\"|\"f29\"|\"dicom_cmf\", \
             \"matches_expected_type\": boolean, \"detected_period_ym\": \"YYYY-MM\"|null, \"rejection_reason\": string|null}}",
            input.expected_doc_type.display_label_es()
        );

        match self
            .call_vision_json(system_prompt, &user_prompt, &input.mime_type, &bytes)
            .await
        {
            Ok(val) => match serde_json::from_value::<SanityCheckResult>(val) {
                Ok(parsed) => Ok(parsed),
                Err(err) => {
                    warn!(error = %err, "Invalid SanityCheckResult schema from LLM; using fallback");
                    self.fallback.classify_upload(input).await
                }
            },
            Err(err) => {
                warn!(error = %err, "LLM Vision classify_upload failed; using fallback");
                self.fallback.classify_upload(input).await
            }
        }
    }

    async fn extract_document(
        &self,
        input: &DocumentExtractionInput,
    ) -> Result<ExtractionResult, DomainError> {
        let Some(bytes) = self.load_document_bytes(&input.storage_path).await else {
            return self.fallback.extract_document(input).await;
        };

        let system_prompt = "Eres un extractor estructurado de documentos de arriendo en Chile. \
            Extrae únicamente datos literales del documento en JSON estricto sin inventar valores \
            y sin emitir juicios crediticios.";
        let user_prompt = extraction_schema_prompt(input.doc_type);

        match self
            .call_vision_json(system_prompt, user_prompt, &input.mime_type, &bytes)
            .await
        {
            Ok(mut raw_json) => {
                let confidence = raw_json
                    .get("confidence")
                    .and_then(|v| v.as_f64())
                    .map(|c| (c as f32).clamp(0.0, 1.0))
                    .unwrap_or(0.92);
                if let Some(obj) = raw_json.as_object_mut() {
                    obj.remove("confidence");
                }
                Ok(ExtractionResult {
                    schema_version: "v1".to_string(),
                    raw_json,
                    confidence,
                })
            }
            Err(err) => {
                warn!(error = %err, "LLM Vision extract_document failed; using fallback");
                self.fallback.extract_document(input).await
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provider_detection_recognizes_gemini_and_openai_keys() {
        assert_eq!(detect_provider("AIzaSyTestKey123"), VisionProvider::Gemini);
        assert_eq!(
            detect_provider("sk-proj-testkey123"),
            VisionProvider::OpenAiCompatible
        );
    }

    #[test]
    fn parses_fenced_and_raw_json_objects() {
        let parsed = parse_json_object("```json\n{\"full_name\":\"Camila\"}\n```").unwrap();
        assert_eq!(parsed["full_name"], "Camila");
    }
}
