# Arrendatario Express — Backend (`arrenda-api`)

Clean-architecture Rust 2021 single Lambdalith API (`axum` + `lambda_http`) for **Arrendatario Express**.

## Architecture (Hexagonal / Clean Layers)

```text
backend/
├── Cargo.toml
├── Dockerfile.build            # ARM64 (aarch64-unknown-linux-musl) Lambda builder
├── migrations/
│   └── 0001_initial_schema.sql # Canonical 8-table PostgreSQL schema
└── src/
    ├── lib.rs                  # Library root (importable by unit/integration tests)
    ├── main.rs                 # Dual-mode entrypoint (AWS Lambda or local HTTP :8080)
    ├── domain/                 # PURE Rust (zero AWS, Axum, or SQLx dependencies)
    │   ├── entities.rs         # Broker, Property, Application, Participant, Document, etc.
    │   ├── ports.rs            # Repository & service traits
    │   ├── error.rs            # DomainError (thiserror)
    │   └── chile/              # Deterministic Chilean financial & anti-fraud math
    │       ├── rut.rs          # RUT parser, formatter (12.345.678-K), Modulo-11 validator
    │       ├── income.rs       # Rent-to-income ratio (CLP/UF, GC, complemento de renta)
    │       └── verification.rs # Liquidación ↔ AFP cross-check, freshness, continuity
    ├── application/            # Use-cases depending only on domain::ports
    │   ├── health_service.rs
    │   ├── property_service.rs
    │   └── verification_service.rs
    ├── infrastructure/         # Concrete adapters
    │   ├── config.rs           # Env + AWS SSM Parameter Store (/arrenda/{stage}/*)
    │   ├── postgres/           # SQLx PgPool + migrations + repository implementations
    │   ├── dynamodb/           # Single-table arrenda-{stage}-state session/draft store
    │   └── s3/                 # Short-lived presigned PUT/GET URLs (private buckets)
    └── http/                   # Axum presentation layer
        ├── router.rs           # /api/v1/* routes
        ├── state.rs            # AppState DI container
        └── error.rs            # ApiError -> structured JSON HTTP responses
```

## Local Development (Native Rust)

```bash
cd backend

# Run all unit tests (including Chilean RUT, income, and verification engine tests)
cargo test

# Run clippy & formatting checks
cargo fmt --check
cargo clippy --all-targets -- -D warnings

# Run local HTTP server on http://127.0.0.1:8080 (no AWS_LAMBDA_RUNTIME_API set)
RUST_LOG=info,arrenda_api=debug cargo run --bin arrenda-api

# Check health endpoint
curl http://127.0.0.1:8080/api/v1/health
```

## Docker Build & Test (No Local Rust Required)

### Run unit tests inside Docker
```bash
docker run --rm -v "${PWD}/backend:/workspace" -w /workspace \
  ghcr.io/cargo-lambda/cargo-lambda:latest \
  cargo test
```

### Build ARM64 Lambda `bootstrap` binary
```bash
# Produces backend/target/lambda/arrenda-api/bootstrap
docker build -f backend/Dockerfile.build \
  --target export \
  --output type=local,dest=backend/target/lambda/arrenda-api \
  backend
```

## Runtime Configuration

When `AWS_LAMBDA_RUNTIME_API` is set (AWS Lambda), the binary boots `lambda_http::run(app)`.
Otherwise, it binds a local `axum::serve` HTTP server on `127.0.0.1:8080` (configurable via `PORT`).

Configuration is loaded from environment variables first, with optional fallback to AWS SSM Parameter Store under `/arrenda/{STAGE}/*`:
- `/arrenda/{stage}/db/{host,port,name,username,password}`
- `/arrenda/{stage}/storage/{docs-bucket,fichas-bucket}`
- `/arrenda/{stage}/dynamodb/table-name`
- `/arrenda/{stage}/app/cloudfront-url`
- `/arrenda/{stage}/llm/api-key`
- `/arrenda/{stage}/auth/jwt-secret`
