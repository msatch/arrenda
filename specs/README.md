# Arrendatario Express — Spec-Driven Development (SDD) Suite

> **Purpose:** Authoritative, testable V1 functional and technical specifications for **Arrendatario Express** (`arrenda`). Every backend handler, deterministic Rust rule, frontend screen, and automated test in Wave 2+ implements these specs directly.

---

## 1. Specification Index & Traceability Matrix

| Spec | Scope | Backend (`backend/`) | Frontend (`frontend/`) | Infra / Storage | Tests |
|---|---|---|---|---|---|
| [`00-api-contracts.md`](00-api-contracts.md) | Auth, REST `/api/v1/*`, DynamoDB keys, S3 keys/presigned URLs, LLM extraction JSON schemas | `src/http/`, `src/infrastructure/` | `src/api/`, `src/shared/types/domain.ts` | `arrenda-stack-{stage}` (RDS, DynamoDB, S3, SSM) | Contract & schema validation tests |
| [`01-module1-listing-funnel.md`](01-module1-listing-funnel.md) | Broker onboarding, branding, 30s property creation, URL prefill, `/p/:slug`, WhatsApp reply template | `brokers`, `properties` handlers & services | `/dashboard`, `/dashboard/properties/new` | S3 `fichas` / broker logo prefix | Unit + integration + UI tests |
| [`02-module2-applicant-intake.md`](02-module2-applicant-intake.md) | 60s pre-qual wizard, dynamic Chilean doc checklist, Ley 21.719 consent, private delegate links, presigned S3 upload, save & resume | `applications`, `participants`, `documents` handlers + DynamoDB sessions | `/p/:slug`, `/apply/:resumeToken`, `/delegate/:delegateToken` | S3 `applicant-docs` (30-day TTL), DynamoDB TTL | Pre-qual & upload flow tests |
| [`03-module3-extraction-verification.md`](03-module3-extraction-verification.md) | Instant upload sanity check, Multimodal LLM Vision extraction port (+ offline mock), deterministic Rust verification & anti-fraud engine | `src/domain/chile/`, `src/application/verification_service.rs`, LLM adapter | Status badges, inline sanity feedback | DynamoDB job state (`JOB#<docId>`) | Pure Rust unit tests + anonymized Chilean fixtures |
| [`04-module4-broker-triage.md`](04-module4-broker-triage.md) | Per-property pipeline board, 1-click missing-doc WhatsApp reminder, split-screen review + alert override/dismissal, side-by-side comparison | `applications` triage/compare endpoints, `verification_checks` override | `/dashboard/properties/:id` | Short-lived S3 presigned GET (5–15 min) | Triage & comparison tests |
| [`05-module5-ficha-landlord.md`](05-module5-ficha-landlord.md) | Branded 1-page printable/PDF *Ficha del Postulante*, optional renamed doc bundle, secure `/ficha/:shareToken` (PIN + expiry), 1-click landlord decision | `fichas` / `landlord_shares` handlers & PDF export | `/ficha/:shareToken`, print/PDF view | S3 `fichas` bucket, DynamoDB share lookup | PDF/print layout + PIN + decision tests |
| [`06-phase6-billing-privacy-launch.md`](06-phase6-billing-privacy-launch.md) | Plan gating & Chilean billing (Mercado Pago / Flow.cl webhooks), 30-day Ley 21.719 retention reconciliation, public `/calculadora` SEO lead-magnet | `billing` & `retention` handlers, 402 credit gating | `/dashboard/planes`, `/calculadora` | EventBridge daily cron, SSM `/arrenda/prod/billing/*` & `internal/*` | Webhook HMAC/idempotency, 402 gating, retention & calculator tests |

---

## 2. Project Invariants (Non-Negotiable Across All Specs)

1. **Chilean Spanish UI:** All user-facing copy, labels, WhatsApp templates, alerts, and PDFs use natural Chilean real-estate Spanish (`arriendo`, `gastos comunes`, `liquidación de sueldo`, `renta líquida`, `renta imponible`, `cotizaciones AFP`, `Carpeta Tributaria SII`, `complemento de renta`, `aval`, `UF`, `RUT`).
2. **Deterministic Financial & Anti-Fraud Math:** Rent-to-income ratios, RUT Modulo-11 validation, date freshness, AFP continuity, and **Liquidación ↔ AFP** cross-checks run exclusively in pure, unit-tested Rust (`backend/src/domain/`). LLMs are restricted strictly to unstructured document extraction and upload classification.
3. **Objective Verification Framing:** Automated checks are presented as verifiable signals (`pass` | `amber` | `red`) for broker judgment (e.g., *"Empleador en liquidación difiere de AFP"*), never as legal credit-bureau rejections.
4. **Privacy by Default (Ley 21.719):** All applicant files live in private S3 (`applicant-docs`) with `BlockPublicAccess.BLOCK_ALL`, served only via short-lived presigned URLs (5–15 min), scoped by `broker_id`, and automatically deleted after **30 days** via S3 Lifecycle rules.
5. **Single `prod` CDK Stack & Tagging:** All AWS resources live in one single production stack (`arrenda-stack-prod`) with `"Name": "arrenda-stack-{resource_name}"` tags and `/arrenda/prod/*` SSM parameters.

---

## 3. Strict V1 Scope Guardrails (Explicitly Out of Scope)

Do **not** design or implement any of the following in V1:
- Full Real Estate CRM or portal multiposting (PortalInmobiliario/TocToc/Yapo write sync).
- Direct Equifax / Dicom paid API reselling (applicants upload their own Dicom/Destácame/CMF PDFs).
- Lease contract drafting, e-signature, or notary workflows.
- Meta WhatsApp Business API automated chatbots (use 1-click shareable links + ready-to-paste WhatsApp templates).
- Monthly rent collection or accounting.
