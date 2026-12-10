use std::sync::Arc;

use crate::application::health_service::HealthService;
use crate::application::property_service::PropertyService;
use crate::application::verification_service::VerificationService;
use crate::infrastructure::config::AppConfig;

/// Shared application state injected into Axum handlers.
#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    pub health_service: HealthService,
    pub property_service: PropertyService,
    pub verification_service: VerificationService,
}

impl AppState {
    pub fn new(
        config: AppConfig,
        property_service: PropertyService,
        verification_service: VerificationService,
    ) -> Self {
        let health_service = HealthService::new(config.stage.clone(), config.has_database_config());
        Self {
            config: Arc::new(config),
            health_service,
            property_service,
            verification_service,
        }
    }
}
