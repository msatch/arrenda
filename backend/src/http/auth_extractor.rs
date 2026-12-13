use async_trait::async_trait;
use axum::extract::FromRequestParts;
use axum::http::header::AUTHORIZATION;
use axum::http::request::Parts;
use uuid::Uuid;

use crate::domain::entities::WorkspaceRole;
use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::infrastructure::auth::verify_jwt;

/// Optional HTTP header selecting the active company/workspace (`broker_id`) for multi-company users.
pub const WORKSPACE_ID_HEADER: &str = "x-workspace-id";

/// Authenticated broker workspace context extracted from `Authorization: Bearer <jwt>`
/// and optional `X-Workspace-Id: <uuid>` header, validated against `workspace_members`.
#[derive(Debug, Clone)]
pub struct AuthBroker {
    pub broker_id: Uuid,
    pub user_id: String,
    pub auth_user_id: Option<Uuid>,
    pub role: WorkspaceRole,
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

        // Resolve optional X-Workspace-Id header
        let requested_workspace = match parts.headers.get(WORKSPACE_ID_HEADER) {
            Some(val) => {
                let raw = val
                    .to_str()
                    .map_err(|_| ApiError::validation("Encabezado X-Workspace-Id inválido"))?;
                let trimmed = raw.trim();
                if trimmed.is_empty() {
                    None
                } else {
                    Some(Uuid::parse_str(trimmed).map_err(|_| {
                        ApiError::validation("Encabezado X-Workspace-Id debe ser un UUID válido")
                    })?)
                }
            }
            None => None,
        };

        let target_broker_id = requested_workspace.unwrap_or(claims.sub);

        // Resolve personal User ID (from JWT `uid` claim, or fallback email lookup for legacy JWTs)
        let resolved_uid = match claims.uid {
            Some(uid) => Some(uid),
            None => state
                .repo
                .find_user_by_email(&claims.user_id)
                .await?
                .map(|u| u.id),
        };

        if let Some(uid) = resolved_uid {
            let member = state
                .repo
                .find_workspace_member(uid, target_broker_id)
                .await?
                .ok_or_else(|| {
                    ApiError::forbidden("No tienes acceso a esta corredora o empresa")
                })?;
            return Ok(Self {
                broker_id: target_broker_id,
                user_id: claims.user_id,
                auth_user_id: Some(uid),
                role: member.role,
            });
        }

        // Legacy fallback when a token was issued directly without a `users` record (e.g. unit tests)
        if requested_workspace.is_some() && target_broker_id != claims.sub {
            return Err(ApiError::forbidden(
                "No tienes acceso a esta corredora o empresa",
            ));
        }

        Ok(Self {
            broker_id: claims.sub,
            user_id: claims.user_id,
            auth_user_id: None,
            role: WorkspaceRole::Owner,
        })
    }
}
