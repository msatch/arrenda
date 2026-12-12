use async_trait::async_trait;
use axum::extract::FromRequestParts;
use axum::http::header::AUTHORIZATION;
use axum::http::request::Parts;
use uuid::Uuid;

use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::infrastructure::auth::verify_jwt;

/// Authenticated broker identity extracted strictly from `Authorization: Bearer <jwt>`.
#[derive(Debug, Clone)]
pub struct AuthBroker {
    pub broker_id: Uuid,
    pub user_id: String,
}

#[async_trait]
impl FromRequestParts<AppState> for AuthBroker {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let header_val = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| {
                ApiError::unauthorized("Se requiere encabezado Authorization: Bearer <token>")
            })?;

        let token = header_val.strip_prefix("Bearer ").ok_or_else(|| {
            ApiError::unauthorized("Formato inválido; usa Authorization: Bearer <token>")
        })?;

        let claims = verify_jwt(token, &state.config.jwt_secret())?;
        Ok(Self {
            broker_id: claims.sub,
            user_id: claims.user_id,
        })
    }
}
