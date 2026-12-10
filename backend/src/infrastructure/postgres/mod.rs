use std::time::Duration;

use async_trait::async_trait;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions, PgSslMode};
use sqlx::PgPool;
use uuid::Uuid;

use crate::domain::entities::{Application, Property};
use crate::domain::error::DomainError;
use crate::domain::ports::{ApplicationRepository, PropertyRepository};
use crate::infrastructure::config::AppConfig;

/// Builds a SQLx PostgreSQL connection pool with TLS enabled.
pub async fn create_pg_pool(config: &AppConfig) -> Result<PgPool, DomainError> {
    let host = config
        .db_host
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_HOST no configurado".to_string()))?;
    let database = config
        .db_name
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_NAME no configurado".to_string()))?;
    let username = config
        .db_username
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_USERNAME no configurado".to_string()))?;
    let password = config
        .db_password
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_PASSWORD no configurado".to_string()))?;

    let ssl_mode = if host == "localhost" || host == "127.0.0.1" {
        PgSslMode::Prefer
    } else {
        PgSslMode::Require
    };

    let options = PgConnectOptions::new()
        .host(host)
        .port(config.db_port)
        .database(database)
        .username(username)
        .password(password)
        .ssl_mode(ssl_mode);

    PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(options)
        .await
        .map_err(|err| DomainError::Persistence(format!("No se pudo conectar a PostgreSQL: {err}")))
}

/// Runs embedded SQL migrations from `backend/migrations/`.
pub async fn run_migrations(pool: &PgPool) -> Result<(), DomainError> {
    sqlx::migrate!("./migrations")
        .run(pool)
        .await
        .map_err(|err| DomainError::Persistence(format!("Error ejecutando migraciones: {err}")))
}

/// PostgreSQL implementation skeleton for `PropertyRepository`.
#[derive(Clone)]
pub struct PostgresPropertyRepository {
    _pool: PgPool,
}

impl PostgresPropertyRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { _pool: pool }
    }
}

#[async_trait]
impl PropertyRepository for PostgresPropertyRepository {
    async fn find_by_id(
        &self,
        _broker_id: Uuid,
        _property_id: Uuid,
    ) -> Result<Option<Property>, DomainError> {
        Err(DomainError::NotImplemented(
            "PostgresPropertyRepository::find_by_id se implementa en Fase 1".to_string(),
        ))
    }

    async fn find_by_slug(&self, _slug: &str) -> Result<Option<Property>, DomainError> {
        Err(DomainError::NotImplemented(
            "PostgresPropertyRepository::find_by_slug se implementa en Fase 1".to_string(),
        ))
    }

    async fn list_by_broker(&self, _broker_id: Uuid) -> Result<Vec<Property>, DomainError> {
        Err(DomainError::NotImplemented(
            "PostgresPropertyRepository::list_by_broker se implementa en Fase 1".to_string(),
        ))
    }

    async fn create(&self, _property: &Property) -> Result<Property, DomainError> {
        Err(DomainError::NotImplemented(
            "PostgresPropertyRepository::create se implementa en Fase 1".to_string(),
        ))
    }
}

/// PostgreSQL implementation skeleton for `ApplicationRepository`.
#[derive(Clone)]
pub struct PostgresApplicationRepository {
    _pool: PgPool,
}

impl PostgresApplicationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { _pool: pool }
    }
}

#[async_trait]
impl ApplicationRepository for PostgresApplicationRepository {
    async fn find_by_id(
        &self,
        _broker_id: Uuid,
        _application_id: Uuid,
    ) -> Result<Option<Application>, DomainError> {
        Err(DomainError::NotImplemented(
            "PostgresApplicationRepository::find_by_id se implementa en Fase 2".to_string(),
        ))
    }

    async fn find_by_resume_token(
        &self,
        _resume_token: &str,
    ) -> Result<Option<Application>, DomainError> {
        Err(DomainError::NotImplemented(
            "PostgresApplicationRepository::find_by_resume_token se implementa en Fase 2"
                .to_string(),
        ))
    }

    async fn list_by_property(
        &self,
        _broker_id: Uuid,
        _property_id: Uuid,
    ) -> Result<Vec<Application>, DomainError> {
        Err(DomainError::NotImplemented(
            "PostgresApplicationRepository::list_by_property se implementa en Fase 2".to_string(),
        ))
    }
}
