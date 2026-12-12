use std::sync::Arc;

use axum::body::Body;
use axum::http::{Method, Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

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

    // 2. Register Broker A & Broker B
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

    // Add Aval delegate & verify strict isolation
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
    let delegate_token = delegate["participant"]["delegate_token"]
        .as_str()
        .unwrap()
        .to_string();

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

    // Delegate portal sees zero primary documents
    let (status, del_portal) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/delegate/{delegate_token}"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(del_portal["documents"].as_array().unwrap().len(), 0);

    // 5. Broker Verification & Triage (Modules 3 & 4)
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

    // Unlock with correct PIN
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
    assert!(unlocked["ficha"].is_object());

    // Bundle returns renamed documents
    let (status, bundle) = send_json(
        &app,
        Method::GET,
        &format!("/api/v1/public/fichas/{share_token}/bundle"),
        None,
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(bundle["files"].as_array().unwrap().len(), 4);

    // Landlord approves candidate -> application transitions to approved
    let (status, decision) = send_json(
        &app,
        Method::POST,
        &format!("/api/v1/public/fichas/{share_token}/decision"),
        None,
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
}
