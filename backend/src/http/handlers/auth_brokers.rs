use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::Redirect;
use axum::Json;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::entities::{Broker, PlanTier};
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::infrastructure::auth::{hash_secret, sign_jwt, verify_secret};

const JWT_TTL_SECS: i64 = 60 * 60 * 24 * 7;

#[derive(Debug, Deserialize)]
pub struct RegisterRequest {
    pub email: String,
    pub password: String,
    pub full_name: String,
    pub agency_name: Option<String>,
    pub whatsapp_phone: String,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize)]
pub struct AuthResponse {
    pub access_token: String,
    pub broker: Broker,
}

#[derive(Debug, Deserialize)]
pub struct UpdateBrokerRequest {
    pub full_name: Option<String>,
    pub agency_name: Option<String>,
    pub whatsapp_phone: Option<String>,
    pub logo_url: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct LogoUploadRequest {
    pub mime_type: String,
}

#[derive(Debug, Serialize)]
pub struct LogoUploadResponse {
    pub upload_url: String,
    pub logo_url: String,
    pub expires_in_seconds: u64,
}

pub async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterRequest>,
) -> Result<(StatusCode, Json<AuthResponse>), ApiError> {
    if req.email.trim().is_empty() || !req.email.contains('@') {
        return Err(ApiError::validation("Ingresa un correo electrónico válido"));
    }
    if req.password.len() < 6 {
        return Err(ApiError::validation(
            "La contraseña debe tener al menos 6 caracteres",
        ));
    }
    if req.full_name.trim().is_empty() {
        return Err(ApiError::validation("El nombre completo es obligatorio"));
    }

    let broker = Broker {
        id: Uuid::new_v4(),
        user_id: req.email.trim().to_lowercase(),
        full_name: req.full_name.trim().to_string(),
        agency_name: req
            .agency_name
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        whatsapp_phone: req.whatsapp_phone.trim().to_string(),
        logo_url: None,
        plan_tier: PlanTier::Free,
        credits_remaining: 3,
        password_hash: Some(hash_secret(&req.password)),
        created_at: Utc::now(),
    };

    let created = state.repo.create_broker(&broker).await?;
    let token = sign_jwt(
        created.id,
        &created.user_id,
        &state.config.jwt_secret(),
        JWT_TTL_SECS,
    )?;

    Ok((
        StatusCode::CREATED,
        Json(AuthResponse {
            access_token: token,
            broker: created,
        }),
    ))
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<Json<AuthResponse>, ApiError> {
    let broker = state
        .repo
        .find_broker_by_user_id(&req.email)
        .await?
        .ok_or_else(|| ApiError::unauthorized("Credenciales inválidas"))?;

    let valid = broker
        .password_hash
        .as_deref()
        .map(|h| verify_secret(&req.password, h))
        .unwrap_or(false);

    if !valid {
        return Err(ApiError::unauthorized("Credenciales inválidas"));
    }

    let token = sign_jwt(
        broker.id,
        &broker.user_id,
        &state.config.jwt_secret(),
        JWT_TTL_SECS,
    )?;

    Ok(Json(AuthResponse {
        access_token: token,
        broker,
    }))
}

pub async fn get_me(
    auth: AuthBroker,
    State(state): State<AppState>,
) -> Result<Json<Broker>, ApiError> {
    let broker = state
        .repo
        .find_broker_by_id(auth.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;
    Ok(Json(broker))
}

pub async fn patch_me(
    auth: AuthBroker,
    State(state): State<AppState>,
    Json(req): Json<UpdateBrokerRequest>,
) -> Result<Json<Broker>, ApiError> {
    let mut broker = state
        .repo
        .find_broker_by_id(auth.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;

    if let Some(name) = req.full_name {
        if name.trim().is_empty() {
            return Err(ApiError::validation("El nombre no puede estar vacío"));
        }
        broker.full_name = name.trim().to_string();
    }
    if req.agency_name.is_some() {
        broker.agency_name = req
            .agency_name
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
    }
    if let Some(phone) = req.whatsapp_phone {
        broker.whatsapp_phone = phone.trim().to_string();
    }
    if req.logo_url.is_some() {
        broker.logo_url = req.logo_url;
    }

    let updated = state.repo.update_broker(&broker).await?;
    Ok(Json(updated))
}

pub async fn logo_upload(
    auth: AuthBroker,
    State(state): State<AppState>,
    Json(req): Json<LogoUploadRequest>,
) -> Result<Json<LogoUploadResponse>, ApiError> {
    let ext = match req.mime_type.as_str() {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        _ => {
            return Err(ApiError::validation(
                "Formato de logo no soportado (usa PNG, JPEG o WebP)",
            ));
        }
    };

    let bucket = state
        .config
        .fichas_bucket
        .clone()
        .unwrap_or_else(|| format!("arrenda-{}-fichas", state.config.stage));
    let key = format!("{}/branding/logo.{ext}", auth.broker_id);
    let expires_in = 300;
    let upload_url = state
        .storage
        .presign_upload_url(&bucket, &key, &req.mime_type, expires_in)
        .await?;
    let logo_url = format!(
        "{}/api/v1/public/branding/{}/logo.{ext}",
        state.config.public_base_url(),
        auth.broker_id
    );

    Ok(Json(LogoUploadResponse {
        upload_url,
        logo_url,
        expires_in_seconds: expires_in,
    }))
}

pub async fn get_public_broker_logo(
    State(state): State<AppState>,
    Path((broker_id, filename)): Path<(Uuid, String)>,
) -> Result<Redirect, ApiError> {
    if !matches!(filename.as_str(), "logo.png" | "logo.jpg" | "logo.webp") {
        return Err(ApiError::not_found("Logo no encontrado"));
    }

    let bucket = state
        .config
        .fichas_bucket
        .clone()
        .unwrap_or_else(|| format!("arrenda-{}-fichas", state.config.stage));
    let key = format!("{broker_id}/branding/{filename}");
    let signed_url = state
        .storage
        .presign_download_url(&bucket, &key, 600)
        .await?;

    Ok(Redirect::temporary(&signed_url))
}
