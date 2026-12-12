# Arrendatario Express

Turn chaotic Chilean WhatsApp rental inquiries and messy applicant PDFs into a fraud-checked, landlord-ready **Ficha del Postulante** in 5 minutes.

## Architecture & Stack Summary

- **Infrastructure as Code (`infra/`):** AWS CDK v2 (TypeScript) — **single production stack `arrenda-stack-prod`** composed of modular constructs under `infra/lib/constructs/` (`Network`, `Data`, `Storage`, `Backend`, `Frontend`). Every taggable AWS resource is tagged `"Name": "arrenda-stack-{resource_name}"` via explicit tags and a CDK Aspect (`infra/lib/aspects/resource-name-tagger.ts`). Runs with ultra-low-cost defaults (`natGateways: 0`, `privateRds: false`, mandatory `rds.force_ssl=1` TLS) and supports opt-in `-c privateRds=true` for NAT + private VPC.
- **Backend (`backend/`):** Rust single Lambdalith (`arrenda-prod-api`, Axum + `lambda_http`, ARM64 `provided.al2023`) behind API Gateway HTTP API (v2) under `/api/v1/*`. Deterministic Chilean financial & anti-fraud verification math in pure, unit-tested Rust.
- **Frontend (`frontend/`):** React + TypeScript + Vite + Material UI SPA served via CloudFront + private S3 (OAC).
- **Databases & Storage:**
  - **RDS PostgreSQL 16** (`arrenda-prod-pg`, `db.t4g.micro`, Single-AZ, `rds.force_ssl=1`, password via SSM SecureString `SecretValue.ssmSecure` — zero Secrets Manager cost) for relational source-of-truth entities.
  - **DynamoDB** (`arrenda-prod-state`, `PAY_PER_REQUEST`, `PK`/`SK` + `GSI1` + TTL + PITR) for hot/ephemeral intake sessions, delegate links, extraction job state, webhook idempotency, rate limits, and landlord share lookups.
  - **Private S3 Buckets** (`frontend-assets` in `FrontendConstruct` with CloudFront OAC; `applicant-docs` with mandatory 30-day lifecycle deletion per Ley 21.719 and `fichas` in `StorageConstruct`).
- **Config & Secrets:** AWS SSM Parameter Store under `/arrenda/prod/*` (Standard tier + `SecureString`, seeded via `scripts/bootstrap-ssm.{ps1,sh}` before first `cdk deploy`).
- **CI/CD (`.github/`):** GitHub Actions with AWS OIDC (no static IAM keys).

## Project Structure

```text
arrenda/
├── backend/          # Rust Lambdalith (`arrenda-api`)
├── frontend/         # React + TypeScript + Vite + Material UI SPA
├── infra/            # AWS CDK v2 (TypeScript)
├── docs/             # Architecture & CI/CD documentation
├── scripts/          # Parameterized AWS CLI operational scripts (SSM bootstrap)
├── .github/          # GitHub Actions OIDC workflows
├── FOUNDATION.md     # Product vision, Chilean domain rules, V1 scope
├── TECHNICAL_ROADMAP.md
└── AGENTS.md         # Agent invariants & guardrails
```

## Documentation

- **[FOUNDATION.md](FOUNDATION.md)** — Product vision, target users, Chilean rental domain rules, V1 scope boundaries, pricing, and zero-network GTM playbook.
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — System diagram, Clean Architecture boundaries, Data Ownership Matrix, cost optimization breakdown, and Ley 21.719 security architecture.
- **[TECHNICAL_ROADMAP.md](TECHNICAL_ROADMAP.md)** — Stack contract, canonical data model, and 6-phase multi-agent build plan.
- **[docs/CICD.md](docs/CICD.md)** — GitHub Actions + AWS OIDC deployment pipeline.
- **[AGENTS.md](AGENTS.md)** — Guardrails and context pointers for coding agents.

## Quickstart

### 1. Seed SSM Parameters (`prod`)
```powershell
# Windows PowerShell
.\scripts\bootstrap-ssm.ps1 -Region us-east-1
```
```bash
# macOS / Linux / Git Bash
./scripts/bootstrap-ssm.sh -r us-east-1
```

### 2. Backend (Rust)
```bash
cd backend
cargo test
cargo run
```

### 3. Frontend (React + Vite + MUI)
```bash
cd frontend
pnpm install
pnpm dev
```

### 4. Infrastructure (AWS CDK)
```bash
cd infra
npm install
npx cdk synth
npx cdk diff
```
