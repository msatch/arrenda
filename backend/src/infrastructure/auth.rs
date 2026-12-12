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

/// HS256 JWT claims for broker authentication (Spec 00 §1.1).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JwtClaims {
    pub sub: Uuid,
    pub user_id: String,
    pub iat: i64,
    pub exp: i64,
}

/// Signs an HS256 JWT valid for `ttl_seconds` using pure Rust (`hmac` + `sha2` + `base64`).
pub fn sign_jwt(
    broker_id: Uuid,
    user_id: &str,
    secret: &str,
    ttl_seconds: i64,
) -> Result<String, DomainError> {
    let now = Utc::now().timestamp();
    let claims = JwtClaims {
        sub: broker_id,
        user_id: user_id.to_string(),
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

/// Verifies an HS256 JWT signature and expiration timestamp.
pub fn verify_jwt(token: &str, secret: &str) -> Result<JwtClaims, DomainError> {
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

    if claims.exp < Utc::now().timestamp() {
        return Err(DomainError::Unauthorized("Token JWT expirado".to_string()));
    }

    Ok(claims)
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

/// Generates a URL-safe random token (e.g. `resume_token`, `delegate_token`, `share_token`).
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
        assert!(verify_jwt(&token, "wrong-secret").is_err());
    }

    #[test]
    fn salted_secret_hash_and_verify() {
        let hash = hash_secret("4829");
        assert!(verify_secret("4829", &hash));
        assert!(!verify_secret("0000", &hash));
    }
}
