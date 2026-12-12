use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::entities::DocumentType;

/// Input for instant upload sanity classification (Spec 00 §5.1, Spec 03 §1.3).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UploadSanityInput {
    pub document_id: Uuid,
    pub expected_doc_type: DocumentType,
    pub storage_path: String,
    pub mime_type: String,
}

/// Output of instant upload sanity classification.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SanityCheckResult {
    pub is_readable: bool,
    pub detected_doc_type: DocumentType,
    pub matches_expected_type: bool,
    pub detected_period_ym: Option<String>,
    pub rejection_reason: Option<String>,
}

/// Input for structured document field extraction.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentExtractionInput {
    pub document_id: Uuid,
    pub doc_type: DocumentType,
    pub storage_path: String,
    pub mime_type: String,
    pub participant_name: String,
    pub participant_rut: Option<String>,
    pub declared_income_clp: Option<i64>,
}

/// Output of structured document extraction persisted into `extractions`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtractionResult {
    pub schema_version: String,
    pub raw_json: serde_json::Value,
    pub confidence: f32,
}
