use axum::extract::{Path, Query, State};
use axum::http::header::{CACHE_CONTROL, COOKIE, LOCATION, PRAGMA, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Redirect, Response};
use axum::Json;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::entities::{Broker, PlanTier};
use crate::domain::error::DomainError;
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::state::AppState;
use crate::infrastructure::auth::{
    constant_time_str_eq, generate_token, hash_secret, pkce_s256_challenge, sha256_b64url,
    sign_jwt, verify_secret,
};
use crate::infrastructure::google_oauth::{
    percent_encode_component, GoogleAuthUrlParams, GoogleCodeExchangeRequest, GoogleIdClaims,
};

/// 24-hour broker session JWT lifetime (RFC 8725 / OWASP session bounds).
const JWT_TTL_SECS: i64 = 60 * 60 * 24;
/// 10-minute lifetime for OAuth 2.0 PKCE + state + nonce handshake records.
const OAUTH_STATE_TTL_SECS: i64 = 60 * 10;
/// 60-second lifetime for single-use OAuth callback exchange tickets.
const OAUTH_TICKET_TTL_SECS: i64 = 60;
/// HttpOnly cookie binding the OAuth `state` to the initiating browser agent (Login CSRF defense).
const OAUTH_BINDING_COOKIE_NAME: &str = "arrenda_oauth_binding";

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

#[derive(Debug, Serialize)]
pub struct AuthProvidersResponse {
    pub google_enabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct GoogleStartQuery {
    pub return_to: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GoogleCallbackQuery {
    pub code: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GoogleExchangeRequest {
    pub ticket: String,
}

#[derive(Debug, Serialize)]
pub struct GoogleExchangeResponse {
    pub access_token: String,
    pub broker: Broker,
    pub return_to: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct OAuthStateRecord {
    code_verifier: String,
    nonce: String,
    browser_binding_hash: String,
    return_to: String,
    expires_at_ts: i64,
}

#[derive(Debug, Serialize, Deserialize)]
struct OAuthTicketRecord {
    broker_id: Uuid,
    return_to: String,
    expires_at_ts: i64,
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

fn no_store_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(PRAGMA, HeaderValue::from_static("no-cache"));
    headers
}

pub async fn get_auth_providers(
    State(state): State<AppState>,
) -> (HeaderMap, Json<AuthProvidersResponse>) {
    (
        no_store_headers(),
        Json(AuthProvidersResponse {
            google_enabled: state.config.has_google_oauth(),
        }),
    )
}

pub async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterRequest>,
) -> Result<(StatusCode, HeaderMap, Json<AuthResponse>), ApiError> {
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
        google_sub: None,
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
        no_store_headers(),
        Json(AuthResponse {
            access_token: token,
            broker: created,
        }),
    ))
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<(HeaderMap, Json<AuthResponse>), ApiError> {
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

    Ok((
        no_store_headers(),
        Json(AuthResponse {
            access_token: token,
            broker,
        }),
    ))
}

/// Starts the Google OAuth 2.0 + OpenID Connect Authorization Code + PKCE (`S256`) flow.
pub async fn google_oauth_start(
    State(state): State<AppState>,
    Query(query): Query<GoogleStartQuery>,
) -> Result<Response, ApiError> {
    let base_url = state.config.public_base_url();
    if !state.config.has_google_oauth() {
        return Ok(oauth_error_redirect(&base_url, "not_configured", false));
    }

    let client_id = state
        .config
        .google_client_id
        .as_deref()
        .unwrap_or_default()
        .trim()
        .to_string();
    let redirect_uri = state.config.google_redirect_uri();
    let secure_cookie = base_url.starts_with("https://") || redirect_uri.starts_with("https://");

    let return_to = sanitize_return_to(query.return_to.as_deref());
    let oauth_state = generate_token(32);
    let code_verifier = generate_token(32);
    let code_challenge = pkce_s256_challenge(&code_verifier);
    let nonce = generate_token(32);
    let browser_binding = generate_token(32);
    let browser_binding_hash = sha256_b64url(&browser_binding);

    let expires_at_ts = Utc::now().timestamp() + OAUTH_STATE_TTL_SECS;
    let state_record = OAuthStateRecord {
        code_verifier,
        nonce: nonce.clone(),
        browser_binding_hash,
        return_to,
        expires_at_ts,
    };

    let payload = serde_json::to_value(&state_record).map_err(|err| {
        DomainError::Configuration(format!("Error serializando estado OAuth: {err}"))
    })?;
    state
        .sessions
        .put_item(
            &format!("OAUTH_STATE#{oauth_state}"),
            "META",
            &payload,
            Some(expires_at_ts),
        )
        .await?;

    let auth_url = state
        .google_oauth
        .build_authorization_url(&GoogleAuthUrlParams {
            client_id,
            redirect_uri,
            state: oauth_state,
            nonce,
            code_challenge,
        });

    let cookie_value =
        build_oauth_binding_cookie(&browser_binding, OAUTH_STATE_TTL_SECS, secure_cookie);
    let mut headers = no_store_headers();
    if let Ok(loc) = HeaderValue::from_str(&auth_url) {
        headers.insert(LOCATION, loc);
    }
    if let Ok(cookie) = HeaderValue::from_str(&cookie_value) {
        headers.insert(SET_COOKIE, cookie);
    }

    Ok((StatusCode::FOUND, headers).into_response())
}

/// Handles Google's OAuth 2.0 callback, enforces CSRF cookie + `state` + PKCE + OIDC `nonce` + RS256 JWKS,
/// and redirects back to the SPA with a 60-second single-use exchange ticket (never exposing JWTs in URLs).
pub async fn google_oauth_callback(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<GoogleCallbackQuery>,
) -> Response {
    let base_url = state.config.public_base_url();
    let redirect_uri = state.config.google_redirect_uri();
    let secure_cookie = base_url.starts_with("https://") || redirect_uri.starts_with("https://");

    if let Some(ref err_code) = query.error {
        let mapped = if err_code == "access_denied" {
            "cancelled"
        } else {
            "provider_error"
        };
        return oauth_error_redirect(&base_url, mapped, secure_cookie);
    }

    let Some(code) = query.code.as_deref().filter(|s| !s.trim().is_empty()) else {
        return oauth_error_redirect(&base_url, "invalid_request", secure_cookie);
    };
    let Some(oauth_state) = query.state.as_deref().filter(|s| !s.trim().is_empty()) else {
        return oauth_error_redirect(&base_url, "invalid_state", secure_cookie);
    };

    if !state.config.has_google_oauth() {
        return oauth_error_redirect(&base_url, "not_configured", secure_cookie);
    }

    // Atomically fetch and immediately delete state record so it is strictly single-use.
    let state_pk = format!("OAUTH_STATE#{oauth_state}");
    let raw_record = match state.sessions.get_item(&state_pk, "META").await {
        Ok(Some(item)) => item,
        _ => return oauth_error_redirect(&base_url, "invalid_state", secure_cookie),
    };
    let _ = state.sessions.delete_item(&state_pk, "META").await;

    let Ok(record) = serde_json::from_value::<OAuthStateRecord>(raw_record) else {
        return oauth_error_redirect(&base_url, "invalid_state", secure_cookie);
    };

    let now = Utc::now().timestamp();
    if record.expires_at_ts < now {
        return oauth_error_redirect(&base_url, "expired_state", secure_cookie);
    }

    // Verify HttpOnly browser-binding cookie against stored SHA-256 hash (Login CSRF defense).
    let Some(cookie_binding) = extract_cookie(&headers, OAUTH_BINDING_COOKIE_NAME) else {
        return oauth_error_redirect(&base_url, "invalid_state", secure_cookie);
    };
    if !constant_time_str_eq(
        &sha256_b64url(&cookie_binding),
        &record.browser_binding_hash,
    ) {
        return oauth_error_redirect(&base_url, "invalid_state", secure_cookie);
    }

    let client_id = state
        .config
        .google_client_id
        .as_deref()
        .unwrap_or_default()
        .trim()
        .to_string();
    let client_secret = state
        .config
        .google_client_secret
        .as_deref()
        .unwrap_or_default()
        .trim()
        .to_string();

    let verified_claims = match state
        .google_oauth
        .exchange_code_and_verify(&GoogleCodeExchangeRequest {
            code: code.to_string(),
            code_verifier: record.code_verifier,
            expected_nonce: record.nonce,
            client_id,
            client_secret,
            redirect_uri,
        })
        .await
    {
        Ok(claims) => claims,
        Err(err) => {
            tracing::warn!(error = %err, "Google OAuth code exchange or ID token verification failed");
            return oauth_error_redirect(&base_url, "verification_failed", secure_cookie);
        }
    };

    let broker = match resolve_or_create_google_broker(&state, verified_claims).await {
        Ok(broker) => broker,
        Err(OAuthAccountError::PasswordAccountRequiresManualLogin) => {
            return oauth_error_redirect(&base_url, "account_exists_password", secure_cookie);
        }
        Err(OAuthAccountError::Storage(err)) => {
            tracing::error!(error = %err, "Failed to persist Google OAuth broker account");
            return oauth_error_redirect(&base_url, "server_error", secure_cookie);
        }
    };

    let ticket = generate_token(32);
    let ticket_expires_at = Utc::now().timestamp() + OAUTH_TICKET_TTL_SECS;
    let ticket_record = OAuthTicketRecord {
        broker_id: broker.id,
        return_to: record.return_to,
        expires_at_ts: ticket_expires_at,
    };
    let Ok(ticket_payload) = serde_json::to_value(&ticket_record) else {
        return oauth_error_redirect(&base_url, "server_error", secure_cookie);
    };

    if state
        .sessions
        .put_item(
            &format!("OAUTH_TICKET#{ticket}"),
            "META",
            &ticket_payload,
            Some(ticket_expires_at),
        )
        .await
        .is_err()
    {
        return oauth_error_redirect(&base_url, "server_error", secure_cookie);
    }

    let spa_callback = format!(
        "{}/auth/google/callback?ticket={}",
        base_url.trim_end_matches('/'),
        percent_encode_component(&ticket)
    );
    oauth_redirect_with_cleared_cookie(&spa_callback, secure_cookie)
}

/// Exchanges a 60-second single-use OAuth callback ticket for an HS256 broker JWT over JSON POST.
pub async fn google_oauth_exchange(
    State(state): State<AppState>,
    Json(req): Json<GoogleExchangeRequest>,
) -> Result<(HeaderMap, Json<GoogleExchangeResponse>), ApiError> {
    let ticket = req.ticket.trim();
    if ticket.is_empty() || ticket.len() > 128 {
        return Err(ApiError::unauthorized(
            "Código de sesión de Google inválido o expirado",
        ));
    }

    let ticket_pk = format!("OAUTH_TICKET#{ticket}");
    let raw_ticket = state
        .sessions
        .get_item(&ticket_pk, "META")
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized("Código de sesión de Google inválido o ya utilizado")
        })?;

    // Immediately burn the ticket so it cannot be replayed.
    state.sessions.delete_item(&ticket_pk, "META").await?;

    let record: OAuthTicketRecord = serde_json::from_value(raw_ticket)
        .map_err(|_| ApiError::unauthorized("Registro de sesión de Google inválido"))?;

    if record.expires_at_ts < Utc::now().timestamp() {
        return Err(ApiError::unauthorized(
            "El código de sesión de Google expiró; intenta iniciar sesión nuevamente",
        ));
    }

    let broker = state
        .repo
        .find_broker_by_id(record.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;

    let access_token = sign_jwt(
        broker.id,
        &broker.user_id,
        &state.config.jwt_secret(),
        JWT_TTL_SECS,
    )?;

    Ok((
        no_store_headers(),
        Json(GoogleExchangeResponse {
            access_token,
            broker,
            return_to: sanitize_return_to(Some(&record.return_to)),
        }),
    ))
}

enum OAuthAccountError {
    PasswordAccountRequiresManualLogin,
    Storage(DomainError),
}

async fn resolve_or_create_google_broker(
    state: &AppState,
    claims: GoogleIdClaims,
) -> Result<Broker, OAuthAccountError> {
    // 1. Primary lookup by immutable Google `sub` identifier.
    if let Some(existing) = state
        .repo
        .find_broker_by_google_sub(&claims.sub)
        .await
        .map_err(OAuthAccountError::Storage)?
    {
        return Ok(existing);
    }

    // 2. Existing account with matching email (`user_id`): only auto-link when Google is
    //    authoritative for the domain (@gmail.com / @googlemail.com or Google Workspace `hd`)
    //    to prevent pre-hijacking of password-protected accounts on non-Workspace custom domains.
    if let Some(mut existing) = state
        .repo
        .find_broker_by_user_id(&claims.email)
        .await
        .map_err(OAuthAccountError::Storage)?
    {
        if existing.google_sub.is_none() {
            if existing.password_hash.is_some() && !claims.is_authoritative_email() {
                return Err(OAuthAccountError::PasswordAccountRequiresManualLogin);
            }
            existing.google_sub = Some(claims.sub);
            return state
                .repo
                .update_broker(&existing)
                .await
                .map_err(OAuthAccountError::Storage);
        }
        return Err(OAuthAccountError::PasswordAccountRequiresManualLogin);
    }

    // 3. New broker account with 3-evaluation free trial (Spec 00 §1.1 & FOUNDATION.md).
    let fallback_name = claims
        .email
        .split('@')
        .next()
        .unwrap_or("Corredor")
        .replace(['.', '_', '-'], " ");
    let full_name = claims
        .name
        .filter(|n| !n.trim().is_empty())
        .unwrap_or(fallback_name);

    let new_broker = Broker {
        id: Uuid::new_v4(),
        user_id: claims.email,
        full_name,
        agency_name: None,
        whatsapp_phone: String::new(),
        logo_url: None,
        plan_tier: PlanTier::Free,
        credits_remaining: 3,
        password_hash: None,
        google_sub: Some(claims.sub),
        created_at: Utc::now(),
    };

    state
        .repo
        .create_broker(&new_broker)
        .await
        .map_err(OAuthAccountError::Storage)
}

fn sanitize_return_to(raw: Option<&str>) -> String {
    let Some(candidate) = raw.map(str::trim) else {
        return "/dashboard".to_string();
    };
    if candidate.is_empty()
        || candidate.len() > 256
        || !candidate.starts_with('/')
        || candidate.starts_with("//")
        || candidate.starts_with("/\\")
        || candidate.chars().any(|c| c.is_control())
    {
        return "/dashboard".to_string();
    }
    candidate.to_string()
}

fn build_oauth_binding_cookie(value: &str, max_age_secs: i64, secure: bool) -> String {
    let secure_attr = if secure { "; Secure" } else { "" };
    format!(
        "{OAUTH_BINDING_COOKIE_NAME}={value}; HttpOnly; SameSite=Lax; Path=/api/v1/auth/google; Max-Age={max_age_secs}{secure_attr}"
    )
}

fn extract_cookie(headers: &HeaderMap, cookie_name: &str) -> Option<String> {
    for val in headers.get_all(COOKIE) {
        let Ok(raw) = val.to_str() else {
            continue;
        };
        for pair in raw.split(';') {
            let trimmed = pair.trim();
            if let Some((k, v)) = trimmed.split_once('=') {
                if k.trim() == cookie_name && !v.trim().is_empty() {
                    return Some(v.trim().to_string());
                }
            }
        }
    }
    None
}

fn oauth_error_redirect(base_url: &str, error_code: &str, secure_cookie: bool) -> Response {
    let target = format!(
        "{}/login?oauth_error={}",
        base_url.trim_end_matches('/'),
        percent_encode_component(error_code)
    );
    oauth_redirect_with_cleared_cookie(&target, secure_cookie)
}

fn oauth_redirect_with_cleared_cookie(target_url: &str, secure_cookie: bool) -> Response {
    let clear_cookie = build_oauth_binding_cookie("", 0, secure_cookie);
    let mut headers = no_store_headers();
    if let Ok(loc) = HeaderValue::from_str(target_url) {
        headers.insert(LOCATION, loc);
    }
    if let Ok(cookie) = HeaderValue::from_str(&clear_cookie) {
        headers.insert(SET_COOKIE, cookie);
    }
    (StatusCode::FOUND, headers).into_response()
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_return_to_blocks_open_redirects() {
        assert_eq!(sanitize_return_to(None), "/dashboard");
        assert_eq!(
            sanitize_return_to(Some("/dashboard/properties/new")),
            "/dashboard/properties/new"
        );
        assert_eq!(
            sanitize_return_to(Some("https://evil.example.com")),
            "/dashboard"
        );
        assert_eq!(sanitize_return_to(Some("//evil.example.com")), "/dashboard");
        assert_eq!(
            sanitize_return_to(Some("/\\evil.example.com")),
            "/dashboard"
        );
        assert_eq!(
            sanitize_return_to(Some("javascript:alert(1)")),
            "/dashboard"
        );
    }
}
