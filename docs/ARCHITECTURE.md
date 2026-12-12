# Arrendatario Express — System Architecture

> **Scope:** Authoritative technical architecture for Arrendatario Express (`arrenda`). Complements [`FOUNDATION.md`](../FOUNDATION.md) (product scope & Chilean rental domain) and [`TECHNICAL_ROADMAP.md`](../TECHNICAL_ROADMAP.md) (phased delivery plan).

---

## 1. High-Level System Diagram

```mermaid
flowchart LR
    subgraph Clients["Clients (Mobile-First SPA)"]
        Broker["Broker (Corredor)"]
        Applicant["Applicant / Co-applicant / Aval"]
        Landlord["Property Owner (Propietario)"]
    end

    subgraph Edge["AWS Edge (CloudFront)"]
        CF["CloudFront Distribution<br/>(HTTPS / OAC)"]
    end

    subgraph Storage["Private S3 Buckets"]
        S3Web["s3://arrenda-prod-frontend-assets<br/>(React + Vite + MUI SPA)"]
        S3Docs["s3://arrenda-prod-applicant-docs<br/>(30-day Lifecycle Deletion)"]
        S3Fichas["s3://arrenda-prod-fichas<br/>(Generated Ficha PDFs)"]
    end

    subgraph Compute["Serverless Compute"]
        APIGW["API Gateway HTTP API (v2)<br/>/api/v1/*"]
        Lambda["Rust Lambdalith (arrenda-prod-api)<br/>Axum + lambda_http<br/>ARM64 provided.al2023"]
    end

    subgraph Data["Data & Configuration"]
        RDS[("RDS PostgreSQL 16<br/>arrenda-prod-pg (db.t4g.micro, SSL)<br/>Source-of-Truth Entities")]
        DDB[("DynamoDB<br/>arrenda-prod-state<br/>PAY_PER_REQUEST + GSI1 + TTL")]
        SSM["AWS SSM Parameter Store<br/>/arrenda/prod/*<br/>(Standard + SecureString)"]
    end

    subgraph External["External Services"]
        LLM["Multimodal LLM API<br/>(Extraction & Classification Only)"]
    end

    Broker & Applicant & Landlord -->|HTTPS| CF
    CF -->|"/* (SPA assets)"| S3Web
    CF -->|"/api/*"| APIGW
    APIGW --> Lambda

    Lambda -->|SQLx / TLS| RDS
    Lambda -->|AWS SDK| DDB
    Lambda -->|Presigned URLs| S3Docs
    Lambda -->|Read/Write PDFs| S3Fichas
    Lambda -->|Startup / Cached Config| SSM
    Lambda -->|Unstructured Extraction| LLM

    Applicant -.->|"Direct Upload (Short-Lived Presigned PUT)"| S3Docs
    Broker -.->|"Direct View (Short-Lived Presigned GET)"| S3Docs
    Landlord -.->|"Signed Download"| S3Fichas
```

---

## 2. Monorepo Layout

```text
arrenda/
├── backend/                  # Rust Lambdalith (`arrenda-api`, Axum + lambda_http, ARM64)
│   ├── src/
│   │   ├── domain/           # Pure domain models, Chilean RUT/CLP/UF & deterministic verification math
│   │   ├── application/      # Use-case services & ports (traits)
│   │   ├── infrastructure/   # PostgreSQL, DynamoDB, S3, SSM, and LLM adapters
│   │   └── http/             # Axum HTTP routers, DTOs, auth/tenant extractors (/api/v1/*)
│   └── Cargo.toml
├── frontend/                 # React + TypeScript + Vite + Material UI (FinTech/Legal-Tech theme)
├── infra/                    # AWS CDK v2 (TypeScript) — single stack `arrenda-stack-prod`
│   ├── bin/                  # CDK app entrypoint
│   └── lib/
│       ├── arrenda-stack.ts  # Single stack composing all modular constructs
│       ├── constructs/       # Network, Data, Storage, Backend, Frontend constructs
│       └── aspects/          # ResourceNameTagger (`Name: arrenda-stack-{resource_name}`)
├── specs/                    # SDD canonical API contracts (`00`) & module specs (`01`–`06`)
├── docs/
│   ├── ARCHITECTURE.md       # This document
│   ├── CICD.md               # GitHub Actions + AWS OIDC deployment pipeline
│   └── HANDOFF.md            # Live prod environment inventory & next-session priorities
├── scripts/
│   ├── bootstrap-ssm.ps1     # Windows PowerShell SSM parameter seeder
│   └── bootstrap-ssm.sh      # POSIX Bash SSM parameter seeder
├── .github/                  # GitHub Actions workflows (OIDC)
├── FOUNDATION.md             # Product vision, Chilean domain rules, V1 scope
├── TECHNICAL_ROADMAP.md      # Stack contract, canonical schema, 6-phase build plan
└── AGENTS.md                 # Coding agent invariants and guardrails
```

### Single CDK Stack & Construct Topology (`infra/`)

All AWS resources deploy in **one single production CDK stack** (`arrenda-stack-prod`) defined in `infra/lib/arrenda-stack.ts`, cleanly organized into 5 modular CDK Constructs under `infra/lib/constructs/`.

**Resource Tagging Standard:** Every taggable AWS resource carries `"Name": "arrenda-stack-{resource_name}"` (e.g., `arrenda-stack-vpc`, `arrenda-stack-postgres`, `arrenda-stack-state-table`, `arrenda-stack-applicant-docs`, `arrenda-stack-fichas`, `arrenda-stack-frontend-assets`, `arrenda-stack-api-lambda`, `arrenda-stack-http-api`, `arrenda-stack-cloudfront`), enforced via explicit resource tags and the `ResourceNameTagger` CDK Aspect (`infra/lib/aspects/resource-name-tagger.ts`), alongside `Project: arrenda` and `Stage: prod`.

| Construct (`infra/lib/constructs/`) | Primary Resources |
|---|---|
| `NetworkConstruct` | VPC, public/isolated subnets, Security Groups (`natGateways: 0` default to eliminate ~$32/mo idle cost; opt-in `-c privateRds=true` enables NAT + private VPC). |
| `DataConstruct` | RDS PostgreSQL 16 (`arrenda-prod-pg`, `db.t4g.micro`, Single-AZ, gp3 20 GB, `rds.force_ssl=1`, password from SSM SecureString `/arrenda/prod/db/password` via `SecretValue.ssmSecure` — zero Secrets Manager cost) + DynamoDB table `arrenda-prod-state` (`PAY_PER_REQUEST`, `PK`/`SK`, `GSI1`, TTL, PITR). |
| `StorageConstruct` | Private S3 buckets: `applicant-docs` (30-day lifecycle expiration) and `fichas` (generated PDFs). All with Block Public Access enabled. |
| `BackendConstruct` | Rust Lambda function (`arrenda-prod-api`, ARM64 `provided.al2023`), API Gateway HTTP API (v2), daily EventBridge retention reconciliation rule (`04:00 UTC`), least-privilege IAM roles, SSM parameter read permissions. |
| `FrontendConstruct` | Private `frontend-assets` S3 bucket (co-located with CloudFront so CDK attaches the OAC `AWS::S3::BucketPolicy` cleanly) + CloudFront distribution with OAC and `/api/*` cache-disabled behavior routed to API Gateway. |

---

## 3. Clean Architecture Boundaries

### Backend (`backend/` — Rust `arrenda-api`)
The backend is deployed as a **single Rust Lambdalith** behind API Gateway HTTP API (v2) to minimize cold starts, keep memory footprint low (~128–256 MB on ARM64), and avoid distributed microservice overhead.

- **HTTP / Presentation (`http/`):** Axum routers under `/api/v1/*` (`health`, `brokers`, `properties`, `applications`, `participants`, `documents`, `fichas`). Handles HTTP serialization, request validation, JWT auth extraction, and `broker_id` scoping.
- **Application (`application/`):** Orchestrates workflows (pre-qualification, presigned upload generation, extraction job dispatch, verification execution, Ficha generation). Depends only on domain types and repository/provider traits.
- **Domain (`domain/`):** Zero infrastructure dependencies. Contains:
  - Chilean domain primitives: RUT validation/formatting (`mod 11`), CLP/UF arithmetic.
  - **Deterministic financial & anti-fraud verification engine:** Rent-to-income ratio (average & minimum recent month, *complemento de renta*), **Liquidación ↔ AFP** Employer RUT & *Renta Imponible* cross-checks, identity consistency, document freshness, and employment tenure rules. 100% unit-tested in pure Rust; LLMs are never used for math or final verdicts.
- **Infrastructure (`infrastructure/`):** Concrete adapters for PostgreSQL (RDS), DynamoDB (`arrenda-{stage}-state`), S3 presigned URLs, SSM Parameter Store configuration loader, and Multimodal LLM extraction clients.

### Frontend (`frontend/` — React + TypeScript + Vite + MUI)
- Static SPA served via CloudFront + private S3 bucket (OAC).
- FinTech / Legal-Tech Material UI design system (`frontend/src/theme/index.ts`): deep navy (`#0F172A`), crisp white/slate surfaces (`#FFFFFF` / `#F8FAFC`), emerald primary actions (`#059669`), semantic traffic-light tokens (`pass` / `amber` / `red`), `Plus Jakarta Sans` + `Inter`, and `tabular-nums` on all financial figures.
- All API traffic (including private broker branding logo redirects under `/api/v1/public/branding/:broker_id/:filename`) flows through relative `/api/v1/*` paths on the same CloudFront origin, avoiding CORS complexity.

---

## 4. Data Ownership Matrix

| Store | Purpose & Access Pattern | Owned Entities / Keys | Retention & Lifecycle |
|---|---|---|---|
| **RDS PostgreSQL 16** | Relational source-of-truth, complex filtering, joins, broker dashboards, audit trail. | `brokers`, `properties`, `applications`, `participants`, `documents`, `extractions`, `verification_checks`, `landlord_shares` | Persistent (anonymized audit metadata retained after raw docs expire). |
| **DynamoDB (`arrenda-prod-state`)** | Single-table hot/ephemeral state (`PK`, `SK`, `GSI1PK`/`GSI1SK`, `ttl`). Sub-10ms key-value lookups. | Intake save-and-resume sessions, private delegate links (`co_applicant` / `aval`), async extraction job state, webhook idempotency (`WEBHOOK#<provider>#<event_id>`), rate-limit counters, landlord share token lookups. | Automatic expiration via DynamoDB TTL. |
| **S3 (`applicant-docs`)** | Private binary storage for sensitive Chilean PDFs/images (Cédula, Liquidaciones, AFP, SII, Dicom). | Raw uploaded files keyed by `{broker_id}/{application_id}/{participant_id}/{document_id}`. | **Mandatory 30-day S3 Lifecycle deletion** (Ley 21.719 compliance). |
| **S3 (`fichas`)** | Private storage for generated 1-page *Ficha del Postulante* PDFs and optional renamed bundles. | `{broker_id}/{application_id}/ficha-{share_id}.pdf` | Configurable expiration aligned with landlord share TTL. |
| **S3 (`web`)** | Static frontend SPA assets built by Vite. | `index.html`, `/assets/*` | Replaced on deploy + CloudFront invalidation. |
| **SSM Parameter Store** | Centralized runtime configuration & secrets under `/arrenda/prod/*`. | `db/*`, `storage/*`, `dynamodb/table-name`, `app/cloudfront-url`, `llm/api-key`, `auth/jwt-secret`, `billing/webhook-secret`, `internal/retention-secret` | Versioned in AWS SSM (Standard tier = free). |

### Canonical SSM Parameter Paths & Ownership
The single production environment (`prod`) reads 13 parameters under `/arrenda/prod/*`:
- **8 CloudFormation-owned `String` parameters** (created automatically by `arrenda-stack-prod`; never pre-create manually):
  - `/arrenda/prod/db/{host,port,name,username}`
  - `/arrenda/prod/storage/{docs-bucket,fichas-bucket}`
  - `/arrenda/prod/dynamodb/table-name`
  - `/arrenda/prod/app/cloudfront-url`
- **5 Pre-seeded `SecureString` secrets** (seeded via `scripts/bootstrap-ssm.{sh,ps1}` before the first `cdk deploy`):
  - `/arrenda/prod/db/password`
  - `/arrenda/prod/llm/api-key`
  - `/arrenda/prod/auth/jwt-secret`
  - `/arrenda/prod/billing/webhook-secret`
  - `/arrenda/prod/internal/retention-secret`
- **Optional Google OAuth 2.0 / OIDC `SecureString` parameters** (loaded automatically by `AppConfig` when present to enable *"Continuar con Google"*):
  - `/arrenda/prod/auth/google-client-id`
  - `/arrenda/prod/auth/google-client-secret`
  - `/arrenda/prod/auth/google-redirect-uri` *(optional override; defaults to `{cloudfront_url}/api/v1/auth/google/callback`)*

---

## 5. Networking & Cost Optimization (`prod` Ultra-Low-Cost Estimate)

The architecture is engineered for **solo-developer bootstrap economics** while remaining production-ready:

- **No NAT Gateway by default (`privateRds: false`, `natGateways: 0`):** A single AWS NAT Gateway costs ~$32/mo idle before data transfer. By default, `privateRds: false` places RDS in public subnets with mandatory TLS (`rds.force_ssl = 1`) and keeps Lambda outside the VPC so Lambda reaches RDS over TLS at **$0 networking cost**. For hardened private VPC networking, pass `-c privateRds=true` (enables `natGateways: 1`, moves RDS to `PRIVATE_ISOLATED` subnets, and attaches Lambda to VPC private subnets).
- **Zero Secrets Manager Cost:** RDS credentials use `SecretValue.ssmSecure('/arrenda/prod/db/password')` directly from SSM Parameter Store (Standard tier = $0/mo), seeded via `scripts/bootstrap-ssm.{ps1,sh}` before the first `cdk deploy`.
- **ARM64 Graviton Everywhere:** Both Lambda (`provided.al2023`, `arm64`) and RDS (`db.t4g.micro`) run on Graviton for ~20% lower cost and better price/performance.
- **Pay-Per-Request Serverless:** API Gateway HTTP API (v2), Lambda, DynamoDB `PAY_PER_REQUEST`, S3, CloudFront, and SSM Standard tier all scale to **$0** when idle.

### Estimated Monthly Cost (USD — Single `prod` MVP)

| Service | Configuration | Est. Monthly Cost (USD) |
|---|---|---|
| **RDS PostgreSQL 16** | `db.t4g.micro`, Single-AZ, 20 GB `gp3` (AWS Free Tier eligible first 12 mo) | $0 (Free Tier) / ~$14–16 post-Free Tier |
| **AWS Lambda (Rust ARM64)** | 256 MB, <1M requests/mo | ~$0.00 (Free Tier) |
| **API Gateway HTTP API (v2)** | <1M requests/mo | ~$0.00–$1.00 |
| **DynamoDB** | `PAY_PER_REQUEST`, low MVP volume | ~$0.00–$0.50 |
| **S3 + CloudFront** | <10 GB storage, <100 GB transfer | ~$0.00–$1.00 |
| **SSM Parameter Store** | Standard tier + SecureString | $0.00 |
| **NAT Gateway** | Omitted by default (`privateRds: false`) | $0.00 *(saves ~$32/mo)* |
| **Total AWS Infra** | | **~$1–$3/mo (Year 1) · ~$16–$20/mo (Post-Free Tier)** |

*(Excludes variable Multimodal LLM API token usage, which scales strictly per evaluated applicant.)*

---

## 6. Security & Ley 21.719 Privacy Architecture

Chile's **Ley 21.719** (Personal Data Protection) and applicant trust are first-class architectural invariants:

1. **Private Storage by Default:** All S3 buckets enforce `BlockPublicAccess.BLOCK_ALL`. Static frontend assets are served exclusively via CloudFront Origin Access Control (OAC). Applicant documents are never public and are accessed strictly through **short-lived presigned URLs** (e.g., 5–15 minutes).
2. **Automated 30-Day Data Retention:** The `applicant-docs` S3 bucket enforces an infrastructure-level **30-day S3 Lifecycle expiration rule** so raw IDs, paystubs, AFP certificates, and Dicom PDFs are automatically purged without relying solely on application cron jobs.
3. **Tenant Isolation (`broker_id`):** Every relational query and S3 object prefix is scoped by `broker_id` derived from verified JWT claims.
4. **Transport & Storage Encryption:** TLS 1.2+ enforced on CloudFront, API Gateway, and RDS PostgreSQL (`rds.force_ssl = 1`). S3 and RDS volumes encrypted at rest with AWS-managed KMS keys.
5. **Secrets & Zero Static CI Credentials:** Secrets live exclusively in SSM `SecureString` parameters—never committed to Git. GitHub Actions authenticates to AWS via **OIDC** (short-lived STS tokens, no long-lived IAM access keys).
6. **Objective Verification Framing:** Automated checks output verifiable signals (`pass` / `amber` / `red`) for broker review rather than automated credit-bureau rejections.

---

## 7. Local Development Workflow

### Prerequisites
- **Rust** (stable toolchain) + `cargo-lambda` (for ARM64 Lambda cross-compilation)
- **Node.js 20+** with `pnpm` (for `frontend/`) and `npm` (for `infra/` CDK)
- **AWS CLI v2** configured with a profile for your target account
- **PostgreSQL 16** (local or Docker) for local backend development

### Common Commands
```bash
# 1. Seed SSM parameters for prod (interactive/env-driven, no hardcoded secrets)
./scripts/bootstrap-ssm.sh -r us-east-1
# Windows PowerShell:
# .\scripts\bootstrap-ssm.ps1 -Region us-east-1

# 2. Run Rust backend locally
cd backend
cargo test
cargo run

# 3. Run React + Vite + MUI frontend locally
cd frontend
pnpm install
pnpm dev

# 4. Synthesize / diff / deploy AWS CDK infrastructure
cd infra
npm install
npx cdk synth
npx cdk diff
```
