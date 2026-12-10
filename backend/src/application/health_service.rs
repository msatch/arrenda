use chrono::{DateTime, Utc};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct HealthStatus {
    pub status: &'static str,
    pub service: &'static str,
    pub version: &'static str,
    pub stage: String,
    pub database_configured: bool,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct HealthService {
    stage: String,
    database_configured: bool,
}

impl HealthService {
    pub fn new(stage: impl Into<String>, database_configured: bool) -> Self {
        Self {
            stage: stage.into(),
            database_configured,
        }
    }

    pub fn check(&self) -> HealthStatus {
        HealthStatus {
            status: "ok",
            service: "arrenda-api",
            version: env!("CARGO_PKG_VERSION"),
            stage: self.stage.clone(),
            database_configured: self.database_configured,
            timestamp: Utc::now(),
        }
    }
}
