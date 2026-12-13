use std::sync::Arc;

use axum::body::Body;
use axum::http::{Method, Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

use arrenda_api::domain::billing::compute_webhook_signature;
use arrenda_api::http::router::build_router;
use arrenda_api::http::state::AppState;
use arrenda_api::infrastructure::config::AppConfig;
use arrenda_api::infrastructure::llm::MockDocumentExtractor;
use arrenda_api::infrastructure::memory::{
    InMemoryRepository, InMemorySessionStore, LocalStubDocumentStorage,
};

fn build_test_app() -> axum::Router {
    let config = AppConfig {
        stage: "test".to_string(),
        port: 8080,
        db_host: None,
        db_port: 5432,
        db_name: None,
        db_username: None,
        db_password: None,
        docs_bucket: None,
        fichas_bucket: None,
        dynamodb_table_name: "arrenda-test-state".to_string(),
        cloudfront_url: Some("https://app.arrenda.test".to_string()),
        llm_api_key: None,
        auth_jwt_secret: Some("integration-test-jwt-secret".to_string()),
        google_client_id: None,
        google_client_secret: None,
        google_redirect_uri: None,
        billing_webhook_secret: Some("test-webhook-secret".to_string()),
        retention_internal_secret: Some("test-retention-secret".to_string()),
    };

    let state = AppState::new(
        config,
        Arc::new(InMemoryRepository::new()),
        Arc::new(InMemorySessionStore::new()),
        Arc::new(LocalStubDocumentStorage::new()),
        Arc::new(MockDocumentExtractor::new()),
    );
    build_router(state)
}

async fn send_json(
    app: &axum::Router,
    method: Method,
    uri: &str,
    bearer: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(token) = bearer {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    let req = match body {
        Some(val) => builder
            .header("content-type", "application/json")
            .body(Body::from(val.to_string()))
            .unwrap(),
        None => builder.body(Body::empty()).unwrap(),
    };

    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let parsed: Value = serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
    (status, parsed)
}

#[tokio::test]
async fn full_v1_lifecycle_across_all_5_modules() {
    let app = build_test_app();

    // 1. Health check
    let (status, health) = send_json(&app, Method::GET, "/api/v1/health", None, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(health["status"], "ok");

    // 2. Register Broker A & Broker B + verify private branding logo redirect
    let (status, reg_a) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "corredora.a@arrenda.cl",
            "password": "password123",
            "full_name": "Sofía Valdés",
            "agency_name": "Valdés Propiedades",
            "whatsapp_phone": "+56911112222",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let token_a = reg_a["access_token"].as_str().unwrap().to_string();
    let broker_a_id = reg_a["broker"]["id"].as_str().unwrap().to_string();

    let (status, logo_presign) = send_json(
        &app,
        Method::POST,
        "/api/v1/brokers/me/logo-upload",
        Some(&token_a),
        Some(json!({ "mime_type": "image/png" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        logo_presign["logo_url"],
        format!("https://app.arrenda.test/api/v1/public/branding/{broker_a_id}/logo.png")
    );

    let logo_req = Request::builder()
        .method(Method::GET)
        .uri(format!("/api/v1/public/branding/{broker_a_id}/logo.png"))
        .body(Body::empty())
        .unwrap();
    let logo_resp = app.clone().oneshot(logo_req).await.unwrap();
    assert_eq!(logo_resp.status(), StatusCode::TEMPORARY_REDIRECT);

    let traversal_req = Request::builder()
        .method(Method::GET)
        .uri(format!("/api/v1/public/branding/{broker_a_id}/secret.pdf"))
        .body(Body::empty())
        .unwrap();
    let traversal_resp = app.clone().oneshot(traversal_req).await.unwrap();
    assert_eq!(traversal_resp.status(), StatusCode::NOT_FOUND);

    let (status, reg_b) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "corredor.b@arrenda.cl",
            "password": "password123",
            "full_name": "Diego Pérez",
            "whatsapp_phone": "+56933334444",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let token_b = reg_b["access_token"].as_str().unwrap().to_string();

    // 3. Create Property as Broker A
    let (status, prop) = send_json(
        &app,
        Method::POST,
        "/api/v1/properties",
        Some(&token_a),
        Some(json!({
            "slug": "providencia-2d2b",
            "title": "Depto 2D 2B Providencia",
            "comuna": "Providencia",
            "rent_amount": 650000,
            "rent_currency": "CLP",
            "common_expenses_clp": 95000,
            "pets_allowed": false,
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let prop_id = prop["id"].as_str().unwrap().to_string();

    // Cross-tenant isolation: Broker B cannot see Broker A's property (404)
    let (status, _) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/properties/{prop_id}"),
        Some(&token_b),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // 4. Public Pre-qualification (Module 2)
    let (status, prequal) = send_json(
        &app,
        Method::POST,
        "/api/v1/public/properties/providencia-2d2b/applications",
        None,
        Some(json!({
            "full_name": "Camila Rojas",
            "whatsapp_phone": "+56987654321",
            "email": "camila@ejemplo.cl",
            "rut": "12.345.678-5",
            "employment_type": "dependent",
            "declared_income_clp": 2100000,
            "has_pets": false,
            "has_aval": true,
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(prequal["prequal_passed"], true);
    let app_id = prequal["application"]["id"].as_str().unwrap().to_string();
    let participant_id = prequal["participant"]["id"].as_str().unwrap().to_string();
    let resume_token = prequal["resume_token"].as_str().unwrap().to_string();

    // Accept Ley 21.719 consent
    let (status, consent) = send_json(
        &app,
        Method::PATCH,
        &format!("/api/v1/public/apply/{resume_token}/consent"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(consent["consent_accepted_at"].is_string());

    // Add Aval delegate & verify frontend wire contract + strict isolation
    let (status, delegate) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/public/apply/{resume_token}/participants"),
        None,
        Some(json!({
            "role": "aval",
            "employment_type": "dependent",
            "full_name": "Jorge Rojas",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let delegate_token = delegate["delegate_token"].as_str().unwrap().to_string();
    assert_eq!(
        delegate["participant"]["delegate_token"].as_str().unwrap(),
        delegate_token
    );

    // Resume portal includes broker, participants, required_docs, and delegate_summaries
    let (status, resumed) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/apply/{resume_token}"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(resumed["broker"]["full_name"], "Sofía Valdés");
    assert_eq!(resumed["participants"].as_array().unwrap().len(), 2);
    assert_eq!(resumed["required_docs"].as_array().unwrap().len(), 4);
    assert_eq!(resumed["delegate_summaries"].as_array().unwrap().len(), 1);

    // Upload & complete primary documents (cedula, liquidacion, afp_12m, dicom_cmf)
    for doc_type in ["cedula", "liquidacion", "afp_12m", "dicom_cmf"] {
        let (status, presign) = send_json(
            &app,
            Method::POST,
            "/api/v1/public/documents/presign-upload",
            None,
            Some(json!({
                "token_type": "resume",
                "token": resume_token,
                "participant_id": participant_id,
                "doc_type": doc_type,
                "mime_type": "application/pdf",
                "file_size_bytes": 120000,
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let doc_id = presign["document_id"].as_str().unwrap();

        let (status, completed) = send_json(
            &app,
            Method::POST,
            &format!("/api/v1/public/documents/{doc_id}/complete"),
            None,
            Some(json!({
                "token_type": "resume",
                "token": resume_token,
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(completed["document"]["upload_status"], "valid");
    }

    // Delegate portal exposes structured property & broker, and zero primary documents
    let (status, del_portal) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/delegate/{delegate_token}"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(del_portal["property"]["title"], "Depto 2D 2B Providencia");
    assert_eq!(del_portal["broker"]["full_name"], "Sofía Valdés");
    assert_eq!(del_portal["documents"].as_array().unwrap().len(), 0);

    // 5. Broker Verification, Triage Pipeline & Comparison (Modules 3 & 4)
    let (status, verify) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/applications/{app_id}/verify"),
        Some(&token_a),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let checks = verify["checks"].as_array().unwrap();
    assert_eq!(checks.len(), 7);
    assert_eq!(verify["summary"]["verified_income_clp"], 2100000);

    let (status, pipeline) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/properties/{prop_id}/applications"),
        Some(&token_a),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let first_app = &pipeline["items"][0];
    assert_eq!(first_app["id"], app_id);
    assert_eq!(first_app["primary_name"], "Camila Rojas");
    assert_eq!(first_app["docs_completed"], 4);
    assert_eq!(first_app["verified_income_clp"], 2100000);

    let (status, compared) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/properties/{prop_id}/compare?ids={app_id}"),
        Some(&token_a),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(compared["candidates"][0]["primary_name"], "Camila Rojas");
    assert_eq!(compared["candidates"][0]["afp_months_paid"], 12);
    assert_eq!(
        compared["candidates"][0]["commercial_status"],
        "Sin morosidades"
    );

    // 6. Generate PIN-protected Ficha & Landlord Approval (Module 5)
    let (status, ficha_created) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/applications/{app_id}/fichas"),
        Some(&token_a),
        Some(json!({
            "pin": "4829",
            "include_raw_docs": true,
            "expires_in_days": 14,
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let share_token = ficha_created["share"]["share_token"]
        .as_str()
        .unwrap()
        .to_string();

    // Public GET before unlock omits ficha payload
    let (status, locked) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/fichas/{share_token}"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(locked["pin_required"], true);
    assert!(locked["ficha"].is_null());

    // Calling bundle or decision without view_token on PIN-protected share is rejected (401)
    let (status, _) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/fichas/{share_token}/bundle"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // Unlock with correct PIN returns view_token + rich FichaPayload
    let (status, unlocked) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/public/fichas/{share_token}/unlock"),
        None,
        Some(json!({ "pin": "4829" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(unlocked["pin_required"], false);
    assert_eq!(unlocked["ficha"]["applicant"]["full_name"], "Camila Rojas");
    assert_eq!(unlocked["ficha"]["applicant"]["meets_requirements"], true);
    assert_eq!(unlocked["ficha"]["broker"]["plan_tier"], "free");
    let view_token = unlocked["view_token"].as_str().unwrap().to_string();

    // Bundle with view_token returns standardized Spec 05 §1.3 filenames
    let (status, bundle) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/fichas/{share_token}/bundle"),
        Some(&view_token),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let files = bundle["files"].as_array().unwrap();
    assert_eq!(files.len(), 4);
    assert_eq!(files[0]["display_name"], "01_Cedula.pdf");
    assert_eq!(files[1]["display_name"], "02_Liquidaciones_1.pdf");
    assert_eq!(files[2]["display_name"], "03_AFP_12m.pdf");
    assert_eq!(files[3]["display_name"], "05_Dicom_CMF.pdf");

    // Landlord approves candidate with view_token -> application transitions to approved
    let (status, decision) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/public/fichas/{share_token}/decision"),
        Some(&view_token),
        Some(json!({
            "landlord_decision": "approved",
            "landlord_comment": "Excelente perfil, aprobada.",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(decision["landlord_decision"], "approved");

    let (status, detail) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/applications/{app_id}"),
        Some(&token_a),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["application"]["status"], "approved");
    assert_eq!(detail["latest_share"]["landlord_decision"], "approved");
    assert_eq!(detail["summary"]["verified_income_clp"], 2100000);
}

#[tokio::test]
async fn phase6_billing_credit_gating_webhook_and_retention() {
    let app = build_test_app();

    // Register broker (starts with plan_tier = free, credits_remaining = 3)
    let (status, reg) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "billing@arrenda.cl",
            "password": "password123",
            "full_name": "Martín Silva",
            "whatsapp_phone": "+56955556666",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let token = reg["access_token"].as_str().unwrap().to_string();
    let broker_id = reg["broker"]["id"].as_str().unwrap().to_string();

    // Billing summary aligns with frontend PlanOffer DTO
    let (status, summary) = send_json(
        &app,
        Method::GET,
        "/api/v1/billing/summary",
        Some(&token),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(summary["credits_remaining"], 3);
    let plans = summary["plans"].as_array().unwrap();
    assert_eq!(plans.len(), 4);
    assert_eq!(plans[1]["name"], "Plan Independiente");
    assert_eq!(plans[1]["price_clp"], 34900);
    assert_eq!(plans[1]["credits"], 15);

    // Checkout session
    let (status, checkout) = send_json(
        &app,
        Method::POST,
        "/api/v1/billing/checkout",
        Some(&token),
        Some(json!({
            "plan_tier": "independiente",
            "provider": "mercadopago",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(checkout["amount_clp"], 34900);
    assert_eq!(checkout["credits_to_grant"], 15);

    // Create property & 4 applications to exhaust 3 free credits
    let (status, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/properties",
        Some(&token),
        Some(json!({
            "slug": "nunoa-1d1b",
            "title": "Depto 1D 1B Ñuñoa",
            "comuna": "Ñuñoa",
            "rent_amount": 500000,
            "rent_currency": "CLP",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let mut app_ids = Vec::new();
    for idx in 1..=4 {
        let (status, pre) = send_json(
            &app,
            Method::POST,
            "/api/v1/public/properties/nunoa-1d1b/applications",
            None,
            Some(json!({
                "full_name": format!("Postulante {idx}"),
                "whatsapp_phone": "+56912345678",
                "email": format!("p{idx}@ejemplo.cl"),
                "employment_type": "dependent",
                "declared_income_clp": 1800000,
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        app_ids.push(pre["application"]["id"].as_str().unwrap().to_string());
    }

    // First 3 fichas consume the 3 free credits
    for id in &app_ids[..3] {
        let (status, _) = send_json(
            &app,
            Method::POST,
            &format!("/api/v1/applications/{id}/fichas"),
            Some(&token),
            Some(json!({ "include_raw_docs": false, "expires_in_days": 7 })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
    }

    // 4th ficha hits 402 Payment Required (INSUFFICIENT_CREDITS)
    let (status, err_body) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/applications/{}/fichas", app_ids[3]),
        Some(&token),
        Some(json!({ "include_raw_docs": false, "expires_in_days": 7 })),
    )
    .await;
    assert_eq!(status, StatusCode::PAYMENT_REQUIRED);
    assert_eq!(err_body["error"]["code"], "INSUFFICIENT_CREDITS");

    // Signed Mercado Pago webhook credits 15 evaluations & upgrades plan
    let webhook_body = json!({
        "event_id": "mp_evt_001",
        "broker_id": broker_id,
        "plan_tier": "independiente",
        "status": "approved",
    })
    .to_string();
    let sig = compute_webhook_signature("test-webhook-secret", webhook_body.as_bytes()).unwrap();

    let req = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/billing/webhooks/mercadopago")
        .header("content-type", "application/json")
        .header("x-webhook-signature", &sig)
        .body(Body::from(webhook_body.clone()))
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let wh_json: Value =
        serde_json::from_slice(&resp.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(wh_json["duplicate"], false);
    assert_eq!(wh_json["credits_granted"], 15);

    // Idempotent replay of the same event grants 0 additional credits
    let replay = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/billing/webhooks/mercadopago")
        .header("content-type", "application/json")
        .header("x-webhook-signature", &sig)
        .body(Body::from(webhook_body))
        .unwrap();
    let resp = app.clone().oneshot(replay).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let replay_json: Value =
        serde_json::from_slice(&resp.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(replay_json["duplicate"], true);
    assert_eq!(replay_json["credits_granted"], 0);

    // Buying a Prepago pack on top of Independiente adds +5 credits while preserving Independiente tier (Spec 06 §1.2)
    let prepago_body = json!({
        "event_id": "flow_evt_prepago_001",
        "broker_id": broker_id,
        "plan_tier": "prepago",
        "status": "paid",
    })
    .to_string();
    let prepago_sig =
        compute_webhook_signature("test-webhook-secret", prepago_body.as_bytes()).unwrap();
    let prepago_req = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/billing/webhooks/flow")
        .header("content-type", "application/json")
        .header("x-webhook-signature", &prepago_sig)
        .body(Body::from(prepago_body))
        .unwrap();
    let prepago_resp = app.clone().oneshot(prepago_req).await.unwrap();
    assert_eq!(prepago_resp.status(), StatusCode::OK);

    let (_, after_prepago) = send_json(
        &app,
        Method::GET,
        "/api/v1/billing/summary",
        Some(&token),
        None,
    )
    .await;
    assert_eq!(after_prepago["plan_tier"], "independiente");
    assert_eq!(after_prepago["credits_remaining"], 20);

    // 4th ficha now succeeds!
    let (status, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/applications/{}/fichas", app_ids[3]),
        Some(&token),
        Some(json!({ "include_raw_docs": false, "expires_in_days": 7 })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    // Retention reconcile rejects bad secret and succeeds with valid secret
    let bad_ret = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/internal/retention/reconcile")
        .header("x-internal-secret", "wrong")
        .body(Body::empty())
        .unwrap();
    let resp = app.clone().oneshot(bad_ret).await.unwrap();
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);

    let ok_ret = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/internal/retention/reconcile")
        .header("x-internal-secret", "test-retention-secret")
        .body(Body::empty())
        .unwrap();
    let resp = app.clone().oneshot(ok_ret).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
}

#[tokio::test]
async fn google_oauth_pkce_csrf_ticket_exchange_and_prehijack_protection() {
    use async_trait::async_trait;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use base64::Engine;
    use rsa::pkcs1v15::SigningKey;
    use rsa::signature::{SignatureEncoding, Signer};
    use rsa::traits::PublicKeyParts;
    use rsa::{RsaPrivateKey, RsaPublicKey};
    use sha2::Sha256;
    use tokio::sync::RwLock;

    use arrenda_api::domain::error::DomainError;
    use arrenda_api::infrastructure::auth::pkce_s256_challenge;
    use arrenda_api::infrastructure::google_oauth::{
        verify_google_id_token_with_jwks, GoogleCodeExchangeRequest, GoogleIdClaims, GoogleJwk,
        GoogleJwks, GoogleOAuthProvider,
    };

    struct TestGoogleOidcIdp {
        priv_key: RsaPrivateKey,
        jwks: GoogleJwks,
        last_expected_challenge: RwLock<Option<String>>,
        next_user: RwLock<(String, String, Option<String>, Option<String>)>,
    }

    #[async_trait]
    impl GoogleOAuthProvider for TestGoogleOidcIdp {
        async fn exchange_code_and_verify(
            &self,
            req: &GoogleCodeExchangeRequest,
        ) -> Result<GoogleIdClaims, DomainError> {
            // Verify PKCE S256 verifier matches the challenge captured during /auth/google/start
            if let Some(ref expected_challenge) = *self.last_expected_challenge.read().await {
                if &pkce_s256_challenge(&req.code_verifier) != expected_challenge {
                    return Err(DomainError::Unauthorized("PKCE mismatch".to_string()));
                }
            }
            let (sub, email, name, hd) = self.next_user.read().await.clone();
            let now = chrono::Utc::now().timestamp();
            let header = json!({ "alg": "RS256", "kid": "test-google-kid-1", "typ": "JWT" });
            let claims = json!({
                "iss": "https://accounts.google.com",
                "aud": req.client_id,
                "sub": sub,
                "email": email,
                "email_verified": true,
                "name": name,
                "hd": hd,
                "nonce": req.expected_nonce,
                "iat": now,
                "exp": now + 3600
            });
            let h = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&header).unwrap());
            let p = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&claims).unwrap());
            let signing_input = format!("{h}.{p}");
            let signing_key = SigningKey::<Sha256>::new(self.priv_key.clone());
            let sig = signing_key.sign(signing_input.as_bytes());
            let id_token = format!("{signing_input}.{}", URL_SAFE_NO_PAD.encode(sig.to_bytes()));

            verify_google_id_token_with_jwks(
                &id_token,
                &self.jwks,
                &req.client_id,
                &req.expected_nonce,
                now,
            )
        }
    }

    let mut rng = rand::thread_rng();
    let priv_key = RsaPrivateKey::new(&mut rng, 2048).unwrap();
    let pub_key = RsaPublicKey::from(&priv_key);
    let jwks = GoogleJwks {
        keys: vec![GoogleJwk {
            kid: "test-google-kid-1".to_string(),
            kty: "RSA".to_string(),
            alg: Some("RS256".to_string()),
            key_use: Some("sig".to_string()),
            n: URL_SAFE_NO_PAD.encode(pub_key.n().to_bytes_be()),
            e: URL_SAFE_NO_PAD.encode(pub_key.e().to_bytes_be()),
        }],
    };

    let mock_idp = Arc::new(TestGoogleOidcIdp {
        priv_key,
        jwks,
        last_expected_challenge: RwLock::new(None),
        next_user: RwLock::new((
            "google-sub-998877".to_string(),
            "valentina.corredora@gmail.com".to_string(),
            Some("Valentina Rojas".to_string()),
            None,
        )),
    });

    let config = AppConfig {
        stage: "test".to_string(),
        port: 8080,
        db_host: None,
        db_port: 5432,
        db_name: None,
        db_username: None,
        db_password: None,
        docs_bucket: None,
        fichas_bucket: None,
        dynamodb_table_name: "arrenda-test-state".to_string(),
        cloudfront_url: Some("https://app.arrenda.test".to_string()),
        llm_api_key: None,
        auth_jwt_secret: Some("integration-test-jwt-secret".to_string()),
        google_client_id: Some("692365065424-testclient.apps.googleusercontent.com".to_string()),
        google_client_secret: Some("GOCSPX-test-secret-value".to_string()),
        google_redirect_uri: None,
        billing_webhook_secret: Some("test-webhook-secret".to_string()),
        retention_internal_secret: Some("test-retention-secret".to_string()),
    };

    let state = AppState::new(
        config,
        Arc::new(InMemoryRepository::new()),
        Arc::new(InMemorySessionStore::new()),
        Arc::new(LocalStubDocumentStorage::new()),
        Arc::new(MockDocumentExtractor::new()),
    )
    .with_google_oauth(mock_idp.clone());
    let app = build_router(state);

    // 1. /auth/providers advertises Google OAuth enabled without leaking secrets
    let (status, providers) =
        send_json(&app, Method::GET, "/api/v1/auth/providers", None, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(providers["google_enabled"], true);

    // Helper to extract query parameter from URL
    fn query_param(url: &str, key: &str) -> Option<String> {
        let query = url.split_once('?')?.1;
        for part in query.split('&') {
            if let Some((k, v)) = part.split_once('=') {
                if k == key {
                    return Some(v.to_string());
                }
            }
        }
        None
    }

    // 2. Start OAuth flow -> verify PKCE S256, state, nonce, and HttpOnly binding cookie
    let start_req = Request::builder()
        .method(Method::GET)
        .uri("/api/v1/auth/google/start?return_to=/dashboard/properties/new")
        .body(Body::empty())
        .unwrap();
    let start_resp = app.clone().oneshot(start_req).await.unwrap();
    assert_eq!(start_resp.status(), StatusCode::FOUND);
    assert_eq!(
        start_resp.headers().get("cache-control").unwrap(),
        "no-store"
    );

    let location = start_resp
        .headers()
        .get("location")
        .unwrap()
        .to_str()
        .unwrap()
        .to_string();
    assert!(location.starts_with("https://accounts.google.com/o/oauth2/v2/auth?"));
    assert!(location.contains("code_challenge_method=S256"));
    let oauth_state = query_param(&location, "state").unwrap();
    let code_challenge = query_param(&location, "code_challenge").unwrap();
    *mock_idp.last_expected_challenge.write().await = Some(code_challenge);

    let set_cookie = start_resp
        .headers()
        .get("set-cookie")
        .unwrap()
        .to_str()
        .unwrap()
        .to_string();
    assert!(set_cookie.contains("HttpOnly"));
    assert!(set_cookie.contains("SameSite=Lax"));
    assert!(set_cookie.contains("Secure"));
    let cookie_pair = set_cookie.split(';').next().unwrap().to_string();

    // 3. Login CSRF test: callback WITHOUT browser-binding cookie must fail & burn state!
    let csrf_cb = Request::builder()
        .method(Method::GET)
        .uri(format!(
            "/api/v1/auth/google/callback?code=auth_code_1&state={oauth_state}"
        ))
        .body(Body::empty())
        .unwrap();
    let csrf_resp = app.clone().oneshot(csrf_cb).await.unwrap();
    assert_eq!(csrf_resp.status(), StatusCode::FOUND);
    assert!(csrf_resp
        .headers()
        .get("location")
        .unwrap()
        .to_str()
        .unwrap()
        .contains("/login?oauth_error=invalid_state"));

    // Replaying the burned state even WITH the cookie must also fail (single-use state)
    let replay_state_cb = Request::builder()
        .method(Method::GET)
        .uri(format!(
            "/api/v1/auth/google/callback?code=auth_code_1&state={oauth_state}"
        ))
        .header("cookie", &cookie_pair)
        .body(Body::empty())
        .unwrap();
    let replay_state_resp = app.clone().oneshot(replay_state_cb).await.unwrap();
    assert!(replay_state_resp
        .headers()
        .get("location")
        .unwrap()
        .to_str()
        .unwrap()
        .contains("/login?oauth_error=invalid_state"));

    // 4. Fresh OAuth handshake with valid cookie -> redirects to SPA with single-use ticket
    let start_resp2 = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/v1/auth/google/start?return_to=/dashboard/properties/new")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let loc2 = start_resp2
        .headers()
        .get("location")
        .unwrap()
        .to_str()
        .unwrap()
        .to_string();
    let state2 = query_param(&loc2, "state").unwrap();
    *mock_idp.last_expected_challenge.write().await = query_param(&loc2, "code_challenge");
    let cookie2 = start_resp2
        .headers()
        .get("set-cookie")
        .unwrap()
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_string();

    let ok_cb = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri(format!(
                    "/api/v1/auth/google/callback?code=valid_google_code&state={state2}"
                ))
                .header("cookie", &cookie2)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok_cb.status(), StatusCode::FOUND);
    let spa_loc = ok_cb
        .headers()
        .get("location")
        .unwrap()
        .to_str()
        .unwrap()
        .to_string();
    assert!(spa_loc.starts_with("https://app.arrenda.test/auth/google/callback?ticket="));
    assert!(!spa_loc.contains("eyJ")); // No JWT leaked in redirect URL!
    let ticket = query_param(&spa_loc, "ticket").unwrap();

    // 5. Exchange single-use ticket for HS256 JWT + Broker (3 free credits)
    let (ex_status, ex_body) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/google/exchange",
        None,
        Some(json!({ "ticket": ticket })),
    )
    .await;
    assert_eq!(ex_status, StatusCode::OK);
    assert_eq!(ex_body["return_to"], "/dashboard/properties/new");
    assert_eq!(
        ex_body["broker"]["user_id"],
        "valentina.corredora@gmail.com"
    );
    assert_eq!(ex_body["broker"]["full_name"], "Valentina Rojas");
    assert_eq!(ex_body["broker"]["credits_remaining"], 3);
    let jwt = ex_body["access_token"].as_str().unwrap().to_string();

    // Replaying the same ticket must return 401 UNAUTHORIZED
    let (replay_status, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/google/exchange",
        None,
        Some(json!({ "ticket": ticket })),
    )
    .await;
    assert_eq!(replay_status, StatusCode::UNAUTHORIZED);

    // Authenticated /brokers/me works with the issued JWT
    let (me_status, me_body) =
        send_json(&app, Method::GET, "/api/v1/brokers/me", Some(&jwt), None).await;
    assert_eq!(me_status, StatusCode::OK);
    assert_eq!(me_body["id"], ex_body["broker"]["id"]);

    // 6. Pre-hijacking defense: existing password account on non-Workspace custom domain
    //    must NOT be silently hijacked by an unhosted Google account (`hd == None`).
    let (reg_status, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "socio@corredora-custom.cl",
            "password": "PasswordSegura123!",
            "full_name": "Socio Original",
            "whatsapp_phone": "+56911112222"
        })),
    )
    .await;
    assert_eq!(reg_status, StatusCode::CREATED);

    *mock_idp.next_user.write().await = (
        "google-sub-attacker".to_string(),
        "socio@corredora-custom.cl".to_string(),
        Some("Impostor".to_string()),
        None, // No Workspace `hd` claim!
    );

    let start_resp3 = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/v1/auth/google/start")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let loc3 = start_resp3
        .headers()
        .get("location")
        .unwrap()
        .to_str()
        .unwrap()
        .to_string();
    let state3 = query_param(&loc3, "state").unwrap();
    *mock_idp.last_expected_challenge.write().await = query_param(&loc3, "code_challenge");
    let cookie3 = start_resp3
        .headers()
        .get("set-cookie")
        .unwrap()
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_string();

    let hijack_cb = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri(format!(
                    "/api/v1/auth/google/callback?code=code_3&state={state3}"
                ))
                .header("cookie", &cookie3)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(hijack_cb.status(), StatusCode::FOUND);
    assert!(hijack_cb
        .headers()
        .get("location")
        .unwrap()
        .to_str()
        .unwrap()
        .contains("/login?oauth_error=account_exists_password"));
}

#[tokio::test]
async fn multi_company_workspaces_isolation_and_single_trial_guardrail() {
    let app = build_test_app();

    // 1. Register personal user -> receives 1st default workspace with 3 free credits
    let (reg_status, reg_body) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "multiempresa@corredora.cl",
            "password": "Password123!",
            "full_name": "Diego Morales",
            "agency_name": "Morales Propiedades",
            "whatsapp_phone": "+56988887777"
        })),
    )
    .await;
    assert_eq!(reg_status, StatusCode::CREATED);
    let jwt = reg_body["access_token"].as_str().unwrap().to_string();
    let ws1_id = reg_body["broker"]["id"].as_str().unwrap().to_string();
    assert_eq!(reg_body["broker"]["credits_remaining"], 3);
    assert_eq!(reg_body["workspaces"].as_array().unwrap().len(), 1);

    // 2. Reject invalid Chilean RUT when creating a 2nd company
    let (bad_rut_status, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/workspaces",
        Some(&jwt),
        Some(json!({
            "agency_name": "Inversiones Sur SpA",
            "whatsapp_phone": "+56977776666",
            "tax_rut": "76.123.456-9"
        })),
    )
    .await;
    assert_eq!(bad_rut_status, StatusCode::UNPROCESSABLE_ENTITY);

    // 3. Create 2nd company with valid Chilean RUT -> must start with 0 credits (anti-trial-farming!)
    let (ws2_status, ws2_body) = send_json(
        &app,
        Method::POST,
        "/api/v1/workspaces",
        Some(&jwt),
        Some(json!({
            "agency_name": "Inversiones Sur SpA",
            "whatsapp_phone": "+56977776666",
            "tax_rut": "12345678-5",
            "razon_social": "Inversiones Sur SpA"
        })),
    )
    .await;
    assert_eq!(ws2_status, StatusCode::CREATED);
    let ws2_id = ws2_body["broker"]["id"].as_str().unwrap().to_string();
    assert_ne!(ws1_id, ws2_id);
    assert_eq!(ws2_body["role"], "owner");
    assert_eq!(ws2_body["broker"]["credits_remaining"], 0);
    assert_eq!(ws2_body["broker"]["tax_rut"], "12.345.678-5");
    assert_eq!(ws2_body["broker"]["agency_name"], "Inversiones Sur SpA");

    // 4. Listing workspaces returns both companies
    let (list_status, list_body) =
        send_json(&app, Method::GET, "/api/v1/workspaces", Some(&jwt), None).await;
    assert_eq!(list_status, StatusCode::OK);
    assert_eq!(list_body["workspaces"].as_array().unwrap().len(), 2);

    // 5. Create a property in Company 1 (default) and another in Company 2 (via X-Workspace-Id)
    let (p1_status, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/properties",
        Some(&jwt),
        Some(json!({
            "title": "Depto Providencia Empresa 1",
            "comuna": "Providencia",
            "rent_amount": 650000,
            "rent_currency": "CLP"
        })),
    )
    .await;
    assert_eq!(p1_status, StatusCode::CREATED);

    let p2_req = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/properties")
        .header("authorization", format!("Bearer {jwt}"))
        .header("x-workspace-id", &ws2_id)
        .header("content-type", "application/json")
        .body(Body::from(
            serde_json::to_vec(&json!({
                "title": "Casa Puerto Varas Empresa 2",
                "comuna": "Puerto Varas",
                "rent_amount": 1200000,
                "rent_currency": "CLP"
            }))
            .unwrap(),
        ))
        .unwrap();
    let p2_resp = app.clone().oneshot(p2_req).await.unwrap();
    assert_eq!(p2_resp.status(), StatusCode::CREATED);

    // 6. Verify strict isolation between Company 1 and Company 2
    let (_, ws1_props) = send_json(&app, Method::GET, "/api/v1/properties", Some(&jwt), None).await;
    assert_eq!(ws1_props["items"].as_array().unwrap().len(), 1);
    assert_eq!(
        ws1_props["items"][0]["title"],
        "Depto Providencia Empresa 1"
    );

    let ws2_props_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/v1/properties")
                .header("authorization", format!("Bearer {jwt}"))
                .header("x-workspace-id", &ws2_id)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ws2_props_resp.status(), StatusCode::OK);
    let ws2_props_bytes = axum::body::to_bytes(ws2_props_resp.into_body(), usize::MAX)
        .await
        .unwrap();
    let ws2_props: Value = serde_json::from_slice(&ws2_props_bytes).unwrap();
    assert_eq!(ws2_props["items"].as_array().unwrap().len(), 1);
    assert_eq!(
        ws2_props["items"][0]["title"],
        "Casa Puerto Varas Empresa 2"
    );

    // 7. Cross-tenant protection: another user trying X-Workspace-Id of ws2 gets 403 Forbidden
    let (_, other_reg) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "otro@corredora.cl",
            "password": "Password123!",
            "full_name": "Otro Corredor",
            "whatsapp_phone": "+56955554444"
        })),
    )
    .await;
    let other_jwt = other_reg["access_token"].as_str().unwrap();

    let forbidden_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/v1/properties")
                .header("authorization", format!("Bearer {other_jwt}"))
                .header("x-workspace-id", &ws2_id)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(forbidden_resp.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn team_seats_invitations_rbac_and_revocation() {
    let app = build_test_app();

    // 1. Register owner on Free plan (seat_limit = 1)
    let (_, owner_reg) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "dueno@corredorapro.cl",
            "password": "Password123!",
            "full_name": "Camila Dueña",
            "agency_name": "Corredora Pro SpA",
            "whatsapp_phone": "+56911110000"
        })),
    )
    .await;
    let owner_jwt = owner_reg["access_token"].as_str().unwrap().to_string();
    let ws_id = owner_reg["broker"]["id"].as_str().unwrap().to_string();

    // 2. Attempting to invite on Free plan (seat_limit = 1) must fail with 402 PaymentRequired
    let (limit_status, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/workspaces/invites",
        Some(&owner_jwt),
        Some(json!({
            "email": "agente1@corredorapro.cl",
            "role": "agent"
        })),
    )
    .await;
    assert_eq!(limit_status, StatusCode::PAYMENT_REQUIRED);

    // 3. Upgrade workspace to Plan Pro via signed Mercado Pago webhook -> unlocks seat_limit = 3
    let webhook_payload = serde_json::to_vec(&json!({
        "event_id": "evt-pro-team-001",
        "broker_id": ws_id,
        "plan_tier": "pro",
        "status": "approved"
    }))
    .unwrap();
    let sig = compute_webhook_signature("test-webhook-secret", &webhook_payload).unwrap();
    let wh_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/v1/billing/webhooks/mercadopago")
                .header("content-type", "application/json")
                .header("x-webhook-signature", sig)
                .body(Body::from(webhook_payload))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(wh_resp.status(), StatusCode::OK);

    // 4. Owner invites an agent -> succeeds with 201 Created + invite_url
    let (inv_status, inv_body) = send_json(
        &app,
        Method::POST,
        "/api/v1/workspaces/invites",
        Some(&owner_jwt),
        Some(json!({
            "email": "agente1@corredorapro.cl",
            "role": "agent"
        })),
    )
    .await;
    assert_eq!(inv_status, StatusCode::CREATED);
    let token = inv_body["invite"]["token"].as_str().unwrap().to_string();
    assert!(inv_body["invite_url"]
        .as_str()
        .unwrap()
        .ends_with(&format!("/invitacion/{token}")));

    // Public preview shows workspace name and invited role
    let (prev_status, prev_body) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/invites/{token}"),
        None,
        None,
    )
    .await;
    assert_eq!(prev_status, StatusCode::OK);
    assert_eq!(prev_body["workspace_name"], "Corredora Pro SpA");
    assert_eq!(prev_body["role"], "agent");
    assert_eq!(prev_body["accepted"], false);

    // 5. Agent registers their own personal account and accepts the invitation
    let (_, agent_reg) = send_json(
        &app,
        Method::POST,
        "/api/v1/auth/register",
        None,
        Some(json!({
            "email": "agente1@corredorapro.cl",
            "password": "Password123!",
            "full_name": "Matías Agente",
            "whatsapp_phone": "+56922220000"
        })),
    )
    .await;
    let agent_jwt = agent_reg["access_token"].as_str().unwrap().to_string();

    let (acc_status, acc_body) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/invites/{token}/accept"),
        Some(&agent_jwt),
        None,
    )
    .await;
    assert_eq!(acc_status, StatusCode::OK);
    assert_eq!(acc_body["broker"]["id"], ws_id);
    assert_eq!(acc_body["role"], "agent");

    // 6. Agent can list/create properties in Corredora Pro SpA using X-Workspace-Id
    let agent_prop_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/v1/properties")
                .header("authorization", format!("Bearer {agent_jwt}"))
                .header("x-workspace-id", &ws_id)
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&json!({
                        "title": "Depto Ñuñoa por Agente",
                        "comuna": "Ñuñoa",
                        "rent_amount": 580000,
                        "rent_currency": "CLP"
                    }))
                    .unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(agent_prop_resp.status(), StatusCode::CREATED);

    // 7. RBAC: Agent CANNOT edit company branding or initiate billing checkout -> 403 Forbidden
    let agent_patch_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::PATCH)
                .uri("/api/v1/brokers/me")
                .header("authorization", format!("Bearer {agent_jwt}"))
                .header("x-workspace-id", &ws_id)
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&json!({ "agency_name": "Hackeada" })).unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(agent_patch_resp.status(), StatusCode::FORBIDDEN);

    let agent_billing_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/api/v1/billing/checkout")
                .header("authorization", format!("Bearer {agent_jwt}"))
                .header("x-workspace-id", &ws_id)
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&json!({
                        "plan_tier": "prepago",
                        "provider": "flow"
                    }))
                    .unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(agent_billing_resp.status(), StatusCode::FORBIDDEN);

    // 8. Owner lists team (2 members, seat_limit = 3), then removes Agent -> instant revocation
    let (team_status, team_body) = send_json(
        &app,
        Method::GET,
        "/api/v1/workspaces/members",
        Some(&owner_jwt),
        None,
    )
    .await;
    assert_eq!(team_status, StatusCode::OK);
    assert_eq!(team_body["seat_limit"], 3);
    assert_eq!(team_body["seats_used"], 2);
    let agent_user_id = team_body["members"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["email"] == "agente1@corredorapro.cl")
        .unwrap()["user_id"]
        .as_str()
        .unwrap()
        .to_string();

    let del_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::DELETE)
                .uri(format!("/api/v1/workspaces/members/{agent_user_id}"))
                .header("authorization", format!("Bearer {owner_jwt}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(del_resp.status(), StatusCode::NO_CONTENT);

    // Agent's very next request to Corredora Pro SpA is immediately blocked (403 Forbidden)
    let revoked_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/v1/properties")
                .header("authorization", format!("Bearer {agent_jwt}"))
                .header("x-workspace-id", &ws_id)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(revoked_resp.status(), StatusCode::FORBIDDEN);
}
