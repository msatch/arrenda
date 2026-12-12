# Arrendatario Express — Backend (`arrenda-api`)

Clean-architecture Rust 2021 single Lambdalith API (`axum` + `lambda_http`) for **Arrendatario Express**.

## Architecture (Hexagonal / Clean Layers)

```text
backend/
├── Cargo.toml
├── Cargo.lock                  # Locked dependency versions for reproducible CI & ARM64 builds
├── Dockerfile.build            # ARM64 (aarch64-unknown-linux-gnu / cargo-lambda) builder
├── migrations/
│   ├── 0001_initial_schema.sql # Canonical 8-table PostgreSQL schema
│   ├── 0002_broker_auth.sql    # Broker password_hash authentication column
│   └── 0003_billing_and_retention.sql # Document purged_at retention reconciliation column
├── tests/
│   └── api_integration.rs      # End-to-end V1 + Phase 6 HTTP wire-contract integration suite
└── src/
    ├── lib.rs                  # Library root (importable by unit/integration tests)
    ├── main.rs                 # Dual-mode entrypoint (AWS Lambda HTTP + EventBridge, or local :8080)
    ├── domain/                 # PURE Rust (zero AWS, Axum, or SQLx dependencies)
    │   ├── entities.rs         # Broker, Property, Application, Participant, Document, etc.
    │   ├── extraction.rs       # SanityCheckResult & ExtractionResult contracts
    │   ├── billing.rs          # Chilean pricing catalog (PlanOffer) & HMAC-SHA256 webhook verification
    │   ├── ports.rs            # Repository, storage, session, extractor & config traits
    │   ├── error.rs            # DomainError (thiserror)
    │   └── chile/              # Deterministic Chilean financial & anti-fraud math
    │       ├── rut.rs          # RUT parser, formatter (12.345.678-K), Modulo-11 validator
    │       ├── income.rs       # Rent-to-income ratio (CLP/UF, GC, complemento de renta)
    │       └── verification.rs # 7-rule engine: Liquidación ↔ AFP cross-check, freshness, continuity
    ├── application/            # Use-cases depending only on domain::ports
    │   ├── health_service.rs
    │   ├── property_service.rs
    │   └── verification_service.rs
    ├── infrastructure/         # Concrete adapters
    │   ├── auth.rs             # Pure-Rust HS256 JWT (broker + Ficha view_token) & salted SHA-256 PINs
    │   ├── config.rs           # Env + AWS SSM Parameter Store (/arrenda/{stage}/*)
    │   ├── postgres/           # SQLx PgPool (TLS) + embedded startup migrations + repository
    │   ├── dynamodb/           # Single-table arrenda-{stage}-state (sessions, jobs, webhooks, PIN rate limit)
    │   ├── s3/                 # Short-lived presigned PUT/GET URLs + private object byte reader
    │   ├── llm/                # Multimodal Vision adapter (Gemini & OpenAI-compatible) + offline mock
    │   └── memory/             # Thread-safe in-memory adapters for local dev & integration tests
    └── http/                   # Axum presentation layer
        ├── router.rs           # /api/v1/* routes
        ├── handlers/           # auth_brokers, properties, intake, triage, fichas, billing
        ├── auth_extractor.rs   # Verified JWT broker_id tenant extractor
        ├── state.rs            # AppState DI container
        └── error.rs            # ApiError -> structured JSON HTTP responses
```

## Local Development (Native Rust)

```bash
cd backend

# Run all unit + full-lifecycle integration tests (zero network or DB required)
cargo test

# Run formatting & Clippy checks (enforced in CI)
cargo fmt -- --check
cargo clippy --all-targets -- -D warnings

# Run local HTTP server on http://127.0.0.1:8080 (falls back to InMemoryRepository when DB_* unset)
RUST_LOG=info,arrenda_api=debug cargo run --bin arrenda-api

# Check health endpoint
curl http://127.0.0.1:8080/api/v1/health
```

## Docker / `cargo-lambda` ARM64 Build

```bash
# With local cargo-lambda + zig (used in .github/workflows/deploy-prod.yml)
cd backend && cargo lambda build --release --arm64

# Or via multi-stage Docker build (produces backend/target/lambda/arrenda-api/bootstrap)
docker build -f backend/Dockerfile.build \
  --target export \
  --output type=local,dest=backend/target/lambda/arrenda-api \
  backend
```

## Runtime Configuration

When `AWS_LAMBDA_RUNTIME_API` is set (AWS Lambda), `main.rs`:
1. Loads configuration from environment variables and `/arrenda/prod/*` in AWS SSM Parameter Store.
2. Connects to RDS PostgreSQL over TLS (`PgSslMode::Require`) and runs embedded `sqlx::migrate!("./migrations")`.
3. Dispatches EventBridge scheduled events (`source == "arrenda.retention"`) to Ley 21.719 30-day document metadata reconciliation, and serves API Gateway HTTP API v2 requests through Axum.

### `/arrenda/prod/*` SSM Parameters
- `/arrenda/prod/db/{host,port,name,username}` (`String`, CDK-owned) & `/arrenda/prod/db/password` (`SecureString`)
- `/arrenda/prod/storage/{docs-bucket,fichas-bucket}` (`String`, CDK-owned)
- `/arrenda/prod/dynamodb/table-name` (`String`, CDK-owned)
- `/arrenda/prod/app/cloudfront-url` (`String`, CDK-owned)
- `/arrenda/prod/llm/api-key` (`SecureString`; values starting with `CHANGE_ME` automatically use `MockDocumentExtractor`)
- `/arrenda/prod/auth/jwt-secret` (`SecureString`)
- `/arrenda/prod/billing/webhook-secret` (`SecureString`)
- `/arrenda/prod/internal/retention-secret` (`SecureString`)
