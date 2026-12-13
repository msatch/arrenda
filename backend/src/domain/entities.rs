use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlanTier {
    Free,
    Independiente,
    Pro,
    Prepago,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceRole {
    Owner,
    Admin,
    Agent,
}

/// Personal user identity (1 login -> N companies/workspaces).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct User {
    pub id: Uuid,
    pub email: String,
    #[serde(skip_serializing, default)]
    pub password_hash: Option<String>,
    #[serde(skip_serializing, default)]
    pub google_sub: Option<String>,
    pub full_name: String,
    pub trial_granted_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

/// Many-to-many membership linking a personal `User` to a commercial `Broker` workspace.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceMember {
    pub id: Uuid,
    pub user_id: Uuid,
    pub broker_id: Uuid,
    pub role: WorkspaceRole,
    pub created_at: DateTime<Utc>,
}

/// Summary returned when listing a user's companies/workspaces.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceSummary {
    pub broker: Broker,
    pub role: WorkspaceRole,
}

/// Enriched team member detail joining `workspace_members` with `users`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceMemberDetail {
    pub id: Uuid,
    pub user_id: Uuid,
    pub broker_id: Uuid,
    pub email: String,
    pub full_name: String,
    pub role: WorkspaceRole,
    pub created_at: DateTime<Utc>,
}

/// Pending or accepted invitation to join a company/workspace team.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceInvite {
    pub id: Uuid,
    pub broker_id: Uuid,
    pub email: String,
    pub role: WorkspaceRole,
    pub token: String,
    pub invited_by: Uuid,
    pub expires_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

fn default_seat_limit() -> i32 {
    1
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Broker {
    pub id: Uuid,
    pub user_id: String,
    pub full_name: String,
    pub agency_name: Option<String>,
    pub whatsapp_phone: String,
    pub logo_url: Option<String>,
    pub plan_tier: PlanTier,
    pub credits_remaining: i32,
    #[serde(default = "default_seat_limit")]
    pub seat_limit: i32,
    #[serde(default)]
    pub tax_rut: Option<String>,
    #[serde(default)]
    pub razon_social: Option<String>,
    #[serde(skip_serializing, default)]
    pub password_hash: Option<String>,
    #[serde(skip_serializing, default)]
    pub google_sub: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum RentCurrency {
    Clp,
    Uf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AvalPolicy {
    AlwaysRequired,
    IfNeeded,
    NotRequired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PropertyStatus {
    Active,
    Paused,
    Rented,
    Archived,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PropertyRules {
    pub income_multiplier: f64,
    pub include_gc: bool,
    pub allow_co_applicant: bool,
    pub aval_policy: AvalPolicy,
    pub min_tenure_months: u32,
    pub required_docs: Vec<DocumentType>,
}

impl Default for PropertyRules {
    fn default() -> Self {
        Self {
            income_multiplier: 3.0,
            include_gc: false,
            allow_co_applicant: true,
            aval_policy: AvalPolicy::IfNeeded,
            min_tenure_months: 6,
            required_docs: vec![
                DocumentType::Cedula,
                DocumentType::Liquidacion,
                DocumentType::Afp12m,
                DocumentType::DicomCmf,
            ],
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Property {
    pub id: Uuid,
    pub broker_id: Uuid,
    pub slug: String,
    pub source_url: Option<String>,
    pub title: String,
    pub comuna: String,
    pub rent_amount: i64,
    pub rent_currency: RentCurrency,
    pub common_expenses_clp: i64,
    pub pets_allowed: bool,
    pub available_from: Option<NaiveDate>,
    pub rules: PropertyRules,
    pub status: PropertyStatus,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApplicationStatus {
    Prequalifying,
    IncompleteDocs,
    ReadyForReview,
    SentToLandlord,
    Approved,
    Rejected,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Application {
    pub id: Uuid,
    pub property_id: Uuid,
    pub broker_id: Uuid,
    pub status: ApplicationStatus,
    pub prequal_passed: Option<bool>,
    pub prequal_answers: serde_json::Value,
    pub resume_token: String,
    pub consent_accepted_at: Option<DateTime<Utc>>,
    pub broker_notes: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ParticipantRole {
    Primary,
    CoApplicant,
    Aval,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EmploymentType {
    Dependent,
    Independent,
    Mixed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Participant {
    pub id: Uuid,
    pub application_id: Uuid,
    pub broker_id: Uuid,
    pub role: ParticipantRole,
    pub employment_type: EmploymentType,
    pub full_name: String,
    pub rut: Option<String>,
    pub email: Option<String>,
    pub whatsapp_phone: Option<String>,
    pub declared_income_clp: Option<i64>,
    pub delegate_token: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentType {
    Cedula,
    Liquidacion,
    #[serde(rename = "afp_12m")]
    Afp12m,
    Contrato,
    CarpetaSii,
    F22,
    Boletas,
    F29,
    DicomCmf,
}

impl DocumentType {
    pub fn display_label_es(self) -> &'static str {
        match self {
            Self::Cedula => "Cédula de Identidad vigente",
            Self::Liquidacion => "Liquidaciones de sueldo (últimos 3 meses)",
            Self::Afp12m => "Certificado de 12 cotizaciones AFP",
            Self::Contrato => "Contrato de trabajo o Certificado de Antigüedad",
            Self::CarpetaSii => "Carpeta Tributaria electrónica del SII",
            Self::F22 => "Declaración de Renta (Formulario 22)",
            Self::Boletas => "Resumen de Boletas de Honorarios",
            Self::F29 => "Formularios 29 (IVA)",
            Self::DicomCmf => "Informe Comercial (Dicom / CMF)",
        }
    }

    pub fn bundle_filename_prefix(self) -> &'static str {
        match self {
            Self::Cedula => "01_Cedula",
            Self::Liquidacion => "02_Liquidaciones",
            Self::Afp12m => "03_AFP_12m",
            Self::Contrato => "04_Contrato",
            Self::CarpetaSii => "04_Carpeta_SII",
            Self::F22 => "04_F22",
            Self::Boletas => "04_Boletas",
            Self::F29 => "04_F29",
            Self::DicomCmf => "05_Dicom_CMF",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentUploadStatus {
    Uploaded,
    Processing,
    Valid,
    RejectedUnreadable,
    WrongType,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Document {
    pub id: Uuid,
    pub participant_id: Uuid,
    pub broker_id: Uuid,
    pub doc_type: DocumentType,
    pub storage_path: String,
    pub mime_type: String,
    pub upload_status: DocumentUploadStatus,
    pub rejection_reason: Option<String>,
    pub uploaded_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Extraction {
    pub id: Uuid,
    pub document_id: Uuid,
    pub broker_id: Uuid,
    pub schema_version: String,
    pub raw_json: serde_json::Value,
    pub confidence: f32,
    pub extracted_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VerificationSeverity {
    Pass,
    Amber,
    Red,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VerificationCheck {
    pub id: Uuid,
    pub application_id: Uuid,
    pub broker_id: Uuid,
    pub check_code: String,
    pub severity: VerificationSeverity,
    pub title: String,
    pub detail: String,
    pub broker_override_note: Option<String>,
    pub broker_dismissed: bool,
    pub computed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LandlordDecision {
    Pending,
    Approved,
    MoreInfo,
    Rejected,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LandlordShare {
    pub id: Uuid,
    pub application_id: Uuid,
    pub broker_id: Uuid,
    pub share_token: String,
    #[serde(skip_serializing, default)]
    pub pin_hash: Option<String>,
    pub include_raw_docs: bool,
    pub expires_at: DateTime<Utc>,
    pub landlord_decision: LandlordDecision,
    pub landlord_comment: Option<String>,
    pub decided_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}
