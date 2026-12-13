use async_trait::async_trait;
use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::domain::entities::{
    Application, Broker, Document, Extraction, LandlordShare, Participant, PlanTier, Property,
    User, VerificationCheck, WorkspaceInvite, WorkspaceMember, WorkspaceMemberDetail,
    WorkspaceSummary,
};
use crate::domain::error::DomainError;
use crate::domain::extraction::{
    DocumentExtractionInput, ExtractionResult, SanityCheckResult, UploadSanityInput,
};

/// Unified persistence port covering users, memberships, and all 8 tenant-scoped entities.
#[async_trait]
pub trait ArrendaRepository: Send + Sync {
    // --- Users & Workspace Memberships ---
    async fn create_user(&self, user: &User) -> Result<User, DomainError>;
    async fn find_user_by_id(&self, user_id: Uuid) -> Result<Option<User>, DomainError>;
    async fn find_user_by_email(&self, email: &str) -> Result<Option<User>, DomainError>;
    async fn find_user_by_google_sub(&self, google_sub: &str) -> Result<Option<User>, DomainError>;
    async fn update_user(&self, user: &User) -> Result<User, DomainError>;
    async fn add_workspace_member(
        &self,
        member: &WorkspaceMember,
    ) -> Result<WorkspaceMember, DomainError>;
    async fn find_workspace_member(
        &self,
        user_id: Uuid,
        broker_id: Uuid,
    ) -> Result<Option<WorkspaceMember>, DomainError>;
    async fn list_user_workspaces(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<WorkspaceSummary>, DomainError>;
    async fn list_workspace_members(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<WorkspaceMemberDetail>, DomainError>;
    async fn remove_workspace_member(
        &self,
        broker_id: Uuid,
        user_id: Uuid,
    ) -> Result<bool, DomainError>;
    async fn create_workspace_invite(
        &self,
        invite: &WorkspaceInvite,
    ) -> Result<WorkspaceInvite, DomainError>;
    async fn find_workspace_invite_by_token(
        &self,
        token: &str,
    ) -> Result<Option<WorkspaceInvite>, DomainError>;
    async fn list_workspace_invites(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<WorkspaceInvite>, DomainError>;
    async fn mark_workspace_invite_accepted(
        &self,
        invite_id: Uuid,
        accepted_at: DateTime<Utc>,
    ) -> Result<(), DomainError>;
    async fn delete_workspace_invite(
        &self,
        broker_id: Uuid,
        invite_id: Uuid,
    ) -> Result<bool, DomainError>;

    // --- Brokers (Workspaces / Companies) ---
    async fn create_broker(&self, broker: &Broker) -> Result<Broker, DomainError>;
    async fn find_broker_by_id(&self, broker_id: Uuid) -> Result<Option<Broker>, DomainError>;
    async fn find_broker_by_user_id(&self, user_id: &str) -> Result<Option<Broker>, DomainError>;
    async fn find_broker_by_google_sub(
        &self,
        google_sub: &str,
    ) -> Result<Option<Broker>, DomainError>;
    async fn update_broker(&self, broker: &Broker) -> Result<Broker, DomainError>;
    async fn credit_broker_plan(
        &self,
        broker_id: Uuid,
        plan_tier: PlanTier,
        credits_to_add: i32,
    ) -> Result<Broker, DomainError>;
    async fn decrement_broker_credit(&self, broker_id: Uuid) -> Result<Broker, DomainError>;

    // --- Properties ---
    async fn create_property(&self, property: &Property) -> Result<Property, DomainError>;
    async fn find_property_by_id(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Option<Property>, DomainError>;
    async fn find_property_by_slug(&self, slug: &str) -> Result<Option<Property>, DomainError>;
    async fn list_properties_by_broker(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<Property>, DomainError>;
    async fn update_property(&self, property: &Property) -> Result<Property, DomainError>;

    // --- Applications ---
    async fn create_application(&self, app: &Application) -> Result<Application, DomainError>;
    async fn find_application_by_id(
        &self,
        broker_id: Uuid,
        application_id: Uuid,
    ) -> Result<Option<Application>, DomainError>;
    async fn find_application_by_resume_token(
        &self,
        resume_token: &str,
    ) -> Result<Option<Application>, DomainError>;
    async fn list_applications_by_property(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Vec<Application>, DomainError>;
    async fn update_application(&self, app: &Application) -> Result<Application, DomainError>;

    // --- Participants ---
    async fn create_participant(
        &self,
        participant: &Participant,
    ) -> Result<Participant, DomainError>;
    async fn find_participant_by_delegate_token(
        &self,
        delegate_token: &str,
    ) -> Result<Option<Participant>, DomainError>;
    async fn list_participants_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Participant>, DomainError>;

    // --- Documents ---
    async fn create_document(&self, doc: &Document) -> Result<Document, DomainError>;
    async fn find_document_by_id(&self, document_id: Uuid)
        -> Result<Option<Document>, DomainError>;
    async fn list_documents_by_participant(
        &self,
        participant_id: Uuid,
    ) -> Result<Vec<Document>, DomainError>;
    async fn list_documents_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Document>, DomainError>;
    async fn update_document(&self, doc: &Document) -> Result<Document, DomainError>;
    async fn purge_expired_documents(&self, now: DateTime<Utc>) -> Result<u64, DomainError>;

    // --- Extractions ---
    async fn create_extraction(&self, extraction: &Extraction) -> Result<Extraction, DomainError>;
    async fn list_extractions_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Extraction>, DomainError>;

    // --- Verification Checks ---
    async fn replace_verification_checks(
        &self,
        application_id: Uuid,
        checks: &[VerificationCheck],
    ) -> Result<Vec<VerificationCheck>, DomainError>;
    async fn list_verification_checks(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<VerificationCheck>, DomainError>;
    async fn update_verification_check(
        &self,
        broker_id: Uuid,
        application_id: Uuid,
        check_id: Uuid,
        broker_dismissed: bool,
        broker_override_note: Option<String>,
    ) -> Result<Option<VerificationCheck>, DomainError>;

    // --- Landlord Shares ---
    async fn create_landlord_share(
        &self,
        share: &LandlordShare,
    ) -> Result<LandlordShare, DomainError>;
    async fn find_landlord_share_by_token(
        &self,
        share_token: &str,
    ) -> Result<Option<LandlordShare>, DomainError>;
    async fn list_landlord_shares_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<LandlordShare>, DomainError>;
    async fn update_landlord_share(
        &self,
        share: &LandlordShare,
    ) -> Result<LandlordShare, DomainError>;
}

/// Ephemeral session, intake draft, rate-limit, and background job state store.
#[async_trait]
pub trait SessionStore: Send + Sync {
    async fn put_item(
        &self,
        pk: &str,
        sk: &str,
        payload: &serde_json::Value,
        ttl_epoch_secs: Option<i64>,
    ) -> Result<(), DomainError>;

    async fn get_item(&self, pk: &str, sk: &str) -> Result<Option<serde_json::Value>, DomainError>;

    async fn delete_item(&self, pk: &str, sk: &str) -> Result<(), DomainError>;
}

/// Private object storage port generating short-lived signed URLs and reading private objects.
#[async_trait]
pub trait DocumentStorage: Send + Sync {
    async fn presign_upload_url(
        &self,
        bucket: &str,
        object_key: &str,
        content_type: &str,
        expires_in_secs: u64,
    ) -> Result<String, DomainError>;

    async fn presign_download_url(
        &self,
        bucket: &str,
        object_key: &str,
        expires_in_secs: u64,
    ) -> Result<String, DomainError>;

    async fn get_object_bytes(
        &self,
        _bucket: &str,
        _object_key: &str,
    ) -> Result<Option<Vec<u8>>, DomainError> {
        Ok(None)
    }
}

/// Multimodal LLM Vision / Mock document classification & extraction port.
#[async_trait]
pub trait DocumentExtractor: Send + Sync {
    async fn classify_upload(
        &self,
        input: &UploadSanityInput,
    ) -> Result<SanityCheckResult, DomainError>;

    async fn extract_document(
        &self,
        input: &DocumentExtractionInput,
    ) -> Result<ExtractionResult, DomainError>;
}

/// Runtime configuration provider (env + AWS SSM Parameter Store).
#[async_trait]
pub trait ConfigProvider: Send + Sync {
    async fn get_parameter(&self, key: &str) -> Result<Option<String>, DomainError>;
}
