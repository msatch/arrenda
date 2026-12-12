use std::sync::Arc;

use crate::application::health_service::HealthService;
use crate::application::property_service::PropertyService;
use crate::application::verification_service::VerificationService;
use crate::domain::ports::{ArrendaRepository, DocumentExtractor, DocumentStorage, SessionStore};
use crate::infrastructure::config::AppConfig;
use crate::infrastructure::google_oauth::{GoogleOAuthProvider, HttpGoogleOAuthClient};

/// Shared application state injected into Axum handlers.
#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    pub repo: Arc<dyn ArrendaRepository>,
    pub sessions: Arc<dyn SessionStore>,
    pub storage: Arc<dyn DocumentStorage>,
    pub extractor: Arc<dyn DocumentExtractor>,
    pub google_oauth: Arc<dyn GoogleOAuthProvider>,
    pub health_service: HealthService,
    pub property_service: PropertyService,
    pub verification_service: VerificationService,
}

impl AppState {
    pub fn new(
        config: AppConfig,
        repo: Arc<dyn ArrendaRepository>,
        sessions: Arc<dyn SessionStore>,
        storage: Arc<dyn DocumentStorage>,
        extractor: Arc<dyn DocumentExtractor>,
    ) -> Self {
        let health_service = HealthService::new(config.stage.clone(), config.has_database_config());
        let property_service = PropertyService::new(Arc::clone(&repo));
        let verification_service = VerificationService::new();
        Self {
            config: Arc::new(config),
            repo,
            sessions,
            storage,
            extractor,
            google_oauth: Arc::new(HttpGoogleOAuthClient::new()),
            health_service,
            property_service,
            verification_service,
        }
    }

    pub fn with_google_oauth(mut self, google_oauth: Arc<dyn GoogleOAuthProvider>) -> Self {
        self.google_oauth = google_oauth;
        self
    }
}
