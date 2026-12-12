# Arrendatario Express — Technical Roadmap & Agent Workstreams

> **Companion to:** [`FOUNDATION.md`](FOUNDATION.md) (source of truth for product scope, UX, and non-goals) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (system diagrams, data ownership, and cost model).  
> **Goal:** Ultra-low-cost, solo-dev AWS Serverless architecture split into strict module contracts so multiple coding agents can implement phases independently without colliding.

---

## 1. Target Stack (Ultra-Low-Cost AWS Serverless, Chile-Ready)

| Layer | Choice | Why |
|---|---|---|
| **IaC & Ops** | AWS CDK v2 (TypeScript, `infra/`) + AWS CLI | Reproducible single production stack (`arrenda-stack-prod`) composed of modular constructs (`Network`, `Data`, `Storage`, `Backend`, `Frontend`) with `"Name": "arrenda-stack-{resource_name}"` tagging and zero click-ops. |
| **Backend API** | Rust Single Lambdalith (`backend/`, crate `arrenda-api`, `arrenda-prod-api`, Axum + `lambda_http`, ARM64 `provided.al2023`) behind API Gateway HTTP API (v2) | Sub-100ms cold starts, minimal RAM cost, strong type safety, and single-binary deployment under `/api/v1/*`. |
| **Frontend SPA** | React + TypeScript + Vite + Material UI (`frontend/`) | Fast, mobile-first SPA served via CloudFront + private S3 (OAC) with a Stripe/Fintoc/Linear-inspired FinTech/Legal-Tech MUI design system (`Plus Jakarta Sans`, `Inter`, `tabular-nums`). |
| **Relational DB** | RDS PostgreSQL 16 (`arrenda-prod-pg`, `db.t4g.micro`, Single-AZ, gp3 20 GB, `rds.force_ssl=1`, `natGateways: 0` default, opt-in `-c privateRds=true`) | Cheapest managed Postgres for relational source-of-truth entities and broker dashboards. |
| **Hot / Ephemeral State** | DynamoDB (`arrenda-prod-state`, `PAY_PER_REQUEST`, `PK`/`SK` + `GSI1` + TTL + PITR) | Zero-idle-cost storage for intake sessions, private delegate links, async extraction job state, webhook idempotency, rate limits, and landlord share lookups. |
| **File Storage & CDN** | Private S3 buckets (`frontend-assets`, `applicant-docs`, `fichas`) + CloudFront (OAC + `/api/*` routing) | Short-lived presigned URLs for sensitive IDs/paystubs + mandatory **30-day S3 lifecycle deletion** on `applicant-docs` (Ley 21.719). |
| **Config & Secrets** | AWS SSM Parameter Store (`/arrenda/prod/*`) | Standard tier is free; `SecureString` for DB password, LLM API key, JWT secret, billing webhook secret, and internal retention secret. |
| **Document Extraction** | Multimodal LLM Vision / Structured Outputs (JSON Schema) | Handles varied Chilean PDF/photo layouts (liquidaciones, AFP, SII, Dicom) with strict schema validation. |
| **Verification Math** | Pure deterministic Rust engine (`backend/src/domain/`) | Zero LLM math for income ratios, RUT checks, or Liquidación ↔ AFP cross-verification; 100% unit-tested. |
| **PDF Generation** | Rust PDF generator or headless HTML-to-PDF worker | Pixel-sharp, printable 1-page *Ficha del Postulante* with broker branding stored in S3 `fichas`. |
| **Billing (Chile)** | Mercado Pago Subscriptions / Flow.cl | Native CLP / UF recurring payments & prepaid credit packs. |
| **CI/CD** | GitHub Actions with AWS OIDC (`.github/`, [`docs/CICD.md`](docs/CICD.md)) | Zero static AWS keys; automated lint, test, ARM64 build, and CDK deploy. |

---

## 2. Core Data Model (Phase 0 Contract)

### 2.1 RDS PostgreSQL 16 (Canonical Source-of-Truth Tables)
All backend queries enforce `broker_id` tenant isolation across these 8 canonical tables:

- `brokers`: `id`, `user_id`, `full_name`, `agency_name`, `whatsapp_phone`, `logo_url`, `plan_tier`, `credits_remaining`, `created_at`
- `properties`: `id`, `broker_id`, `slug`, `source_url`, `title`, `comuna`, `rent_amount`, `rent_currency` (`CLP` | `UF`), `common_expenses_clp`, `pets_allowed`, `available_from`, `rules_json` (`income_multiplier`, `include_gc`, `allow_co_applicant`, `aval_policy`, `min_tenure_months`, `required_docs`), `status`
- `applications`: `id`, `property_id`, `broker_id`, `status` (`prequalifying` | `incomplete_docs` | `ready_for_review` | `sent_to_landlord` | `approved` | `rejected`), `prequal_passed`, `prequal_answers_json`, `resume_token`, `consent_accepted_at`, `broker_notes`, `created_at`
- `participants`: `id`, `application_id`, `role` (`primary` | `co_applicant` | `aval`), `employment_type` (`dependent` | `independent` | `mixed`), `full_name`, `rut`, `email`, `whatsapp_phone`, `declared_income_clp`, `delegate_token`
- `documents`: `id`, `participant_id`, `doc_type` (`cedula` | `liquidacion` | `afp_12m` | `contrato` | `carpeta_sii` | `f22` | `boletas` | `f29` | `dicom_cmf`), `storage_path`, `mime_type`, `upload_status` (`uploaded` | `processing` | `valid` | `rejected_unreadable` | `wrong_type`), `rejection_reason`, `uploaded_at`, `expires_at`
- `extractions`: `id`, `document_id`, `schema_version`, `raw_json`, `confidence`, `extracted_at`
- `verification_checks`: `id`, `application_id`, `check_code`, `severity` (`pass` | `amber` | `red`), `title`, `detail`, `broker_override_note`, `broker_dismissed`, `computed_at`
- `landlord_shares`: `id`, `application_id`, `share_token`, `pin_hash`, `include_raw_docs`, `expires_at`, `landlord_decision` (`pending` | `approved` | `more_info` | `rejected`), `landlord_comment`, `decided_at`

### 2.2 DynamoDB (`arrenda-prod-state`)
Single-table design (`PK`, `SK`, `GSI1PK`, `GSI1SK`, `ttl`) for hot/ephemeral operational state:
- Applicant save-and-resume sessions (`SESSION#<resumeToken>`)
- Private delegate invite lookups (`DELEGATE#<delegateToken>`)
- Async document extraction job status (`JOB#<documentId>`)
- Landlord share token & PIN rate-limit lookups (`SHARE#<shareToken>`, `RATELIMIT#<key>`)

### 2.3 Canonical API Prefix
All endpoints live under `/api/v1/*`:
- `GET /api/v1/health`
- `/api/v1/brokers`, `/api/v1/properties`, `/api/v1/applications`, `/api/v1/participants`, `/api/v1/documents`, `/api/v1/fichas`

---

## 3. Phased Multi-Agent Build Plan

### Phase 0 — Project Foundation & Shared Contracts ✅ *(Completed & Live in `prod`)*
**Deliverables:**
- AWS CDK v2 TypeScript single production stack (`arrenda-stack-prod`) with modular constructs (`Network`, `Data`, `Storage`, `Backend`, `Frontend`), `"Name": "arrenda-stack-{resource_name}"` tagging Aspect, and SSM bootstrap scripts (`scripts/bootstrap-ssm.{ps1,sh}`).
- Rust `arrenda-api` Clean Architecture scaffold (`Axum` + `lambda_http`) with `/api/v1/*` routes, SQL migrations for all 8 RDS tables, and Chilean domain primitives (RUT `mod 11` validator/formatter, CLP/UF arithmetic).
- React + TypeScript + Vite + Material UI neutral/token-ready SPA scaffold.
- GitHub Actions OIDC CI/CD workflows.
- **Done when:** `cdk synth` passes, Rust `cargo test` passes, frontend builds cleanly, and SSM contracts align across all stacks.

### Phase 1 — Broker Onboarding & 30-Second Property Funnel ✅ *(Completed & Live in `prod`)*
**Scope:** Broker-authenticated views under `/dashboard` and `/api/v1/brokers`, `/api/v1/properties`.
- Auth flow (JWT) + broker branding profile (logo upload to S3, agency name, WhatsApp number).
- Create/edit rental listing form with Chilean defaults (`3x`, *complemento*, *aval*, doc presets) + optional URL metadata prefill.
- Unique public link generator (`/p/[slug]`) + 1-click customizable WhatsApp reply templates.
- **Done when:** A broker can sign up, create a property in <30s, and copy a working application link + WhatsApp message.

### Phase 2 — Mobile-First Applicant & Delegate Intake Portal ✅ *(Completed & Live in `prod`)*
**Scope:** Public mobile-first routes under `/p/[slug]`, `/apply/[resumeToken]`, and `/delegate/[delegateToken]`.
- 60-second pre-qualification wizard with instant soft-filtering against `properties.rules_json`.
- Dynamic Chilean document checklist by `employment_type` (*Dependiente / Independiente / Extranjero*) with download help tooltips and explicit Ley 21.719 consent notice.
- Private delegate invite links (backed by DynamoDB TTL) so *Co-postulante* and *Aval* upload directly without exposing files.
- Direct-to-S3 short-lived presigned uploads (PDF + mobile camera) with progress tracking and save-and-resume.
- **Done when:** An applicant + *aval* can complete an entire application on a mobile viewport and resume cleanly across reloads.

### Phase 3 — Document Extraction & Deterministic Cross-Verification ✅ *(Completed & Live in `prod`)*
**Scope:** Async processing in `backend/` and DynamoDB job state tracking.
- Instant sanity classifier on upload (readability + document type check + missing month detection).
- Strict-schema LLM Vision extractors for: `cedula`, `liquidacion`, `afp_12m`, `carpeta_sii` / `f22` / `boletas`, and `dicom_cmf`.
- Pure Rust deterministic rules engine (`backend/src/domain/`):
  - Exact rent-to-income ratio (average & lowest recent month, including *complemento de renta*).
  - **Liquidación ↔ AFP** Employer RUT & *Renta Imponible* cross-check.
  - Identity RUT & full-name consistency across all uploaded documents.
  - Document freshness (>30–45 days), employment tenure/gaps, and PDF metadata tampering heuristics.
- Anonymized synthetic test fixtures covering clean, inconsistent, and tampered Chilean cases.
- **Done when:** All deterministic Rust rules pass unit tests and synthetic Chilean sample PDFs produce accurate structured extractions + alerts.

### Phase 4 — Broker Triage Dashboard & Side-by-Side Comparison ✅ *(Completed & Live in `prod`)*
**Scope:** Broker review routes under `/dashboard/properties/[id]`.
- Pipeline board (`Pre-calificando` → `Docs Incompletos` → `Listo para Revisar` → `Enviado` → `Aprobado / Descartado`).
- Split-screen verification view: original PDF/image viewer (via short-lived S3 presigned URL) alongside extracted values + broker override/dismissal notes.
- 1-click **"Recordar documentos faltantes por WhatsApp"** message builder listing only pending files.
- Side-by-side multi-candidate comparison table.
- **Done when:** A broker can triage 5 applicants, dismiss a justified amber alert with a note, and compare top 2 candidates side by side.

### Phase 5 — Branded "Ficha del Postulante" & Landlord Portal ✅ *(Completed & Live in `prod`)*
**Scope:** PDF generator + public shareable landlord view under `/ficha/[shareToken]` and `/api/v1/fichas`.
- High-craft 1-page printable **Ficha del Postulante** PDF stored in S3 `fichas` (broker logo, verdict banner, financial breakdown, verification checks, broker commentary, optional subtle watermark on free/starter tiers).
- Optional neatly renamed ZIP/merged-PDF backup bundle toggle.
- Mobile-friendly landlord web view (optional PIN, auto-expiry via DynamoDB + RDS) with 1-click **"Aprobar / Pedir más info / Descartar"** buttons that notify the broker.
- **Done when:** Generated PDF prints cleanly on 1 page with zero layout breaks, and landlord actions update application status + notify the broker.

### Phase 6 — Billing, Privacy Auto-Cleanup & Launch Polish ✅ *(Completed & Live in `prod`)*
**Scope:** Monetization, compliance hygiene, and acquisition assets.
- Plan gating (3 free full evaluations → Independiente / Pro / Prepago credits via Mercado Pago or Flow.cl webhooks).
- Verify S3 30-day lifecycle deletion on `applicant-docs` + scheduled metadata reconciliation job preserving anonymized audit trails.
- Public SEO lead-magnet page: *"Calculadora 3x Arriendo Chile (CLP/UF) + Checklist de Documentos"*.
- **Done when:** End-to-end payment webhook unlocks credits, 30-day retention policy is verified end-to-end, and Lighthouse mobile score ≥ 90 on applicant/landlord routes.

---

## 4. Parallel Execution Map

- **Sequential first:** Phase 0 (locks CDK stacks, SSM contracts, Rust domain & DB schema, and SPA scaffold).
- **Parallelizable right after Phase 0:** Phase 1 (Broker Core) + Phase 2 (Applicant Portal) + Phase 3 (Extraction & Verification Engine).
- **Parallelizable after Phases 1–3:** Phase 4 (Broker Review UX) + Phase 5 (Ficha PDF & Landlord Portal).
- **Final pass:** Phase 6 (Billing, Privacy Cleanup & Launch).

---

## 5. Post-V1 Operational Handoff

All 6 phases above are implemented, contract-verified across Rust and React/TypeScript, and deployed on `arrenda-stack-prod`. For live AWS endpoints, production SSM LLM key activation, hosted payment gateway credentials, custom `.cl` domain setup, and next-session priorities, see **[`docs/HANDOFF.md`](docs/HANDOFF.md)**.
