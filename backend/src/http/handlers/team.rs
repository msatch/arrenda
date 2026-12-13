use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::entities::{
    WorkspaceInvite, WorkspaceMember, WorkspaceMemberDetail, WorkspaceRole, WorkspaceSummary,
};
use crate::domain::error::DomainError;
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::infrastructure::auth::generate_token;

const INVITE_TTL_DAYS: i64 = 7;

#[derive(Debug, Serialize)]
pub struct TeamSummaryResponse {
    pub workspace_id: Uuid,
    pub seat_limit: i32,
    pub seats_used: usize,
    pub current_role: WorkspaceRole,
    pub members: Vec<WorkspaceMemberDetail>,
    pub pending_invites: Vec<WorkspaceInvite>,
}

#[derive(Debug, Deserialize)]
pub struct CreateInviteRequest {
    pub email: String,
    #[serde(default = "default_invite_role")]
    pub role: WorkspaceRole,
}

fn default_invite_role() -> WorkspaceRole {
    WorkspaceRole::Agent
}

#[derive(Debug, Serialize)]
pub struct CreateInviteResponse {
    pub invite: WorkspaceInvite,
    pub invite_url: String,
}

#[derive(Debug, Serialize)]
pub struct PublicInvitePreview {
    pub workspace_name: String,
    pub invited_email: String,
    pub role: WorkspaceRole,
    pub expired: bool,
    pub accepted: bool,
}

/// Lists active members, pending invitations, and seat quota for the active workspace.
pub async fn list_team(
    auth: AuthBroker,
    State(state): State<AppState>,
) -> Result<Json<TeamSummaryResponse>, ApiError> {
    let broker = state
        .repo
        .find_broker_by_id(auth.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredora no encontrada"))?;

    let members = state.repo.list_workspace_members(auth.broker_id).await?;
    let now = Utc::now();
    let pending_invites: Vec<WorkspaceInvite> = state
        .repo
        .list_workspace_invites(auth.broker_id)
        .await?
        .into_iter()
        .filter(|inv| inv.accepted_at.is_none() && inv.expires_at > now)
        .collect();

    let seats_used = members.len() + pending_invites.len();

    Ok(Json(TeamSummaryResponse {
        workspace_id: auth.broker_id,
        seat_limit: broker.seat_limit,
        seats_used,
        current_role: auth.role,
        members,
        pending_invites,
    }))
}

/// Creates a 7-day team invitation for the active workspace, enforcing seat limits and RBAC.
pub async fn create_invite(
    auth: AuthBroker,
    State(state): State<AppState>,
    Json(req): Json<CreateInviteRequest>,
) -> Result<(StatusCode, Json<CreateInviteResponse>), ApiError> {
    if auth.role == WorkspaceRole::Agent {
        return Err(ApiError::forbidden(
            "Solo el dueño o administrador puede invitar integrantes al equipo",
        ));
    }
    if req.role == WorkspaceRole::Owner {
        return Err(ApiError::validation(
            "No es posible invitar con rol de dueño; elige 'admin' o 'agent'",
        ));
    }
    if auth.role == WorkspaceRole::Admin && req.role != WorkspaceRole::Agent {
        return Err(ApiError::forbidden(
            "Solo el dueño puede invitar administradores",
        ));
    }

    let email = req.email.trim().to_lowercase();
    if email.is_empty() || !email.contains('@') {
        return Err(ApiError::validation("Ingresa un correo electrónico válido"));
    }

    let inviter_id = auth
        .auth_user_id
        .ok_or_else(|| ApiError::unauthorized("Inicia sesión nuevamente para invitar"))?;

    let broker = state
        .repo
        .find_broker_by_id(auth.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredora no encontrada"))?;

    let members = state.repo.list_workspace_members(auth.broker_id).await?;
    if members.iter().any(|m| m.email.eq_ignore_ascii_case(&email)) {
        return Err(ApiError::from(DomainError::Conflict(
            "Esta persona ya forma parte del equipo de esta corredora".to_string(),
        )));
    }

    let now = Utc::now();
    let active_invites: Vec<WorkspaceInvite> = state
        .repo
        .list_workspace_invites(auth.broker_id)
        .await?
        .into_iter()
        .filter(|inv| inv.accepted_at.is_none() && inv.expires_at > now)
        .collect();

    if active_invites
        .iter()
        .any(|inv| inv.email.eq_ignore_ascii_case(&email))
    {
        return Err(ApiError::from(DomainError::Conflict(
            "Ya existe una invitación pendiente para ese correo".to_string(),
        )));
    }

    let seats_used = members.len() + active_invites.len();
    if seats_used >= broker.seat_limit as usize {
        return Err(ApiError::from(DomainError::PaymentRequired(format!(
            "Tu plan actual incluye hasta {} integrante(s). Actualiza a Plan Pro / Corredora (hasta 3 asientos) para invitar a tu equipo.",
            broker.seat_limit
        ))));
    }

    let token = generate_token(24);
    let invite = WorkspaceInvite {
        id: Uuid::new_v4(),
        broker_id: auth.broker_id,
        email,
        role: req.role,
        token: token.clone(),
        invited_by: inviter_id,
        expires_at: now + Duration::days(INVITE_TTL_DAYS),
        accepted_at: None,
        created_at: now,
    };

    let created = state.repo.create_workspace_invite(&invite).await?;
    let invite_url = format!(
        "{}/invitacion/{}",
        state.config.public_base_url().trim_end_matches('/'),
        token
    );

    Ok((
        StatusCode::CREATED,
        Json(CreateInviteResponse {
            invite: created,
            invite_url,
        }),
    ))
}

/// Revokes a pending team invitation.
pub async fn revoke_invite(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(invite_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    if auth.role == WorkspaceRole::Agent {
        return Err(ApiError::forbidden(
            "Solo el dueño o administrador puede revocar invitaciones",
        ));
    }

    let deleted = state
        .repo
        .delete_workspace_invite(auth.broker_id, invite_id)
        .await?;
    if !deleted {
        return Err(ApiError::not_found("Invitación no encontrada"));
    }

    Ok(StatusCode::NO_CONTENT)
}

/// Removes a team member from the active workspace (immediate Ley 21.719 access revocation).
pub async fn remove_member(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(target_user_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    if auth.role == WorkspaceRole::Agent {
        return Err(ApiError::forbidden(
            "Solo el dueño o administrador puede remover integrantes",
        ));
    }

    let target = state
        .repo
        .find_workspace_member(target_user_id, auth.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Integrante no encontrado en esta corredora"))?;

    if target.role == WorkspaceRole::Owner {
        return Err(ApiError::forbidden(
            "No es posible remover al dueño de la corredora",
        ));
    }
    if auth.role == WorkspaceRole::Admin && target.role != WorkspaceRole::Agent {
        return Err(ApiError::forbidden(
            "Solo el dueño puede remover a otro administrador",
        ));
    }

    state
        .repo
        .remove_workspace_member(auth.broker_id, target_user_id)
        .await?;

    Ok(StatusCode::NO_CONTENT)
}

/// Public preview of a workspace invitation link (`/invitacion/:token`).
pub async fn get_public_invite(
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> Result<Json<PublicInvitePreview>, ApiError> {
    let invite = state
        .repo
        .find_workspace_invite_by_token(token.trim())
        .await?
        .ok_or_else(|| ApiError::not_found("Invitación no encontrada o revocada"))?;

    let broker = state
        .repo
        .find_broker_by_id(invite.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredora no encontrada"))?;

    let workspace_name = broker
        .agency_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(broker.full_name);

    Ok(Json(PublicInvitePreview {
        workspace_name,
        invited_email: invite.email,
        role: invite.role,
        expired: invite.expires_at <= Utc::now(),
        accepted: invite.accepted_at.is_some(),
    }))
}

/// Accepts a workspace invitation as the currently authenticated personal user.
pub async fn accept_invite(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> Result<Json<WorkspaceSummary>, ApiError> {
    let user_id = auth
        .auth_user_id
        .ok_or_else(|| ApiError::unauthorized("Inicia sesión para aceptar la invitación"))?;

    let invite = state
        .repo
        .find_workspace_invite_by_token(token.trim())
        .await?
        .ok_or_else(|| ApiError::not_found("Invitación no encontrada o revocada"))?;

    if invite.accepted_at.is_some() {
        return Err(ApiError::from(DomainError::Conflict(
            "Esta invitación ya fue utilizada".to_string(),
        )));
    }
    if invite.expires_at <= Utc::now() {
        return Err(ApiError::from(DomainError::Expired(
            "Esta invitación ha expirado. Solicita una nueva al dueño de la corredora.".to_string(),
        )));
    }

    let broker = state
        .repo
        .find_broker_by_id(invite.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredora no encontrada"))?;

    // Check if already a member
    if let Some(existing) = state
        .repo
        .find_workspace_member(user_id, invite.broker_id)
        .await?
    {
        state
            .repo
            .mark_workspace_invite_accepted(invite.id, Utc::now())
            .await?;
        return Ok(Json(WorkspaceSummary {
            broker,
            role: existing.role,
        }));
    }

    // Re-verify active member count against seat_limit
    let members = state.repo.list_workspace_members(invite.broker_id).await?;
    if members.len() >= broker.seat_limit as usize {
        return Err(ApiError::from(DomainError::PaymentRequired(
            "La corredora alcanzó el límite de asientos de su plan actual".to_string(),
        )));
    }

    let now = Utc::now();
    state
        .repo
        .add_workspace_member(&WorkspaceMember {
            id: Uuid::new_v4(),
            user_id,
            broker_id: invite.broker_id,
            role: invite.role,
            created_at: now,
        })
        .await?;
    state
        .repo
        .mark_workspace_invite_accepted(invite.id, now)
        .await?;

    Ok(Json(WorkspaceSummary {
        broker,
        role: invite.role,
    }))
}
