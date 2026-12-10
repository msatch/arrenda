use axum::extract::State;
use axum::routing::{get, post};
use axum::{Json, Router};
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

use crate::application::health_service::HealthStatus;
use crate::domain::chile::verification::VerificationInput;
use crate::domain::entities::VerificationCheck;
use crate::http::error::ApiError;
use crate::http::state::AppState;

/// Builds the full Axum router mounted under `/api/v1`.
pub fn build_router(state: AppState) -> Router {
    let api_v1 = Router::new()
        .route("/health", get(health_handler))
        .nest("/brokers", brokers_router())
        .nest("/properties", properties_router())
        .nest("/applications", applications_router())
        .nest("/participants", participants_router())
        .nest("/documents", documents_router())
        .nest("/fichas", fichas_router());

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

fn brokers_router() -> Router<AppState> {
    Router::new().route(
        "/me",
        get(|| async {
            Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                "Perfil del corredor se implementa en Fase 1",
            ))
        }),
    )
}

fn properties_router() -> Router<AppState> {
    Router::new()
        .route(
            "/",
            get(|| async {
                Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                    "Listado de propiedades se implementa en Fase 1",
                ))
            })
            .post(|| async {
                Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                    "Creación de propiedad se implementa en Fase 1",
                ))
            }),
        )
        .route(
            "/:slug",
            get(|| async {
                Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                    "Detalle público de propiedad se implementa en Fase 1",
                ))
            }),
        )
}

fn applications_router() -> Router<AppState> {
    Router::new()
        .route(
            "/",
            get(|| async {
                Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                    "Listado de postulaciones se implementa en Fase 2",
                ))
            })
            .post(|| async {
                Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                    "Inicio de postulación y pre-calificación se implementa en Fase 2",
                ))
            }),
        )
        .route(
            "/verify-preview",
            post(verify_preview_handler),
        )
}

async fn verify_preview_handler(
    State(state): State<AppState>,
    Json(input): Json<VerificationInput>,
) -> Json<Vec<VerificationCheck>> {
    Json(state.verification_service.evaluate(&input))
}

fn participants_router() -> Router<AppState> {
    Router::new().route(
        "/:id",
        get(|| async {
            Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                "Gestión de co-postulante / aval se implementa en Fase 2",
            ))
        }),
    )
}

fn documents_router() -> Router<AppState> {
    Router::new().route(
        "/presign",
        post(|| async {
            Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                "Generación de URL firmada para subida de documentos se implementa en Fase 2",
            ))
        }),
    )
}

fn fichas_router() -> Router<AppState> {
    Router::new().route(
        "/:share_token",
        get(|| async {
            Err::<Json<serde_json::Value>, ApiError>(ApiError::not_implemented(
                "Vista compartible de Ficha del Postulante se implementa en Fase 5",
            ))
        }),
    )
}
