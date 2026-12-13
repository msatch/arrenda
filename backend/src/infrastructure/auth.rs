use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::Utc;
use hmac::{Hmac, Mac};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::domain::error::DomainError;

type HmacSha256 = Hmac<Sha256>;

/// Canonical JWT issuer identifier for Arrendatario Express API tokens (RFC 8725).
pub const JWT_ISSUER: &str = "arrenda-api";
/// Audience claim for authenticated broker session JWTs.
pub const JWT_AUD_BROKER: &str = "arrenda-broker";
/// Audience claim for PIN-unlocked landlord Ficha view tokens (strictly isolated from broker auth).
pub const JWT_AUD_FICHA_VIEW: &str = "arrenda-ficha-view";

const JWT_CLOCK_SKEW_SECS: i64 = 60;

#[derive(Debug, Deserialize)]
struct JoseHeader {
    alg: String,
    #[serde(default)]
    typ: Option<String>,
}

/// HS256 JWT claims following RFC 8725 best practices (Spec 00 §1.1).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JwtClaims {
    pub iss: String,
    pub aud: String,
    pub sub: Uuid,
    pub user_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub uid: Option<Uuid>,
    pub jti: String,
    pub iat: i64,
    pub exp: i64,
}

/// Signs a broker-scoped HS256 JWT valid for `ttl_seconds` (legacy helper without `uid`).
pub fn sign_jwt(
    broker_id: Uuid,
    user_id: &str,
    secret: &str,
    ttl_seconds: i64,
) -> Result<String, DomainError> {
    sign_jwt_with_uid(
        broker_id,
        None,
        user_id,
        JWT_AUD_BROKER,
        secret,
        ttl_seconds,
    )
}

/// Signs a user-authenticated HS256 JWT carrying both `uid` (`users.id`) and default `sub` (`broker_id`).
pub fn sign_user_jwt(
    default_broker_id: Uuid,
    auth_user_id: Uuid,
    email: &str,
    secret: &str,
    ttl_seconds: i64,
) -> Result<String, DomainError> {
    sign_jwt_with_uid(
        default_broker_id,
        Some(auth_user_id),
        email,
        JWT_AUD_BROKER,
        secret,
        ttl_seconds,
    )
}

/// Signs an HS256 JWT scoped to an explicit `audience` (`aud`) claim.
pub fn sign_jwt_for_audience(
    subject_id: Uuid,
    user_id: &str,
    audience: &str,
    secret: &str,
    ttl_seconds: i64,
) -> Result<String, DomainError> {
    sign_jwt_with_uid(subject_id, None, user_id, audience, secret, ttl_seconds)
}

fn sign_jwt_with_uid(
    subject_id: Uuid,
    uid: Option<Uuid>,
    user_id: &str,
    audience: &str,
    secret: &str,
    ttl_seconds: i64,
) -> Result<String, DomainError> {
    if ttl_seconds <= 0 {
        return Err(DomainError::Configuration(
            "El TTL del token JWT debe ser positivo".to_string(),
        ));
    }
    if secret.len() < 16 {
        return Err(DomainError::Configuration(
            "El secreto JWT debe tener al menos 16 bytes de entropía".to_string(),
        ));
    }

    let now = Utc::now().timestamp();
    let claims = JwtClaims {
        iss: JWT_ISSUER.to_string(),
        aud: audience.to_string(),
        sub: subject_id,
        user_id: user_id.to_string(),
        uid,
        jti: Uuid::new_v4().to_string(),
        iat: now,
        exp: now + ttl_seconds,
    };

    let header_b64 = URL_SAFE_NO_PAD.encode(r#"{"alg":"HS256","typ":"JWT"}"#);
    let claims_json = serde_json::to_string(&claims).map_err(|err| {
        DomainError::Configuration(format!("Error serializando claims JWT: {err}"))
    })?;
    let claims_b64 = URL_SAFE_NO_PAD.encode(claims_json.as_bytes());
    let signing_input = format!("{header_b64}.{claims_b64}");

    let mut mac = HmacSha256::new_from_slice(secret.as_bytes())
        .map_err(|err| DomainError::Configuration(format!("Secreto JWT inválido: {err}")))?;
    mac.update(signing_input.as_bytes());
    let sig_b64 = URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes());

    Ok(format!("{signing_input}.{sig_b64}"))
}

/// Verifies a broker-scoped HS256 JWT (`aud == "arrenda-broker"`).
pub fn verify_jwt(token: &str, secret: &str) -> Result<JwtClaims, DomainError> {
    verify_jwt_for_audience(token, secret, JWT_AUD_BROKER)
}

/// Verifies an HS256 JWT signature, JOSE header (`alg == "HS256"`), issuer, audience, and timestamps.
pub fn verify_jwt_for_audience(
    token: &str,
    secret: &str,
    expected_audience: &str,
) -> Result<JwtClaims, DomainError> {
    let mut parts = token.split('.');
    let header_b64 = parts
        .next()
        .ok_or_else(|| DomainError::Unauthorized("Token JWT malformado".to_string()))?;
    let claims_b64 = parts
        .next()
        .ok_or_else(|| DomainError::Unauthorized("Token JWT malformado".to_string()))?;
    let sig_b64 = parts
        .next()
        .ok_or_else(|| DomainError::Unauthorized("Token JWT malformado".to_string()))?;
    if parts.next().is_some() {
        return Err(DomainError::Unauthorized(
            "Token JWT con segmentos adicionales".to_string(),
        ));
    }

    // RFC 8725 §3.1: Explicitly verify JOSE header algorithm before accepting token.
    let header_bytes = URL_SAFE_NO_PAD
        .decode(header_b64)
        .map_err(|_| DomainError::Unauthorized("Encabezado JWT inválido".to_string()))?;
    let header: JoseHeader = serde_json::from_slice(&header_bytes)
        .map_err(|_| DomainError::Unauthorized("Encabezado JWT malformado".to_string()))?;
    if header.alg != "HS256" {
        return Err(DomainError::Unauthorized(
            "Algoritmo JWT no permitido".to_string(),
        ));
    }
    if let Some(ref typ) = header.typ {
        if !typ.eq_ignore_ascii_case("JWT") {
            return Err(DomainError::Unauthorized(
                "Tipo de encabezado JWT no válido".to_string(),
            ));
        }
    }

    let signing_input = format!("{header_b64}.{claims_b64}");
    let provided_sig = URL_SAFE_NO_PAD
        .decode(sig_b64)
        .map_err(|_| DomainError::Unauthorized("Firma JWT inválida".to_string()))?;

    let mut mac = HmacSha256::new_from_slice(secret.as_bytes())
        .map_err(|err| DomainError::Configuration(format!("Secreto JWT inválido: {err}")))?;
    mac.update(signing_input.as_bytes());
    mac.verify_slice(&provided_sig)
        .map_err(|_| DomainError::Unauthorized("Firma JWT no válida".to_string()))?;

    let claims_bytes = URL_SAFE_NO_PAD
        .decode(claims_b64)
        .map_err(|_| DomainError::Unauthorized("Payload JWT inválido".to_string()))?;
    let claims: JwtClaims = serde_json::from_slice(&claims_bytes)
        .map_err(|_| DomainError::Unauthorized("Claims JWT inválidos".to_string()))?;

    if claims.iss != JWT_ISSUER {
        return Err(DomainError::Unauthorized(
            "Emisor (iss) de token JWT no válido".to_string(),
        ));
    }
    if claims.aud != expected_audience {
        return Err(DomainError::Unauthorized(
            "Audiencia (aud) de token JWT no válida".to_string(),
        ));
    }

    let now = Utc::now().timestamp();
    if claims.exp < now {
        return Err(DomainError::Unauthorized("Token JWT expirado".to_string()));
    }
    if claims.iat > now + JWT_CLOCK_SKEW_SECS {
        return Err(DomainError::Unauthorized(
            "Marca temporal (iat) de token JWT inválida".to_string(),
        ));
    }

    Ok(claims)
}

/// Computes an RFC 7636 PKCE `S256` code challenge (`BASE64URL-ENCODE(SHA256(ASCII(code_verifier)))`).
pub fn pkce_s256_challenge(code_verifier: &str) -> String {
    sha256_b64url(code_verifier)
}

/// Computes `BASE64URL_NO_PAD(SHA256(input))` for binding cookies and PKCE challenges.
pub fn sha256_b64url(input: &str) -> String {
    let digest = Sha256::digest(input.as_bytes());
    URL_SAFE_NO_PAD.encode(digest)
}

/// Constant-time string comparison for OAuth nonces, CSRF bindings, and secrets.
pub fn constant_time_str_eq(a: &str, b: &str) -> bool {
    constant_time_eq(a.as_bytes(), b.as_bytes())
}

/// Hashes a password or PIN with a random 16-byte salt using iterated SHA-256.
pub fn hash_secret(plain: &str) -> String {
    let mut salt = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt);
    let salt_b64 = URL_SAFE_NO_PAD.encode(salt);
    let digest = stretch_sha256(&salt, plain.as_bytes());
    let digest_b64 = URL_SAFE_NO_PAD.encode(digest);
    format!("v1${salt_b64}${digest_b64}")
}

/// Verifies a plaintext password or PIN against a stored salted hash.
pub fn verify_secret(plain: &str, stored: &str) -> bool {
    let mut parts = stored.split('$');
    let Some(version) = parts.next() else {
        return false;
    };
    let Some(salt_b64) = parts.next() else {
        return false;
    };
    let Some(expected_b64) = parts.next() else {
        return false;
    };
    if version != "v1" || parts.next().is_some() {
        return false;
    }

    let Ok(salt) = URL_SAFE_NO_PAD.decode(salt_b64) else {
        return false;
    };
    let Ok(expected) = URL_SAFE_NO_PAD.decode(expected_b64) else {
        return false;
    };

    let computed = stretch_sha256(&salt, plain.as_bytes());
    constant_time_eq(&computed, &expected)
}

/// Generates a URL-safe random token (e.g. `resume_token`, `delegate_token`, `share_token`, `state`).
pub fn generate_token(byte_len: usize) -> String {
    let mut buf = vec![0u8; byte_len];
    rand::thread_rng().fill_bytes(&mut buf);
    URL_SAFE_NO_PAD.encode(buf)
}

fn stretch_sha256(salt: &[u8], secret: &[u8]) -> [u8; 32] {
    let mut current = [0u8; 32];
    let mut hasher = Sha256::new();
    hasher.update(salt);
    hasher.update(secret);
    current.copy_from_slice(&hasher.finalize());

    for _ in 0..10_000 {
        let mut round = Sha256::new();
        round.update(salt);
        round.update(current);
        current.copy_from_slice(&round.finalize());
    }
    current
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jwt_sign_and_verify_roundtrip() {
        let broker_id = Uuid::new_v4();
        let secret = "test-super-secret-key";
        let token = sign_jwt(broker_id, "corredor@arrenda.cl", secret, 3600).unwrap();
        let claims = verify_jwt(&token, secret).unwrap();

        assert_eq!(claims.sub, broker_id);
        assert_eq!(claims.user_id, "corredor@arrenda.cl");
        assert_eq!(claims.iss, JWT_ISSUER);
        assert_eq!(claims.aud, JWT_AUD_BROKER);
        assert!(!claims.jti.is_empty());
        assert!(verify_jwt(&token, "wrong-secret-key-123").is_err());
    }

    #[test]
    fn jwt_enforces_strict_audience_isolation_between_broker_and_ficha() {
        let share_id = Uuid::new_v4();
        let secret = "test-super-secret-key";
        let ficha_token = sign_jwt_for_audience(
            share_id,
            "ficha:share-abc",
            JWT_AUD_FICHA_VIEW,
            secret,
            1800,
        )
        .unwrap();

        // Must NOT validate as a broker token (RFC 8725 cross-JWT confusion defense)
        assert!(verify_jwt(&ficha_token, secret).is_err());
        // Must validate strictly for ficha view audience
        let verified = verify_jwt_for_audience(&ficha_token, secret, JWT_AUD_FICHA_VIEW).unwrap();
        assert_eq!(verified.sub, share_id);
    }

    #[test]
    fn jwt_rejects_alg_none_and_non_hs256_headers() {
        let secret = "test-super-secret-key";
        let header_b64 = URL_SAFE_NO_PAD.encode(r#"{"alg":"none","typ":"JWT"}"#);
        let claims_b64 = URL_SAFE_NO_PAD.encode(
            serde_json::to_string(&JwtClaims {
                iss: JWT_ISSUER.to_string(),
                aud: JWT_AUD_BROKER.to_string(),
                sub: Uuid::new_v4(),
                user_id: "attacker@arrenda.cl".to_string(),
                uid: None,
                jti: "jti-1".to_string(),
                iat: Utc::now().timestamp(),
                exp: Utc::now().timestamp() + 3600,
            })
            .unwrap(),
        );
        let signing_input = format!("{header_b64}.{claims_b64}");
        let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).unwrap();
        mac.update(signing_input.as_bytes());
        let sig_b64 = URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes());
        let forged = format!("{signing_input}.{sig_b64}");

        assert!(verify_jwt(&forged, secret).is_err());
    }

    #[test]
    fn pkce_s256_matches_rfc7636_test_vector() {
        // RFC 7636 Appendix B test vector
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        let expected_challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
        assert_eq!(pkce_s256_challenge(verifier), expected_challenge);
    }

    #[test]
    fn salted_secret_hash_and_verify() {
        let hash = hash_secret("4829");
        assert!(verify_secret("4829", &hash));
        assert!(!verify_secret("0000", &hash));
    }
}
