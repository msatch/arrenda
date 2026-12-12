use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::Utc;
use reqwest::Client;
use rsa::pkcs1v15::{Signature, VerifyingKey};
use rsa::signature::Verifier;
use rsa::traits::PublicKeyParts;
use rsa::{BigUint, RsaPublicKey};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use tokio::sync::RwLock;

use crate::domain::error::DomainError;
use crate::infrastructure::auth::constant_time_str_eq;

const GOOGLE_AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_ENDPOINT: &str = "https://www.googleapis.com/oauth2/v3/certs";

const OIDC_CLOCK_SKEW_SECS: i64 = 60;
const DEFAULT_JWKS_CACHE_SECS: i64 = 3600;
const MIN_JWKS_CACHE_SECS: i64 = 60;
const MAX_JWKS_CACHE_SECS: i64 = 86_400;

/// Verified identity claims extracted from a Google OpenID Connect `id_token` JWT.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GoogleIdClaims {
    pub sub: String,
    pub email: String,
    pub email_verified: bool,
    pub name: Option<String>,
    pub picture: Option<String>,
    pub hd: Option<String>,
}

impl GoogleIdClaims {
    /// Returns true when Google is the authoritative identity host for `email`
    /// (`@gmail.com` / `@googlemail.com`, or a verified Google Workspace `hd` domain),
    /// per Google's official `verify-google-id-token` security guidance.
    pub fn is_authoritative_email(&self) -> bool {
        if !self.email_verified {
            return false;
        }
        let lower = self.email.trim().to_ascii_lowercase();
        let is_gmail = lower.ends_with("@gmail.com") || lower.ends_with("@googlemail.com");
        let has_workspace_domain = self
            .hd
            .as_deref()
            .map(|d| !d.trim().is_empty())
            .unwrap_or(false);
        is_gmail || has_workspace_domain
    }
}

#[derive(Debug, Clone)]
pub struct GoogleAuthUrlParams {
    pub client_id: String,
    pub redirect_uri: String,
    pub state: String,
    pub nonce: String,
    pub code_challenge: String,
}

#[derive(Debug, Clone)]
pub struct GoogleCodeExchangeRequest {
    pub code: String,
    pub code_verifier: String,
    pub expected_nonce: String,
    pub client_id: String,
    pub client_secret: String,
    pub redirect_uri: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GoogleJwk {
    pub kid: String,
    pub kty: String,
    #[serde(default)]
    pub alg: Option<String>,
    #[serde(rename = "use", default)]
    pub key_use: Option<String>,
    pub n: String,
    pub e: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GoogleJwks {
    pub keys: Vec<GoogleJwk>,
}

#[derive(Debug, Deserialize)]
struct GoogleJwtHeader {
    alg: String,
    kid: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum AudienceClaim {
    Single(String),
    Multiple(Vec<String>),
}

#[derive(Debug, Deserialize)]
struct RawGoogleIdPayload {
    iss: String,
    aud: AudienceClaim,
    #[serde(default)]
    azp: Option<String>,
    sub: String,
    #[serde(default)]
    email: Option<String>,
    #[serde(default)]
    email_verified: Option<bool>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    picture: Option<String>,
    #[serde(default)]
    hd: Option<String>,
    #[serde(default)]
    nonce: Option<String>,
    exp: i64,
    iat: i64,
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResponse {
    id_token: Option<String>,
}

/// Port for Google OAuth 2.0 Authorization Code + PKCE + OpenID Connect ID Token verification.
#[async_trait]
pub trait GoogleOAuthProvider: Send + Sync {
    fn build_authorization_url(&self, params: &GoogleAuthUrlParams) -> String {
        build_google_authorization_url(params)
    }

    async fn exchange_code_and_verify(
        &self,
        req: &GoogleCodeExchangeRequest,
    ) -> Result<GoogleIdClaims, DomainError>;
}

/// Constructs a standards-compliant Google OpenID Connect Authorization Code + PKCE (`S256`) URL.
pub fn build_google_authorization_url(params: &GoogleAuthUrlParams) -> String {
    let query = [
        ("response_type", "code"),
        ("client_id", params.client_id.as_str()),
        ("redirect_uri", params.redirect_uri.as_str()),
        ("scope", "openid email profile"),
        ("state", params.state.as_str()),
        ("nonce", params.nonce.as_str()),
        ("code_challenge", params.code_challenge.as_str()),
        ("code_challenge_method", "S256"),
        ("prompt", "select_account"),
    ]
    .into_iter()
    .map(|(k, v)| format!("{k}={}", percent_encode_component(v)))
    .collect::<Vec<_>>()
    .join("&");

    format!("{GOOGLE_AUTH_ENDPOINT}?{query}")
}

/// Cryptographically verifies a Google `id_token` RS256 JWT against a Google JWK Set (`jwks`),
/// enforcing `alg == "RS256"`, `kid`, RSA-2048+ signature, `iss`, `aud`/`azp`, `exp`/`iat`,
/// `nonce`, and `email_verified == true`.
pub fn verify_google_id_token_with_jwks(
    id_token: &str,
    jwks: &GoogleJwks,
    expected_client_id: &str,
    expected_nonce: &str,
    now_ts: i64,
) -> Result<GoogleIdClaims, DomainError> {
    let header = parse_google_jwt_header(id_token)?;
    let kid = header
        .kid
        .as_deref()
        .filter(|k| !k.is_empty())
        .ok_or_else(|| {
            DomainError::Unauthorized(
                "ID token de Google no incluye identificador de llave (kid)".to_string(),
            )
        })?;

    let jwk = jwks.keys.iter().find(|k| k.kid == kid).ok_or_else(|| {
        DomainError::Unauthorized("Llave pública JWK de Google no encontrada para kid".to_string())
    })?;

    verify_google_id_token_with_jwk(id_token, jwk, expected_client_id, expected_nonce, now_ts)
}

fn parse_google_jwt_header(id_token: &str) -> Result<GoogleJwtHeader, DomainError> {
    let header_b64 = id_token
        .split('.')
        .next()
        .ok_or_else(|| DomainError::Unauthorized("ID token de Google malformado".to_string()))?;
    let header_bytes = URL_SAFE_NO_PAD
        .decode(header_b64)
        .map_err(|_| DomainError::Unauthorized("Encabezado de ID token inválido".to_string()))?;
    let header: GoogleJwtHeader = serde_json::from_slice(&header_bytes).map_err(|_| {
        DomainError::Unauthorized("Encabezado JSON de ID token inválido".to_string())
    })?;

    if header.alg != "RS256" {
        return Err(DomainError::Unauthorized(
            "Algoritmo de ID token no permitido (se requiere RS256)".to_string(),
        ));
    }
    Ok(header)
}

fn verify_google_id_token_with_jwk(
    id_token: &str,
    jwk: &GoogleJwk,
    expected_client_id: &str,
    expected_nonce: &str,
    now_ts: i64,
) -> Result<GoogleIdClaims, DomainError> {
    let mut parts = id_token.split('.');
    let header_b64 = parts
        .next()
        .ok_or_else(|| DomainError::Unauthorized("ID token de Google malformado".to_string()))?;
    let payload_b64 = parts
        .next()
        .ok_or_else(|| DomainError::Unauthorized("ID token de Google malformado".to_string()))?;
    let sig_b64 = parts
        .next()
        .ok_or_else(|| DomainError::Unauthorized("ID token de Google malformado".to_string()))?;
    if parts.next().is_some() {
        return Err(DomainError::Unauthorized(
            "ID token de Google con segmentos adicionales".to_string(),
        ));
    }

    if jwk.kty != "RSA" {
        return Err(DomainError::Unauthorized(
            "Tipo de llave JWK de Google no soportado".to_string(),
        ));
    }
    if let Some(ref alg) = jwk.alg {
        if alg != "RS256" {
            return Err(DomainError::Unauthorized(
                "Algoritmo JWK incompatible con RS256".to_string(),
            ));
        }
    }
    if let Some(ref key_use) = jwk.key_use {
        if key_use != "sig" {
            return Err(DomainError::Unauthorized(
                "Llave JWK de Google no está habilitada para firma".to_string(),
            ));
        }
    }

    let n_bytes = URL_SAFE_NO_PAD
        .decode(&jwk.n)
        .map_err(|_| DomainError::Unauthorized("Módulo RSA JWK inválido".to_string()))?;
    let e_bytes = URL_SAFE_NO_PAD
        .decode(&jwk.e)
        .map_err(|_| DomainError::Unauthorized("Exponente RSA JWK inválido".to_string()))?;

    let rsa_pub = RsaPublicKey::new(
        BigUint::from_bytes_be(&n_bytes),
        BigUint::from_bytes_be(&e_bytes),
    )
    .map_err(|_| DomainError::Unauthorized("Llave pública RSA JWK inválida".to_string()))?;

    if rsa_pub.size() < 256 {
        return Err(DomainError::Unauthorized(
            "Tamaño de llave RSA JWK insuficiente".to_string(),
        ));
    }

    let sig_bytes = URL_SAFE_NO_PAD
        .decode(sig_b64)
        .map_err(|_| DomainError::Unauthorized("Firma de ID token malformada".to_string()))?;
    let signature = Signature::try_from(sig_bytes.as_slice())
        .map_err(|_| DomainError::Unauthorized("Longitud de firma RSA inválida".to_string()))?;

    let signing_input = format!("{header_b64}.{payload_b64}");
    let verifying_key = VerifyingKey::<Sha256>::new(rsa_pub);
    verifying_key
        .verify(signing_input.as_bytes(), &signature)
        .map_err(|_| {
            DomainError::Unauthorized("Firma criptográfica de Google inválida".to_string())
        })?;

    let payload_bytes = URL_SAFE_NO_PAD
        .decode(payload_b64)
        .map_err(|_| DomainError::Unauthorized("Payload de ID token inválido".to_string()))?;
    let raw: RawGoogleIdPayload = serde_json::from_slice(&payload_bytes)
        .map_err(|_| DomainError::Unauthorized("Claims de ID token inválidos".to_string()))?;

    if raw.iss != "https://accounts.google.com" && raw.iss != "accounts.google.com" {
        return Err(DomainError::Unauthorized(
            "Emisor (iss) de ID token de Google no válido".to_string(),
        ));
    }

    let aud_valid = match &raw.aud {
        AudienceClaim::Single(aud) => aud == expected_client_id,
        AudienceClaim::Multiple(list) => {
            let contains = list.iter().any(|a| a == expected_client_id);
            let azp_ok = if list.len() > 1 {
                raw.azp.as_deref() == Some(expected_client_id)
            } else {
                true
            };
            contains && azp_ok
        }
    };
    if !aud_valid {
        return Err(DomainError::Unauthorized(
            "Audiencia (aud) de ID token no coincide con este cliente OAuth".to_string(),
        ));
    }

    if raw.exp + OIDC_CLOCK_SKEW_SECS <= now_ts {
        return Err(DomainError::Unauthorized(
            "ID token de Google expirado".to_string(),
        ));
    }
    if raw.iat > now_ts + OIDC_CLOCK_SKEW_SECS {
        return Err(DomainError::Unauthorized(
            "Marca temporal (iat) de ID token inválida".to_string(),
        ));
    }

    let token_nonce = raw.nonce.as_deref().ok_or_else(|| {
        DomainError::Unauthorized("ID token de Google no contiene nonce".to_string())
    })?;
    if !constant_time_str_eq(token_nonce, expected_nonce) {
        return Err(DomainError::Unauthorized(
            "Nonce de OpenID Connect no coincide".to_string(),
        ));
    }

    if raw.sub.trim().is_empty() {
        return Err(DomainError::Unauthorized(
            "Identificador de usuario (sub) vacío en ID token".to_string(),
        ));
    }

    let email = raw
        .email
        .map(|e| e.trim().to_lowercase())
        .filter(|e| !e.is_empty() && e.contains('@'))
        .ok_or_else(|| {
            DomainError::Unauthorized("Google no entregó un correo electrónico válido".to_string())
        })?;

    let email_verified = raw.email_verified.unwrap_or(false);
    if !email_verified {
        return Err(DomainError::Unauthorized(
            "Tu correo de Google debe estar verificado para iniciar sesión".to_string(),
        ));
    }

    Ok(GoogleIdClaims {
        sub: raw.sub,
        email,
        email_verified,
        name: raw
            .name
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        picture: raw
            .picture
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        hd: raw
            .hd
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty()),
    })
}

struct CachedJwks {
    jwks: GoogleJwks,
    expires_at_ts: i64,
}

/// Production HTTP adapter for Google OAuth 2.0 token exchange and cached JWKS verification.
#[derive(Clone)]
pub struct HttpGoogleOAuthClient {
    http: Client,
    jwks_cache: Arc<RwLock<Option<CachedJwks>>>,
}

impl Default for HttpGoogleOAuthClient {
    fn default() -> Self {
        Self::new()
    }
}

impl HttpGoogleOAuthClient {
    pub fn new() -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            http,
            jwks_cache: Arc::new(RwLock::new(None)),
        }
    }

    async fn get_jwks(&self, force_refresh: bool) -> Result<GoogleJwks, DomainError> {
        let now = Utc::now().timestamp();
        if !force_refresh {
            let guard = self.jwks_cache.read().await;
            if let Some(ref cached) = *guard {
                if cached.expires_at_ts > now {
                    return Ok(cached.jwks.clone());
                }
            }
        }

        let resp = self
            .http
            .get(GOOGLE_JWKS_ENDPOINT)
            .send()
            .await
            .map_err(|err| {
                DomainError::ExternalService(format!(
                    "No fue posible obtener llaves públicas JWKS de Google: {err}"
                ))
            })?;

        if !resp.status().is_success() {
            return Err(DomainError::ExternalService(format!(
                "Google JWKS respondió con estado HTTP {}",
                resp.status()
            )));
        }

        let max_age = resp
            .headers()
            .get(reqwest::header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok())
            .and_then(parse_cache_control_max_age)
            .unwrap_or(DEFAULT_JWKS_CACHE_SECS)
            .clamp(MIN_JWKS_CACHE_SECS, MAX_JWKS_CACHE_SECS);

        let jwks: GoogleJwks = resp.json().await.map_err(|err| {
            DomainError::ExternalService(format!("Respuesta JWKS de Google inválida: {err}"))
        })?;

        let mut guard = self.jwks_cache.write().await;
        *guard = Some(CachedJwks {
            jwks: jwks.clone(),
            expires_at_ts: Utc::now().timestamp() + max_age,
        });

        Ok(jwks)
    }
}

#[async_trait]
impl GoogleOAuthProvider for HttpGoogleOAuthClient {
    async fn exchange_code_and_verify(
        &self,
        req: &GoogleCodeExchangeRequest,
    ) -> Result<GoogleIdClaims, DomainError> {
        let form_body = [
            ("code", req.code.as_str()),
            ("client_id", req.client_id.as_str()),
            ("client_secret", req.client_secret.as_str()),
            ("redirect_uri", req.redirect_uri.as_str()),
            ("grant_type", "authorization_code"),
            ("code_verifier", req.code_verifier.as_str()),
        ]
        .into_iter()
        .map(|(k, v)| format!("{k}={}", percent_encode_component(v)))
        .collect::<Vec<_>>()
        .join("&");

        let resp = self
            .http
            .post(GOOGLE_TOKEN_ENDPOINT)
            .header(
                reqwest::header::CONTENT_TYPE,
                "application/x-www-form-urlencoded",
            )
            .body(form_body)
            .send()
            .await
            .map_err(|err| {
                DomainError::ExternalService(format!(
                    "Error conectando con el servidor OAuth de Google: {err}"
                ))
            })?;

        if !resp.status().is_success() {
            return Err(DomainError::Unauthorized(
                "El código de autorización de Google es inválido o expiró".to_string(),
            ));
        }

        let token_payload: GoogleTokenResponse = resp.json().await.map_err(|err| {
            DomainError::ExternalService(format!(
                "Respuesta inválida del endpoint de tokens de Google: {err}"
            ))
        })?;

        let id_token = token_payload.id_token.ok_or_else(|| {
            DomainError::Unauthorized("Google no devolvió un ID token OpenID Connect".to_string())
        })?;

        let header = parse_google_jwt_header(&id_token)?;
        let kid = header.kid.as_deref().unwrap_or_default();

        let mut jwks = self.get_jwks(false).await?;
        if !jwks.keys.iter().any(|k| k.kid == kid) {
            // Single refresh in case Google rotated its signing keys while cache was warm
            jwks = self.get_jwks(true).await?;
        }

        verify_google_id_token_with_jwks(
            &id_token,
            &jwks,
            &req.client_id,
            &req.expected_nonce,
            Utc::now().timestamp(),
        )
    }
}

fn parse_cache_control_max_age(header_val: &str) -> Option<i64> {
    for directive in header_val.split(',') {
        let trimmed = directive.trim();
        if let Some(rest) = trimmed.strip_prefix("max-age=") {
            if let Ok(secs) = rest.trim_matches('"').parse::<i64>() {
                return Some(secs);
            }
        }
    }
    None
}

/// RFC 3986 unreserved-character percent-encoding for OAuth query/form parameters.
pub fn percent_encode_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    for &byte in input.as_bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use rsa::pkcs1v15::SigningKey;
    use rsa::signature::{SignatureEncoding, Signer};
    use rsa::RsaPrivateKey;
    use serde_json::json;

    fn generate_test_jwk_and_key(kid: &str) -> (RsaPrivateKey, GoogleJwks) {
        let mut rng = rand::thread_rng();
        let priv_key = RsaPrivateKey::new(&mut rng, 2048).unwrap();
        let pub_key = RsaPublicKey::from(&priv_key);
        let jwk = GoogleJwk {
            kid: kid.to_string(),
            kty: "RSA".to_string(),
            alg: Some("RS256".to_string()),
            key_use: Some("sig".to_string()),
            n: URL_SAFE_NO_PAD.encode(pub_key.n().to_bytes_be()),
            e: URL_SAFE_NO_PAD.encode(pub_key.e().to_bytes_be()),
        };
        (priv_key, GoogleJwks { keys: vec![jwk] })
    }

    fn sign_rs256_jwt(
        priv_key: &RsaPrivateKey,
        header: &serde_json::Value,
        claims: &serde_json::Value,
    ) -> String {
        let h = URL_SAFE_NO_PAD.encode(serde_json::to_vec(header).unwrap());
        let p = URL_SAFE_NO_PAD.encode(serde_json::to_vec(claims).unwrap());
        let signing_input = format!("{h}.{p}");
        let signing_key = SigningKey::<Sha256>::new(priv_key.clone());
        let sig = signing_key.sign(signing_input.as_bytes());
        format!("{signing_input}.{}", URL_SAFE_NO_PAD.encode(sig.to_bytes()))
    }

    #[test]
    fn verifies_valid_google_rs256_id_token_and_authoritative_emails() {
        let (priv_key, jwks) = generate_test_jwk_and_key("google-key-2026-12");
        let now = 1_765_500_000;
        let client_id = "692365065424-abc.apps.googleusercontent.com";
        let nonce = "nonce-random-32-bytes";

        let id_token = sign_rs256_jwt(
            &priv_key,
            &json!({ "alg": "RS256", "kid": "google-key-2026-12", "typ": "JWT" }),
            &json!({
                "iss": "https://accounts.google.com",
                "aud": client_id,
                "sub": "109876543210123456789",
                "email": "Camila.Corredora@gmail.com",
                "email_verified": true,
                "name": "Camila Soto",
                "nonce": nonce,
                "iat": now - 10,
                "exp": now + 3600
            }),
        );

        let verified =
            verify_google_id_token_with_jwks(&id_token, &jwks, client_id, nonce, now).unwrap();
        assert_eq!(verified.sub, "109876543210123456789");
        assert_eq!(verified.email, "camila.corredora@gmail.com");
        assert_eq!(verified.name.as_deref(), Some("Camila Soto"));
        assert!(verified.is_authoritative_email());

        // Custom domain without Google Workspace `hd` is NOT authoritative for auto-linking password accounts
        let non_workspace = GoogleIdClaims {
            sub: "111".to_string(),
            email: "corredor@empresa-externa.cl".to_string(),
            email_verified: true,
            name: None,
            picture: None,
            hd: None,
        };
        assert!(!non_workspace.is_authoritative_email());

        // Google Workspace account (`hd` present + `email_verified`) IS authoritative
        let workspace = GoogleIdClaims {
            hd: Some("corredoraprovidencia.cl".to_string()),
            ..non_workspace
        };
        assert!(workspace.is_authoritative_email());
    }

    #[test]
    fn rejects_wrong_audience_nonce_issuer_unverified_email_and_expired_tokens() {
        let (priv_key, jwks) = generate_test_jwk_and_key("kid-1");
        let (other_key, _) = generate_test_jwk_and_key("kid-1");
        let now = 1_765_500_000;
        let client_id = "client-123.apps.googleusercontent.com";
        let nonce = "expected-nonce";

        let base_claims = json!({
            "iss": "https://accounts.google.com",
            "aud": client_id,
            "sub": "google-sub-1",
            "email": "user@gmail.com",
            "email_verified": true,
            "nonce": nonce,
            "iat": now,
            "exp": now + 3600
        });
        let header = json!({ "alg": "RS256", "kid": "kid-1", "typ": "JWT" });

        let valid_token = sign_rs256_jwt(&priv_key, &header, &base_claims);

        // Wrong audience
        assert!(
            verify_google_id_token_with_jwks(&valid_token, &jwks, "other-client", nonce, now)
                .is_err()
        );
        // Wrong nonce
        assert!(verify_google_id_token_with_jwks(
            &valid_token,
            &jwks,
            client_id,
            "wrong-nonce",
            now
        )
        .is_err());
        // Expired
        assert!(verify_google_id_token_with_jwks(
            &valid_token,
            &jwks,
            client_id,
            nonce,
            now + 7200
        )
        .is_err());
        // Signed by wrong RSA key
        let forged_sig = sign_rs256_jwt(&other_key, &header, &base_claims);
        assert!(
            verify_google_id_token_with_jwks(&forged_sig, &jwks, client_id, nonce, now).is_err()
        );

        // Unverified email
        let mut unverified = base_claims.clone();
        unverified["email_verified"] = json!(false);
        let unverified_token = sign_rs256_jwt(&priv_key, &header, &unverified);
        assert!(
            verify_google_id_token_with_jwks(&unverified_token, &jwks, client_id, nonce, now)
                .is_err()
        );

        // Invalid issuer
        let mut bad_iss = base_claims;
        bad_iss["iss"] = json!("https://evil.example.com");
        let bad_iss_token = sign_rs256_jwt(&priv_key, &header, &bad_iss);
        assert!(
            verify_google_id_token_with_jwks(&bad_iss_token, &jwks, client_id, nonce, now).is_err()
        );
    }

    #[test]
    fn builds_authorization_url_with_pkce_s256_state_and_nonce() {
        let url = build_google_authorization_url(&GoogleAuthUrlParams {
            client_id: "123-abc.apps.googleusercontent.com".to_string(),
            redirect_uri: "https://d3mqmcxdijt5qh.cloudfront.net/api/v1/auth/google/callback"
                .to_string(),
            state: "state_xyz".to_string(),
            nonce: "nonce_123".to_string(),
            code_challenge: "challenge_s256".to_string(),
        });
        assert!(url.starts_with("https://accounts.google.com/o/oauth2/v2/auth?"));
        assert!(url.contains("response_type=code"));
        assert!(url.contains("code_challenge=challenge_s256"));
        assert!(url.contains("code_challenge_method=S256"));
        assert!(url.contains("state=state_xyz"));
        assert!(url.contains("nonce=nonce_123"));
        assert!(url.contains("scope=openid%20email%20profile"));
    }
}
