use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::billing::{plan_offer, pricing_catalog, verify_webhook_signature, PlanOffer};
use crate::domain::entities::{PlanTier, WorkspaceRole};
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::state::AppState;

#[derive(Debug, Serialize)]
pub struct BillingSummaryResponse {
    pub plan_tier: PlanTier,
    pub credits_remaining: i32,
    pub plans: Vec<PlanOffer>,
}

#[derive(Debug, Deserialize)]
pub struct CreateCheckoutRequest {
    pub plan_tier: PlanTier,
    pub provider: String,
}

#[derive(Debug, Serialize)]
pub struct CreateCheckoutResponse {
    pub checkout_id: Uuid,
    pub checkout_url: String,
    pub provider: String,
    pub amount_clp: i64,
    pub credits_to_grant: i32,
    pub status: &'static str,
}

#[derive(Debug, Deserialize)]
pub struct BillingWebhookPayload {
    pub event_id: String,
    pub broker_id: Uuid,
    pub plan_tier: PlanTier,
    pub status: String,
}

#[derive(Debug, Serialize)]
pub struct BillingWebhookResponse {
    pub received: bool,
    pub duplicate: bool,
    pub credits_granted: i32,
}

#[derive(Debug, Serialize)]
pub struct RetentionReconcileResponse {
    pub purged_documents_count: u64,
    pub reconciled_at: DateTime<Utc>,
}

pub async fn get_summary(
    auth: AuthBroker,
    State(state): State<AppState>,
) -> Result<Json<BillingSummaryResponse>, ApiError> {
    let broker = state
        .repo
        .find_broker_by_id(auth.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;

    Ok(Json(BillingSummaryResponse {
        plan_tier: broker.plan_tier,
        credits_remaining: broker.credits_remaining,
        plans: pricing_catalog(),
    }))
}

pub async fn create_checkout(
    auth: AuthBroker,
    State(state): State<AppState>,
    Json(req): Json<CreateCheckoutRequest>,
) -> Result<(StatusCode, Json<CreateCheckoutResponse>), ApiError> {
    if auth.role != WorkspaceRole::Owner {
        return Err(ApiError::forbidden(
            "Solo el dueño de la corredora puede gestionar planes y pagos",
        ));
    }
    if req.plan_tier == PlanTier::Free {
        return Err(ApiError::validation(
            "La Prueba Gratis no requiere checkout",
        ));
    }
    let provider = req.provider.trim().to_lowercase();
    if provider != "mercadopago" && provider != "flow" {
        return Err(ApiError::validation(
            "Proveedor de pago inválido (usa 'mercadopago' o 'flow')",
        ));
    }

    let offer = plan_offer(req.plan_tier)
        .ok_or_else(|| ApiError::validation("Plan seleccionado no disponible"))?;
    let checkout_id = Uuid::new_v4();
    let plan_slug = serde_json::to_value(offer.plan_tier)
        .ok()
        .and_then(|v| v.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| "independiente".to_string());
    let checkout_url = format!(
        "{}/checkout/{provider}/{checkout_id}?broker_id={}&plan={plan_slug}&amount={}&credits={}",
        state.config.public_base_url(),
        auth.broker_id,
        offer.amount_clp,
        offer.credits_granted
    );

    Ok((
        StatusCode::CREATED,
        Json(CreateCheckoutResponse {
            checkout_id,
            checkout_url,
            provider,
            amount_clp: offer.amount_clp,
            credits_to_grant: offer.credits_granted,
            status: "pending",
        }),
    ))
}

pub async fn webhook_mercadopago(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<BillingWebhookResponse>, ApiError> {
    process_billing_webhook(&state, "mercadopago", &headers, &body).await
}

pub async fn webhook_flow(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<BillingWebhookResponse>, ApiError> {
    process_billing_webhook(&state, "flow", &headers, &body).await
}

async fn process_billing_webhook(
    state: &AppState,
    provider: &str,
    headers: &HeaderMap,
    body: &Bytes,
) -> Result<Json<BillingWebhookResponse>, ApiError> {
    let provided_sig = headers
        .get("x-webhook-signature")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| ApiError::unauthorized("Falta encabezado X-Webhook-Signature"))?;

    let valid = verify_webhook_signature(
        &state.config.billing_webhook_secret(),
        body.as_ref(),
        provided_sig,
    )?;
    if !valid {
        return Err(ApiError::unauthorized("Firma de webhook inválida"));
    }

    let payload: BillingWebhookPayload = serde_json::from_slice(body.as_ref())
        .map_err(|err| ApiError::validation(format!("Payload de webhook inválido: {err}")))?;

    if payload.status != "approved" && payload.status != "paid" {
        return Ok(Json(BillingWebhookResponse {
            received: true,
            duplicate: false,
            credits_granted: 0,
        }));
    }

    let pk = format!("WEBHOOK#{provider}#{}", payload.event_id);
    if state.sessions.get_item(&pk, "EVENT").await?.is_some() {
        return Ok(Json(BillingWebhookResponse {
            received: true,
            duplicate: true,
            credits_granted: 0,
        }));
    }

    let offer = plan_offer(payload.plan_tier)
        .ok_or_else(|| ApiError::validation("Plan inválido en webhook"))?;

    state
        .repo
        .credit_broker_plan(payload.broker_id, offer.plan_tier, offer.credits_granted)
        .await?;

    let ttl = (Utc::now() + Duration::days(90)).timestamp();
    let _ = state
        .sessions
        .put_item(
            &pk,
            "EVENT",
            &serde_json::json!({
                "broker_id": payload.broker_id,
                "credits_granted": offer.credits_granted,
            }),
            Some(ttl),
        )
        .await;

    Ok(Json(BillingWebhookResponse {
        received: true,
        duplicate: false,
        credits_granted: offer.credits_granted,
    }))
}

pub async fn reconcile_retention(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<RetentionReconcileResponse>, ApiError> {
    let provided = headers
        .get("x-internal-secret")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();

    if provided != state.config.retention_internal_secret() {
        return Err(ApiError::unauthorized("Secreto interno inválido"));
    }

    let now = Utc::now();
    let purged_documents_count = state.repo.purge_expired_documents(now).await?;

    Ok(Json(RetentionReconcileResponse {
        purged_documents_count,
        reconciled_at: now,
    }))
}
