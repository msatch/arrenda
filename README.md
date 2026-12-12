# Arrendatario Express

Turn chaotic Chilean WhatsApp rental inquiries and messy applicant PDFs into a fraud-checked, landlord-ready **Ficha del Postulante** in 5 minutes.

> **Current Status:** All V1 phases (Phase 0 Foundation, Modules 1–5, and Phase 6 Billing, Ley 21.719 Retention & 3x Calculator) are implemented, verified, and deployed live on AWS (`arrenda-stack-prod`). See **[`docs/HANDOFF.md`](docs/HANDOFF.md)** for live endpoints and next-session operational tasks.

## Architecture & Stack Summary

- **Infrastructure as Code (`infra/`):** AWS CDK v2 (TypeScript) — **single production stack `arrenda-stack-prod`** composed of modular constructs under `infra/lib/constructs/` (`Network`, `Data`, `Storage`, `Backend`, `Frontend`). Every taggable AWS resource is tagged `"Name": "arrenda-stack-{resource_name}"` via explicit tags and `ResourceNameTagger` (`infra/lib/aspects/resource-name-tagger.ts`). Runs with ultra-low-cost defaults (`natGateways: 0`, `privateRds: false`, mandatory `rds.force_ssl=1` TLS) and supports opt-in `-c privateRds=true` for NAT + private VPC.
- **Backend (`backend/`):** Rust single Lambdalith (`arrenda-prod-api`, Axum + `lambda_http`, ARM64 `provided.al2023`) behind API Gateway HTTP API (v2) under `/api/v1/*`, plus scheduled EventBridge retention reconciliation (`04:00 UTC`). Deterministic Chilean financial & anti-fraud verification math in pure, unit-tested Rust (`backend/src/domain/chile/`) + Multimodal LLM Vision extraction (`Gemini` / `OpenAI` with offline mock fallback).
- **Frontend (`frontend/`):** React + TypeScript + Vite + Material UI SPA (FinTech/Legal-Tech design system with `Plus Jakarta Sans`, `Inter`, and `tabular-nums`) served via CloudFront + private S3 (OAC).
- **Databases & Storage:**
  - **RDS PostgreSQL 16** (`arrenda-prod-pg`, `db.t4g.micro`, Single-AZ, `rds.force_ssl=1`, password via SSM `SecureString` `SecretValue.ssmSecure` — zero Secrets Manager cost) with embedded SQLx startup migrations (`0001`–`0003`).
  - **DynamoDB** (`arrenda-prod-state`, `PAY_PER_REQUEST`, `pk`/`sk` + `GSI1` + `ttl` + PITR) for intake sessions, delegate links, extraction job state, billing webhook idempotency, PIN rate limits, and landlord share lookups.
  - **Private S3 Buckets** (`frontend-assets` with CloudFront OAC; `applicant-docs` with mandatory 30-day lifecycle deletion per Ley 21.719; `fichas` for Ficha deliverables and private broker branding logos).
- **Config & Secrets:** AWS SSM Parameter Store under `/arrenda/prod/*` (5 `SecureString` secrets seeded via `scripts/bootstrap-ssm.{sh,ps1}` before first `cdk deploy`; 8 non-secret `String` parameters owned automatically by CloudFormation).
- **CI/CD (`.github/`):** GitHub Actions with AWS OIDC (no static IAM keys), automatic pre-deploy RDS snapshots, ARM64 `cargo-lambda` cross-compilation, CDK deploy, S3 sync, and CloudFront invalidation.

## Project Structure

```text
arrenda/
├── backend/          # Rust Lambdalith (`arrenda-api`, Axum + SQLx + AWS SDK)
├── frontend/         # React + TypeScript + Vite + Material UI SPA
├── infra/            # AWS CDK v2 (TypeScript) — single stack `arrenda-stack-prod`
├── specs/            # SDD wire contracts (`00`) & module specifications (`01`–`06`)
├── docs/             # Architecture, CI/CD runbook & session handoff (`HANDOFF.md`)
├── scripts/          # SecureString-only AWS SSM bootstrap scripts (`.sh` / `.ps1`)
├── .github/          # GitHub Actions OIDC CI & production deployment workflows
├── FOUNDATION.md     # Product vision, Chilean domain rules, pricing & GTM playbook
├── TECHNICAL_ROADMAP.md
└── AGENTS.md         # Coding agent context pointers & invariants
```

## Documentation

- **[docs/HANDOFF.md](docs/HANDOFF.md)** — Live production inventory, current V1 completion snapshot, and next-session priorities.
- **[FOUNDATION.md](FOUNDATION.md)** — Product vision, target users, Chilean rental domain rules, V1 scope boundaries, pricing, and zero-network GTM playbook.
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — System diagram, Clean Architecture boundaries, Data Ownership Matrix, cost breakdown, and Ley 21.719 privacy architecture.
- **[TECHNICAL_ROADMAP.md](TECHNICAL_ROADMAP.md)** — Stack contract, canonical data model, and 6-phase delivery status.
- **[specs/README.md](specs/README.md)** — Canonical `/api/v1/*` wire contracts (`00-api-contracts.md`) and module acceptance criteria (`01`–`06`).
- **[docs/CICD.md](docs/CICD.md)** — GitHub Actions + AWS OIDC deployment pipeline and rollback runbook.
- **[AGENTS.md](AGENTS.md)** — Guardrails and context pointers for coding agents.

## Quickstart

### 1. Seed SSM `SecureString` Secrets (`prod`, one-time before initial CDK deploy)
```bash
# macOS / Linux / WSL
./scripts/bootstrap-ssm.sh -r us-east-1 --generate
```
```powershell
# Windows PowerShell
.\scripts\bootstrap-ssm.ps1 -Region us-east-1 -Generate
```

### 2. Backend (Rust)
```bash
cd backend
cargo fmt -- --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo run
```

### 3. Frontend (React + Vite + MUI)
```bash
cd frontend
pnpm install
pnpm typecheck
pnpm test
pnpm dev
```

### 4. Infrastructure (AWS CDK)
```bash
cd infra
npm ci
npm run build
npm test
npx cdk synth
npx cdk diff
```
