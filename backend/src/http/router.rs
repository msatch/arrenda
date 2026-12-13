use axum::extract::State;
use axum::routing::{delete, get, patch, post};
use axum::{Json, Router};
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

use crate::application::health_service::HealthStatus;
use crate::domain::chile::verification::VerificationInput;
use crate::domain::entities::VerificationCheck;
use crate::http::handlers::{auth_brokers, billing, fichas, intake, properties, team, triage};
use crate::http::state::AppState;

/// Builds the full Axum router mounted under `/api/v1` covering all 5 V1 modules (Spec 00).
pub fn build_router(state: AppState) -> Router {
    let api_v1 = Router::new()
        .route("/health", get(health_handler))
        // Auth (Local + Google OAuth 2.0 / OIDC + PKCE)
        .route("/auth/providers", get(auth_brokers::get_auth_providers))
        .route("/auth/register", post(auth_brokers::register))
        .route("/auth/login", post(auth_brokers::login))
        .route("/auth/google/start", get(auth_brokers::google_oauth_start))
        .route(
            "/auth/google/callback",
            get(auth_brokers::google_oauth_callback),
        )
        .route(
            "/auth/google/exchange",
            post(auth_brokers::google_oauth_exchange),
        )
        // Billing & Retention (Phase 6)
        .route("/billing/summary", get(billing::get_summary))
        .route("/billing/checkout", post(billing::create_checkout))
        .route(
            "/billing/webhooks/mercadopago",
            post(billing::webhook_mercadopago),
        )
        .route("/billing/webhooks/flow", post(billing::webhook_flow))
        .route(
            "/internal/retention/reconcile",
            post(billing::reconcile_retention),
        )
        // Workspaces / Companies & Team Seats (Multi-Company Profiles + Plan Pro)
        .route(
            "/workspaces",
            get(auth_brokers::list_workspaces).post(auth_brokers::create_workspace),
        )
        .route("/workspaces/members", get(team::list_team))
        .route("/workspaces/members/:user_id", delete(team::remove_member))
        .route("/workspaces/invites", post(team::create_invite))
        .route(
            "/workspaces/invites/:invite_id",
            delete(team::revoke_invite),
        )
        .route("/invites/:token/accept", post(team::accept_invite))
        // Public invite preview
        .route("/public/invites/:token", get(team::get_public_invite))
        // Brokers (Module 1)
        .route(
            "/brokers/me",
            get(auth_brokers::get_me).patch(auth_brokers::patch_me),
        )
        .route("/brokers/me/logo-upload", post(auth_brokers::logo_upload))
        // Properties (Module 1)
        .route(
            "/properties",
            get(properties::list_properties).post(properties::create_property),
        )
        .route("/properties/prefill-url", post(properties::prefill_url))
        .route(
            "/properties/:id",
            get(properties::get_property).patch(properties::patch_property),
        )
        // Property Applications & Comparison (Module 4)
        .route(
            "/properties/:id/applications",
            get(triage::list_property_applications),
        )
        .route("/properties/:id/compare", get(triage::compare_candidates))
        // Applications, Verification & Fichas (Modules 3, 4, 5)
        .route("/applications/verify-preview", post(verify_preview_handler))
        .route(
            "/applications/:id",
            get(triage::get_application_detail).patch(triage::patch_application),
        )
        .route(
            "/applications/:id/missing-docs-message",
            get(triage::get_missing_docs_message),
        )
        .route("/applications/:id/verify", post(triage::verify_application))
        .route(
            "/applications/:id/checks/:check_id",
            patch(triage::override_verification_check),
        )
        .route("/applications/:id/fichas", post(fichas::create_ficha))
        .route(
            "/applications/:id/fichas/preview",
            get(fichas::preview_ficha),
        )
        // Broker Document Preview (Module 4)
        .route(
            "/documents/:id/presign-view",
            get(triage::presign_document_view),
        )
        // Public Token-Gated Routes (Modules 1, 2, 5)
        .route(
            "/public/branding/:broker_id/:filename",
            get(auth_brokers::get_public_broker_logo),
        )
        .route(
            "/public/properties/:slug",
            get(properties::get_public_property),
        )
        .route(
            "/public/properties/:slug/applications",
            post(intake::submit_prequalification),
        )
        .route(
            "/public/apply/:resume_token",
            get(intake::get_resume_application),
        )
        .route(
            "/public/apply/:resume_token/consent",
            patch(intake::accept_consent),
        )
        .route(
            "/public/apply/:resume_token/participants",
            post(intake::add_delegate_participant),
        )
        .route(
            "/public/delegate/:delegate_token",
            get(intake::get_delegate_portal),
        )
        .route(
            "/public/documents/presign-upload",
            post(intake::presign_document_upload),
        )
        .route(
            "/public/documents/:id/complete",
            post(intake::complete_document_upload),
        )
        .route("/public/fichas/:share_token", get(fichas::get_public_ficha))
        .route(
            "/public/fichas/:share_token/unlock",
            post(fichas::unlock_public_ficha),
        )
        .route(
            "/public/fichas/:share_token/bundle",
            get(fichas::get_public_ficha_bundle),
        )
        .route(
            "/public/fichas/:share_token/decision",
            post(fichas::submit_landlord_decision),
        );

    Router::new()
        .nest("/api/v1", api_v1)
        .layer(TraceLayer::new_for_http())
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any),
        )
        .with_state(state)
}

async fn health_handler(State(state): State<AppState>) -> Json<HealthStatus> {
    Json(state.health_service.check())
}

async fn verify_preview_handler(
    State(state): State<AppState>,
    Json(input): Json<VerificationInput>,
) -> Json<Vec<VerificationCheck>> {
    Json(state.verification_service.evaluate(&input))
}
