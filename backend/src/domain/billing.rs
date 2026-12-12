use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use crate::domain::entities::PlanTier;
use crate::domain::error::DomainError;

type HmacSha256 = Hmac<Sha256>;

/// Chilean billing plan offer returned by `GET /api/v1/billing/summary`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanOffer {
    pub plan_tier: PlanTier,
    #[serde(rename = "name", alias = "display_name")]
    pub display_name: &'static str,
    #[serde(rename = "price_clp", alias = "amount_clp")]
    pub amount_clp: i64,
    #[serde(rename = "credits", alias = "credits_granted")]
    pub credits_granted: i32,
    #[serde(rename = "billing_period", alias = "billing_cycle")]
    pub billing_cycle: &'static str,
    pub description: &'static str,
}

/// Canonical Chilean pricing catalog (FOUNDATION.md §8).
pub fn pricing_catalog() -> Vec<PlanOffer> {
    vec![
        PlanOffer {
            plan_tier: PlanTier::Free,
            display_name: "Prueba Gratis",
            amount_clp: 0,
            credits_granted: 3,
            billing_cycle: "Sin tarjeta",
            description: "3 evaluaciones completas sin tarjeta para probar en tu próximo arriendo.",
        },
        PlanOffer {
            plan_tier: PlanTier::Independiente,
            display_name: "Plan Independiente",
            amount_clp: 34_900,
            credits_granted: 15,
            billing_cycle: "mensual",
            description:
                "Hasta 15 evaluaciones completas al mes y Ficha del Postulante con tu marca.",
        },
        PlanOffer {
            plan_tier: PlanTier::Pro,
            display_name: "Plan Pro / Corredora",
            amount_clp: 69_900,
            credits_granted: 50,
            billing_cycle: "mensual",
            description:
                "Hasta 50 evaluaciones al mes, comparación lado a lado y Ficha sin marca de agua.",
        },
        PlanOffer {
            plan_tier: PlanTier::Prepago,
            display_name: "Pack Prepago",
            amount_clp: 19_900,
            credits_granted: 5,
            billing_cycle: "pago único (6 meses)",
            description:
                "5 evaluaciones válidas por 6 meses para corredores con menor volumen mensual.",
        },
    ]
}

/// Looks up a purchasable plan offer by `PlanTier`.
pub fn plan_offer(tier: PlanTier) -> Option<PlanOffer> {
    pricing_catalog()
        .into_iter()
        .find(|offer| offer.plan_tier == tier)
}

/// Computes lowercase hex HMAC-SHA256 signature for webhook payload verification.
pub fn compute_webhook_signature(secret: &str, raw_body: &[u8]) -> Result<String, DomainError> {
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes())
        .map_err(|err| DomainError::Configuration(format!("Secreto webhook inválido: {err}")))?;
    mac.update(raw_body);
    let bytes = mac.finalize().into_bytes();
    let mut hex = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    Ok(hex)
}

/// Constant-time verification of `X-Webhook-Signature` (`hex(hmac_sha256(secret, raw_body))`).
pub fn verify_webhook_signature(
    secret: &str,
    raw_body: &[u8],
    provided_sig: &str,
) -> Result<bool, DomainError> {
    let expected = compute_webhook_signature(secret, raw_body)?;
    let provided = provided_sig.trim().to_ascii_lowercase();
    if expected.len() != provided.len() {
        return Ok(false);
    }
    let mut diff = 0u8;
    for (a, b) in expected.bytes().zip(provided.bytes()) {
        diff |= a ^ b;
    }
    Ok(diff == 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_matches_chilean_pricing_tiers() {
        let catalog = pricing_catalog();
        assert_eq!(catalog.len(), 4);
        assert_eq!(
            plan_offer(PlanTier::Independiente).unwrap().amount_clp,
            34_900
        );
        assert_eq!(plan_offer(PlanTier::Pro).unwrap().credits_granted, 50);
        assert_eq!(plan_offer(PlanTier::Prepago).unwrap().credits_granted, 5);

        let serialized =
            serde_json::to_value(plan_offer(PlanTier::Independiente).unwrap()).unwrap();
        assert_eq!(serialized["name"], "Plan Independiente");
        assert_eq!(serialized["price_clp"], 34_900);
        assert_eq!(serialized["credits"], 15);
        assert_eq!(serialized["billing_period"], "mensual");
    }

    #[test]
    fn hmac_webhook_signature_verifies_and_rejects_tampering() {
        let secret = "whsec_test_12345";
        let payload = br#"{"event_id":"evt_1","broker_id":"abc"}"#;
        let sig = compute_webhook_signature(secret, payload).unwrap();

        assert!(verify_webhook_signature(secret, payload, &sig).unwrap());
        assert!(!verify_webhook_signature(secret, b"tampered", &sig).unwrap());
        assert!(!verify_webhook_signature("wrong-secret", payload, &sig).unwrap());
    }
}
