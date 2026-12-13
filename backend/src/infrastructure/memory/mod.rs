use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::domain::entities::{
    Application, Broker, Document, Extraction, LandlordShare, Participant, PlanTier, Property,
    User, VerificationCheck, WorkspaceInvite, WorkspaceMember, WorkspaceMemberDetail,
    WorkspaceSummary,
};
use crate::domain::error::DomainError;
use crate::domain::ports::{ArrendaRepository, DocumentStorage, SessionStore};

#[derive(Default)]
struct MemoryData {
    users: HashMap<Uuid, User>,
    members: Vec<WorkspaceMember>,
    invites: HashMap<Uuid, WorkspaceInvite>,
    brokers: HashMap<Uuid, Broker>,
    properties: HashMap<Uuid, Property>,
    applications: HashMap<Uuid, Application>,
    participants: HashMap<Uuid, Participant>,
    documents: HashMap<Uuid, Document>,
    extractions: HashMap<Uuid, Extraction>,
    checks: HashMap<Uuid, Vec<VerificationCheck>>,
    shares: HashMap<Uuid, LandlordShare>,
}

/// Thread-safe in-memory repository used for local dev (without RDS) and integration tests.
#[derive(Clone, Default)]
pub struct InMemoryRepository {
    data: Arc<RwLock<MemoryData>>,
}

impl InMemoryRepository {
    pub fn new() -> Self {
        Self::default()
    }
}

#[async_trait]
impl ArrendaRepository for InMemoryRepository {
    async fn create_user(&self, user: &User) -> Result<User, DomainError> {
        let mut guard = self.data.write().await;
        let norm = user.email.trim().to_lowercase();
        if guard
            .users
            .values()
            .any(|u| u.email.trim().to_lowercase() == norm)
        {
            return Err(DomainError::Conflict(
                "Ya existe una cuenta registrada con ese correo".to_string(),
            ));
        }
        if let Some(ref gsub) = user.google_sub {
            if guard
                .users
                .values()
                .any(|u| u.google_sub.as_deref() == Some(gsub.as_str()))
            {
                return Err(DomainError::Conflict(
                    "Ya existe una cuenta vinculada a esta identidad de Google".to_string(),
                ));
            }
        }
        let mut stored = user.clone();
        stored.email = norm;
        guard.users.insert(stored.id, stored.clone());
        Ok(stored)
    }

    async fn find_user_by_id(&self, user_id: Uuid) -> Result<Option<User>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard.users.get(&user_id).cloned())
    }

    async fn find_user_by_email(&self, email: &str) -> Result<Option<User>, DomainError> {
        let guard = self.data.read().await;
        let norm = email.trim().to_lowercase();
        Ok(guard
            .users
            .values()
            .find(|u| u.email.trim().to_lowercase() == norm)
            .cloned())
    }

    async fn find_user_by_google_sub(&self, google_sub: &str) -> Result<Option<User>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .users
            .values()
            .find(|u| u.google_sub.as_deref() == Some(google_sub))
            .cloned())
    }

    async fn update_user(&self, user: &User) -> Result<User, DomainError> {
        let mut guard = self.data.write().await;
        if !guard.users.contains_key(&user.id) {
            return Err(DomainError::NotFound("Usuario no encontrado".to_string()));
        }
        guard.users.insert(user.id, user.clone());
        Ok(user.clone())
    }

    async fn add_workspace_member(
        &self,
        member: &WorkspaceMember,
    ) -> Result<WorkspaceMember, DomainError> {
        let mut guard = self.data.write().await;
        if let Some(existing) = guard
            .members
            .iter_mut()
            .find(|m| m.user_id == member.user_id && m.broker_id == member.broker_id)
        {
            existing.role = member.role;
            return Ok(existing.clone());
        }
        guard.members.push(member.clone());
        Ok(member.clone())
    }

    async fn find_workspace_member(
        &self,
        user_id: Uuid,
        broker_id: Uuid,
    ) -> Result<Option<WorkspaceMember>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .members
            .iter()
            .find(|m| m.user_id == user_id && m.broker_id == broker_id)
            .cloned())
    }

    async fn list_user_workspaces(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<WorkspaceSummary>, DomainError> {
        let guard = self.data.read().await;
        let mut list: Vec<WorkspaceSummary> = guard
            .members
            .iter()
            .filter(|m| m.user_id == user_id)
            .filter_map(|m| {
                guard
                    .brokers
                    .get(&m.broker_id)
                    .map(|broker| WorkspaceSummary {
                        broker: broker.clone(),
                        role: m.role,
                    })
            })
            .collect();
        list.sort_by_key(|item| item.broker.created_at);
        Ok(list)
    }

    async fn list_workspace_members(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<WorkspaceMemberDetail>, DomainError> {
        let guard = self.data.read().await;
        let mut out: Vec<WorkspaceMemberDetail> = guard
            .members
            .iter()
            .filter(|m| m.broker_id == broker_id)
            .filter_map(|m| {
                guard.users.get(&m.user_id).map(|u| WorkspaceMemberDetail {
                    id: m.id,
                    user_id: m.user_id,
                    broker_id: m.broker_id,
                    email: u.email.clone(),
                    full_name: u.full_name.clone(),
                    role: m.role,
                    created_at: m.created_at,
                })
            })
            .collect();
        out.sort_by_key(|m| m.created_at);
        Ok(out)
    }

    async fn remove_workspace_member(
        &self,
        broker_id: Uuid,
        user_id: Uuid,
    ) -> Result<bool, DomainError> {
        let mut guard = self.data.write().await;
        let before = guard.members.len();
        guard
            .members
            .retain(|m| !(m.broker_id == broker_id && m.user_id == user_id));
        Ok(guard.members.len() < before)
    }

    async fn create_workspace_invite(
        &self,
        invite: &WorkspaceInvite,
    ) -> Result<WorkspaceInvite, DomainError> {
        let mut guard = self.data.write().await;
        let mut stored = invite.clone();
        stored.email = stored.email.trim().to_lowercase();
        guard.invites.insert(stored.id, stored.clone());
        Ok(stored)
    }

    async fn find_workspace_invite_by_token(
        &self,
        token: &str,
    ) -> Result<Option<WorkspaceInvite>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .invites
            .values()
            .find(|inv| inv.token == token)
            .cloned())
    }

    async fn list_workspace_invites(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<WorkspaceInvite>, DomainError> {
        let guard = self.data.read().await;
        let mut list: Vec<WorkspaceInvite> = guard
            .invites
            .values()
            .filter(|inv| inv.broker_id == broker_id && inv.accepted_at.is_none())
            .cloned()
            .collect();
        list.sort_by_key(|a| std::cmp::Reverse(a.created_at));
        Ok(list)
    }

    async fn mark_workspace_invite_accepted(
        &self,
        invite_id: Uuid,
        accepted_at: DateTime<Utc>,
    ) -> Result<(), DomainError> {
        let mut guard = self.data.write().await;
        if let Some(inv) = guard.invites.get_mut(&invite_id) {
            inv.accepted_at = Some(accepted_at);
        }
        Ok(())
    }

    async fn delete_workspace_invite(
        &self,
        broker_id: Uuid,
        invite_id: Uuid,
    ) -> Result<bool, DomainError> {
        let mut guard = self.data.write().await;
        if guard
            .invites
            .get(&invite_id)
            .is_some_and(|inv| inv.broker_id == broker_id)
        {
            guard.invites.remove(&invite_id);
            return Ok(true);
        }
        Ok(false)
    }

    async fn create_broker(&self, broker: &Broker) -> Result<Broker, DomainError> {
        let mut guard = self.data.write().await;
        guard.brokers.insert(broker.id, broker.clone());
        Ok(broker.clone())
    }

    async fn find_broker_by_id(&self, broker_id: Uuid) -> Result<Option<Broker>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard.brokers.get(&broker_id).cloned())
    }

    async fn find_broker_by_user_id(&self, user_id: &str) -> Result<Option<Broker>, DomainError> {
        let guard = self.data.read().await;
        let norm = user_id.trim().to_lowercase();
        Ok(guard
            .brokers
            .values()
            .find(|b| b.user_id.trim().to_lowercase() == norm)
            .cloned())
    }

    async fn find_broker_by_google_sub(
        &self,
        google_sub: &str,
    ) -> Result<Option<Broker>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .brokers
            .values()
            .find(|b| b.google_sub.as_deref() == Some(google_sub))
            .cloned())
    }

    async fn update_broker(&self, broker: &Broker) -> Result<Broker, DomainError> {
        let mut guard = self.data.write().await;
        if !guard.brokers.contains_key(&broker.id) {
            return Err(DomainError::NotFound("Corredor no encontrado".to_string()));
        }
        guard.brokers.insert(broker.id, broker.clone());
        Ok(broker.clone())
    }

    async fn credit_broker_plan(
        &self,
        broker_id: Uuid,
        plan_tier: PlanTier,
        credits_to_add: i32,
    ) -> Result<Broker, DomainError> {
        let mut guard = self.data.write().await;
        let broker = guard
            .brokers
            .get_mut(&broker_id)
            .ok_or_else(|| DomainError::NotFound("Corredor no encontrado".to_string()))?;
        if !(plan_tier == PlanTier::Prepago
            && matches!(broker.plan_tier, PlanTier::Independiente | PlanTier::Pro))
        {
            broker.plan_tier = plan_tier;
        }
        if plan_tier == PlanTier::Pro && broker.seat_limit < 3 {
            broker.seat_limit = 3;
        }
        broker.credits_remaining = broker.credits_remaining.saturating_add(credits_to_add);
        Ok(broker.clone())
    }

    async fn decrement_broker_credit(&self, broker_id: Uuid) -> Result<Broker, DomainError> {
        let mut guard = self.data.write().await;
        let broker = guard
            .brokers
            .get_mut(&broker_id)
            .ok_or_else(|| DomainError::NotFound("Corredor no encontrado".to_string()))?;
        if broker.credits_remaining <= 0 {
            return Err(DomainError::PaymentRequired(
                "Has agotado tus evaluaciones disponibles. Actualiza tu plan o compra un Pack Prepago para continuar."
                    .to_string(),
            ));
        }
        broker.credits_remaining -= 1;
        Ok(broker.clone())
    }

    async fn create_property(&self, property: &Property) -> Result<Property, DomainError> {
        let mut guard = self.data.write().await;
        if guard.properties.values().any(|p| p.slug == property.slug) {
            return Err(DomainError::Conflict(format!(
                "El enlace '{}' ya está en uso",
                property.slug
            )));
        }
        guard.properties.insert(property.id, property.clone());
        Ok(property.clone())
    }

    async fn find_property_by_id(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Option<Property>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .properties
            .get(&property_id)
            .filter(|p| p.broker_id == broker_id)
            .cloned())
    }

    async fn find_property_by_slug(&self, slug: &str) -> Result<Option<Property>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard.properties.values().find(|p| p.slug == slug).cloned())
    }

    async fn list_properties_by_broker(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<Property>, DomainError> {
        let guard = self.data.read().await;
        let mut items: Vec<Property> = guard
            .properties
            .values()
            .filter(|p| p.broker_id == broker_id)
            .cloned()
            .collect();
        items.sort_by_key(|a| std::cmp::Reverse(a.created_at));
        Ok(items)
    }

    async fn update_property(&self, property: &Property) -> Result<Property, DomainError> {
        let mut guard = self.data.write().await;
        let existing = guard
            .properties
            .get(&property.id)
            .filter(|p| p.broker_id == property.broker_id);
        if existing.is_none() {
            return Err(DomainError::NotFound("Propiedad no encontrada".to_string()));
        }
        guard.properties.insert(property.id, property.clone());
        Ok(property.clone())
    }

    async fn create_application(&self, app: &Application) -> Result<Application, DomainError> {
        let mut guard = self.data.write().await;
        guard.applications.insert(app.id, app.clone());
        Ok(app.clone())
    }

    async fn find_application_by_id(
        &self,
        broker_id: Uuid,
        application_id: Uuid,
    ) -> Result<Option<Application>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .applications
            .get(&application_id)
            .filter(|a| a.broker_id == broker_id)
            .cloned())
    }

    async fn find_application_by_resume_token(
        &self,
        resume_token: &str,
    ) -> Result<Option<Application>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .applications
            .values()
            .find(|a| a.resume_token == resume_token)
            .cloned())
    }

    async fn list_applications_by_property(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Vec<Application>, DomainError> {
        let guard = self.data.read().await;
        let mut items: Vec<Application> = guard
            .applications
            .values()
            .filter(|a| a.broker_id == broker_id && a.property_id == property_id)
            .cloned()
            .collect();
        items.sort_by_key(|a| std::cmp::Reverse(a.created_at));
        Ok(items)
    }

    async fn update_application(&self, app: &Application) -> Result<Application, DomainError> {
        let mut guard = self.data.write().await;
        if !guard.applications.contains_key(&app.id) {
            return Err(DomainError::NotFound(
                "Postulación no encontrada".to_string(),
            ));
        }
        guard.applications.insert(app.id, app.clone());
        Ok(app.clone())
    }

    async fn create_participant(
        &self,
        participant: &Participant,
    ) -> Result<Participant, DomainError> {
        let mut guard = self.data.write().await;
        guard
            .participants
            .insert(participant.id, participant.clone());
        Ok(participant.clone())
    }

    async fn find_participant_by_delegate_token(
        &self,
        delegate_token: &str,
    ) -> Result<Option<Participant>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .participants
            .values()
            .find(|p| p.delegate_token.as_deref() == Some(delegate_token))
            .cloned())
    }

    async fn list_participants_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Participant>, DomainError> {
        let guard = self.data.read().await;
        let mut items: Vec<Participant> = guard
            .participants
            .values()
            .filter(|p| p.application_id == application_id)
            .cloned()
            .collect();
        items.sort_by_key(|a| a.created_at);
        Ok(items)
    }

    async fn create_document(&self, doc: &Document) -> Result<Document, DomainError> {
        let mut guard = self.data.write().await;
        guard.documents.insert(doc.id, doc.clone());
        Ok(doc.clone())
    }

    async fn find_document_by_id(
        &self,
        document_id: Uuid,
    ) -> Result<Option<Document>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard.documents.get(&document_id).cloned())
    }

    async fn list_documents_by_participant(
        &self,
        participant_id: Uuid,
    ) -> Result<Vec<Document>, DomainError> {
        let guard = self.data.read().await;
        let mut items: Vec<Document> = guard
            .documents
            .values()
            .filter(|d| d.participant_id == participant_id)
            .cloned()
            .collect();
        items.sort_by_key(|a| a.uploaded_at);
        Ok(items)
    }

    async fn list_documents_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Document>, DomainError> {
        let guard = self.data.read().await;
        let participant_ids: Vec<Uuid> = guard
            .participants
            .values()
            .filter(|p| p.application_id == application_id)
            .map(|p| p.id)
            .collect();
        let mut items: Vec<Document> = guard
            .documents
            .values()
            .filter(|d| participant_ids.contains(&d.participant_id))
            .cloned()
            .collect();
        items.sort_by_key(|a| a.uploaded_at);
        Ok(items)
    }

    async fn update_document(&self, doc: &Document) -> Result<Document, DomainError> {
        let mut guard = self.data.write().await;
        if !guard.documents.contains_key(&doc.id) {
            return Err(DomainError::NotFound("Documento no encontrado".to_string()));
        }
        guard.documents.insert(doc.id, doc.clone());
        Ok(doc.clone())
    }

    async fn purge_expired_documents(&self, now: DateTime<Utc>) -> Result<u64, DomainError> {
        let mut guard = self.data.write().await;
        let mut purged = 0u64;
        for doc in guard.documents.values_mut() {
            if doc.expires_at <= now && !doc.storage_path.is_empty() {
                doc.storage_path.clear();
                purged += 1;
            }
        }
        Ok(purged)
    }

    async fn create_extraction(&self, extraction: &Extraction) -> Result<Extraction, DomainError> {
        let mut guard = self.data.write().await;
        guard.extractions.insert(extraction.id, extraction.clone());
        Ok(extraction.clone())
    }

    async fn list_extractions_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Extraction>, DomainError> {
        let guard = self.data.read().await;
        let participant_ids: Vec<Uuid> = guard
            .participants
            .values()
            .filter(|p| p.application_id == application_id)
            .map(|p| p.id)
            .collect();
        let doc_ids: Vec<Uuid> = guard
            .documents
            .values()
            .filter(|d| participant_ids.contains(&d.participant_id))
            .map(|d| d.id)
            .collect();
        let items: Vec<Extraction> = guard
            .extractions
            .values()
            .filter(|e| doc_ids.contains(&e.document_id))
            .cloned()
            .collect();
        Ok(items)
    }

    async fn replace_verification_checks(
        &self,
        application_id: Uuid,
        checks: &[VerificationCheck],
    ) -> Result<Vec<VerificationCheck>, DomainError> {
        let mut guard = self.data.write().await;
        guard.checks.insert(application_id, checks.to_vec());
        Ok(checks.to_vec())
    }

    async fn list_verification_checks(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<VerificationCheck>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .checks
            .get(&application_id)
            .cloned()
            .unwrap_or_default())
    }

    async fn update_verification_check(
        &self,
        broker_id: Uuid,
        application_id: Uuid,
        check_id: Uuid,
        broker_dismissed: bool,
        broker_override_note: Option<String>,
    ) -> Result<Option<VerificationCheck>, DomainError> {
        let mut guard = self.data.write().await;
        let Some(list) = guard.checks.get_mut(&application_id) else {
            return Ok(None);
        };
        for check in list.iter_mut() {
            if check.id == check_id && check.broker_id == broker_id {
                check.broker_dismissed = broker_dismissed;
                check.broker_override_note = broker_override_note;
                return Ok(Some(check.clone()));
            }
        }
        Ok(None)
    }

    async fn create_landlord_share(
        &self,
        share: &LandlordShare,
    ) -> Result<LandlordShare, DomainError> {
        let mut guard = self.data.write().await;
        guard.shares.insert(share.id, share.clone());
        Ok(share.clone())
    }

    async fn find_landlord_share_by_token(
        &self,
        share_token: &str,
    ) -> Result<Option<LandlordShare>, DomainError> {
        let guard = self.data.read().await;
        Ok(guard
            .shares
            .values()
            .find(|s| s.share_token == share_token)
            .cloned())
    }

    async fn list_landlord_shares_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<LandlordShare>, DomainError> {
        let guard = self.data.read().await;
        let mut items: Vec<LandlordShare> = guard
            .shares
            .values()
            .filter(|s| s.application_id == application_id)
            .cloned()
            .collect();
        items.sort_by_key(|a| std::cmp::Reverse(a.created_at));
        Ok(items)
    }

    async fn update_landlord_share(
        &self,
        share: &LandlordShare,
    ) -> Result<LandlordShare, DomainError> {
        let mut guard = self.data.write().await;
        if !guard.shares.contains_key(&share.id) {
            return Err(DomainError::NotFound(
                "Enlace de Ficha no encontrado".to_string(),
            ));
        }
        guard.shares.insert(share.id, share.clone());
        Ok(share.clone())
    }
}

/// Thread-safe in-memory session/rate-limit store for local dev & tests.
#[derive(Clone, Default)]
pub struct InMemorySessionStore {
    items: Arc<RwLock<HashMap<(String, String), serde_json::Value>>>,
}

impl InMemorySessionStore {
    pub fn new() -> Self {
        Self::default()
    }
}

#[async_trait]
impl SessionStore for InMemorySessionStore {
    async fn put_item(
        &self,
        pk: &str,
        sk: &str,
        payload: &serde_json::Value,
        _ttl_epoch_secs: Option<i64>,
    ) -> Result<(), DomainError> {
        let mut guard = self.items.write().await;
        guard.insert((pk.to_string(), sk.to_string()), payload.clone());
        Ok(())
    }

    async fn get_item(&self, pk: &str, sk: &str) -> Result<Option<serde_json::Value>, DomainError> {
        let guard = self.items.read().await;
        Ok(guard.get(&(pk.to_string(), sk.to_string())).cloned())
    }

    async fn delete_item(&self, pk: &str, sk: &str) -> Result<(), DomainError> {
        let mut guard = self.items.write().await;
        guard.remove(&(pk.to_string(), sk.to_string()));
        Ok(())
    }
}

/// Local stub presigner when S3 buckets are not configured in local dev / tests.
#[derive(Clone, Default)]
pub struct LocalStubDocumentStorage;

impl LocalStubDocumentStorage {
    pub fn new() -> Self {
        Self
    }
}

#[async_trait]
impl DocumentStorage for LocalStubDocumentStorage {
    async fn presign_upload_url(
        &self,
        bucket: &str,
        object_key: &str,
        _content_type: &str,
        expires_in_secs: u64,
    ) -> Result<String, DomainError> {
        Ok(format!(
            "https://local-s3.arrenda.test/{bucket}/{object_key}?mode=put&expires={expires_in_secs}"
        ))
    }

    async fn presign_download_url(
        &self,
        bucket: &str,
        object_key: &str,
        expires_in_secs: u64,
    ) -> Result<String, DomainError> {
        Ok(format!(
            "https://local-s3.arrenda.test/{bucket}/{object_key}?mode=get&expires={expires_in_secs}"
        ))
    }
}
