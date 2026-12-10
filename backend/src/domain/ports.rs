use async_trait::async_trait;
use uuid::Uuid;

use crate::domain::entities::{Application, Property};
use crate::domain::error::DomainError;

/// Repository port for broker rental properties (strictly tenant-scoped by `broker_id`).
#[async_trait]
pub trait PropertyRepository: Send + Sync {
    async fn find_by_id(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Option<Property>, DomainError>;

    async fn find_by_slug(&self, slug: &str) -> Result<Option<Property>, DomainError>;

    async fn list_by_broker(&self, broker_id: Uuid) -> Result<Vec<Property>, DomainError>;

    async fn create(&self, property: &Property) -> Result<Property, DomainError>;
}

/// Repository port for tenant rental applications.
#[async_trait]
pub trait ApplicationRepository: Send + Sync {
    async fn find_by_id(
        &self,
        broker_id: Uuid,
        application_id: Uuid,
    ) -> Result<Option<Application>, DomainError>;

    async fn find_by_resume_token(
        &self,
        resume_token: &str,
    ) -> Result<Option<Application>, DomainError>;

    async fn list_by_property(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Vec<Application>, DomainError>;
}

/// Ephemeral session, intake draft, and background job state store (DynamoDB adapter).
#[async_trait]
pub trait SessionStore: Send + Sync {
    async fn put_item(
        &self,
        pk: &str,
        sk: &str,
        payload: &serde_json::Value,
        ttl_epoch_secs: Option<i64>,
    ) -> Result<(), DomainError>;

    async fn get_item(
        &self,
        pk: &str,
        sk: &str,
    ) -> Result<Option<serde_json::Value>, DomainError>;

    async fn delete_item(&self, pk: &str, sk: &str) -> Result<(), DomainError>;
}

/// Private object storage port generating short-lived signed URLs.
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
}

/// Runtime configuration provider (env + AWS SSM Parameter Store).
#[async_trait]
pub trait ConfigProvider: Send + Sync {
    async fn get_parameter(&self, key: &str) -> Result<Option<String>, DomainError>;
}
