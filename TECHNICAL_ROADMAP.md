# Arrendatario Express — Technical Roadmap & Agent Workstreams

> **Companion to:** [`FOUNDATION.md`](FOUNDATION.md) (source of truth for product scope, UX, and non-goals).  
> **Goal:** Clean, solo-dev architecture split into strict module contracts so multiple coding agents can implement phases independently without colliding.

---

## 1. Recommended Stack (Solo-Dev, Low-Ops, Chile-Ready)

| Layer | Choice | Why |
|---|---|---|
| **Web App & API** | Next.js (App Router) + TypeScript | Single repo for broker dashboard, mobile applicant portal, landlord view, and API routes. |
| **UI System** | Tailwind CSS + shadcn/ui | Fast Stripe/Fintoc-style surfaces, mobile-first forms, crisp tabular numerals. |
| **Database & Auth** | Supabase (Postgres + Auth + RLS) | Instant broker auth, row-level tenant isolation, and signed private file storage. |
| **File Storage** | Supabase Storage (private buckets) | Short-lived signed URLs for sensitive IDs/paystubs + automated 30-day deletion policy. |
| **Document Extraction** | Multimodal LLM Vision / Structured Outputs (JSON Schema) | Handles varied Chilean PDF/photo layouts (liquidaciones, AFP, SII, Dicom) with strict Zod validation. |
| **Verification Math** | Pure deterministic TypeScript engine | Zero LLM math for income ratios, RUT checks, or Liquidación ↔ AFP cross-verification; 100% unit-tested. |
| **PDF Generation** | React-PDF (`@react-pdf/renderer`) or Playwright HTML-to-PDF | Pixel-sharp, printable 1-page *Ficha del Postulante* with broker branding. |
| **Billing (Chile)** | Mercado Pago Subscriptions / Flow.cl | Native CLP / UF recurring payments & prepaid credit packs. |
| **Background Jobs** | Trigger.dev / Inngest / Supabase Edge Functions | Async PDF extraction pipeline + scheduled 30-day raw-file cleanup job. |

---

## 2. Core Data Model (Phase 0 Contract)

All agents code against these canonical tables (enforcing `broker_id` RLS everywhere):

- `brokers`: `id`, `user_id`, `full_name`, `agency_name`, `whatsapp_phone`, `logo_url`, `plan_tier`, `credits_remaining`, `created_at`
- `properties`: `id`, `broker_id`, `slug`, `source_url`, `title`, `comuna`, `rent_amount`, `rent_currency` (`CLP` | `UF`), `common_expenses_clp`, `pets_allowed`, `available_from`, `rules_json` (`income_multiplier`, `include_gc`, `allow_co_applicant`, `aval_policy`, `min_tenure_months`, `required_docs`), `status`
- `applications`: `id`, `property_id`, `broker_id`, `status` (`prequalifying` | `incomplete_docs` | `ready_for_review` | `sent_to_landlord` | `approved` | `rejected`), `prequal_passed`, `prequal_answers_json`, `resume_token`, `consent_accepted_at`, `broker_notes`, `created_at`
- `participants`: `id`, `application_id`, `role` (`primary` | `co_applicant` | `aval`), `employment_type` (`dependent` | `independent` | `mixed`), `full_name`, `rut`, `email`, `whatsapp_phone`, `declared_income_clp`, `delegate_token`
- `documents`: `id`, `participant_id`, `doc_type` (`cedula` | `liquidacion` | `afp_12m` | `contrato` | `carpeta_sii` | `f22` | `boletas` | `f29` | `dicom_cmf`), `storage_path`, `mime_type`, `upload_status` (`uploaded` | `processing` | `valid` | `rejected_unreadable` | `wrong_type`), `rejection_reason`, `uploaded_at`, `expires_at`
- `extractions`: `id`, `document_id`, `schema_version`, `raw_json`, `confidence`, `extracted_at`
- `verification_checks`: `id`, `application_id`, `check_code`, `severity` (`pass` | `amber` | `red`), `title`, `detail`, `broker_override_note`, `broker_dismissed`, `computed_at`
- `landlord_shares`: `id`, `application_id`, `share_token`, `pin_hash`, `include_raw_docs`, `expires_at`, `landlord_decision` (`pending` | `approved` | `more_info` | `rejected`), `landlord_comment`, `decided_at`

---

## 3. Phased Multi-Agent Build Plan

### Phase 0 — Project Foundation & Shared Contracts *(Lead / Setup Agent)*
**Deliverables:**
- Next.js + TypeScript + Tailwind/shadcn + Supabase project scaffold with `.env.example`.
- SQL migrations + RLS policies for all 8 core tables + private `applicant-docs` bucket.
- Shared domain package (`src/lib/chile/`): RUT validator/formatter (`mod 11`), CLP & UF formatter/fetcher, Zod schemas for every document extraction and verification result.
- **Done when:** Migrations run cleanly, RLS tests pass, and all TypeScript types compile with `strict: true`.

### Phase 1 — Broker Onboarding & 30-Second Property Funnel *(Agent A — Broker Core)*
**Scope:** Broker-authenticated pages under `/dashboard`.
- Auth flow + broker branding profile (logo upload, agency name, WhatsApp number).
- Create/edit rental listing form with Chilean defaults (`3x`, *complemento*, *aval*, doc presets) + optional URL metadata prefill.
- Unique public link generator (`/p/[slug]`) + 1-click customizable WhatsApp reply templates.
- **Done when:** A broker can sign up, create a property in <30s, and copy a working application link + WhatsApp message.

### Phase 2 — Mobile-First Applicant & Delegate Intake Portal *(Agent B — Intake Flow)*
**Scope:** Public mobile-first routes under `/p/[slug]`, `/apply/[resumeToken]`, and `/delegate/[delegateToken]`.
- 60-second pre-qualification wizard with instant soft-filtering against `properties.rules_json`.
- Dynamic Chilean document checklist by `employment_type` (*Dependiente / Independiente / Extranjero*) with download help tooltips and explicit Ley 21.719 consent notice.
- Private delegate invite links so *Co-postulante* and *Aval* upload directly without exposing files.
- Direct-to-Supabase signed uploads (PDF + mobile camera) with progress tracking and save-and-resume.
- **Done when:** An applicant + *aval* can complete an entire application on a mobile viewport and resume cleanly across reloads.

### Phase 3 — Document Extraction & Deterministic Cross-Verification *(Agent C — Verification Pipeline)*
**Scope:** Async processing under `src/lib/verification/` and background job handlers.
- Instant sanity classifier on upload (readability + document type check + missing month detection).
- Strict-schema LLM Vision extractors for: `cedula`, `liquidacion`, `afp_12m`, `carpeta_sii` / `f22` / `boletas`, and `dicom_cmf`.
- Pure TypeScript deterministic rules engine (`runVerificationChecks(application)`):
  - Exact rent-to-income ratio (average & lowest recent month, including *complemento de renta*).
  - **Liquidación ↔ AFP** Employer RUT & *Renta Imponible* cross-check.
  - Identity RUT & full-name consistency across all uploaded documents.
  - Document freshness (>30–45 days), employment tenure/gaps, and PDF metadata tampering heuristics.
- Anonymized synthetic test fixtures covering clean, inconsistent, and tampered Chilean cases.
- **Done when:** All deterministic rules pass unit tests and synthetic Chilean sample PDFs produce accurate structured extractions + alerts.

### Phase 4 — Broker Triage Dashboard & Side-by-Side Comparison *(Agent D — Review UX)*
**Scope:** Broker review routes under `/dashboard/properties/[id]`.
- Pipeline board (`Pre-calificando` → `Docs Incompletos` → `Listo para Revisar` → `Enviado` → `Aprobado / Descartado`).
- Split-screen verification view: original PDF/image viewer alongside extracted values + broker override/dismissal notes.
- 1-click **"Recordar documentos faltantes por WhatsApp"** message builder listing only pending files.
- Side-by-side multi-candidate comparison table.
- **Done when:** A broker can triage 5 applicants, dismiss a justified amber alert with a note, and compare top 2 candidates side by side.

### Phase 5 — Branded "Ficha del Postulante" & Landlord Portal *(Agent E — Deliverable & Virality)*
**Scope:** PDF generator + public shareable landlord view under `/ficha/[shareToken]`.
- High-craft 1-page printable **Ficha del Postulante** PDF (broker logo, verdict banner, financial breakdown, verification checks, broker commentary, optional subtle watermark on free/starter tiers).
- Optional neatly renamed ZIP/merged-PDF backup bundle toggle.
- Mobile-friendly landlord web view (optional PIN, auto-expiry) with 1-click **"Aprobar / Pedir más info / Descartar"** buttons that notify the broker.
- **Done when:** Generated PDF prints cleanly on 1 page with zero layout breaks, and landlord actions update application status + notify the broker.

### Phase 6 — Billing, Privacy Auto-Cleanup & Launch Polish *(Agent F — Production)*
**Scope:** Monetization, compliance hygiene, and acquisition assets.
- Plan gating (3 free full evaluations → Independiente / Pro / Prepago credits via Mercado Pago or Flow.cl webhooks).
- Scheduled daily cleanup job deleting expired raw PDFs (30 days) while preserving anonymized audit metadata.
- Public SEO lead-magnet page: *"Calculadora 3x Arriendo Chile (CLP/UF) + Checklist de Documentos"*.
- **Done when:** End-to-end payment webhook unlocks credits, retention job purges expired test files, and Lighthouse mobile score ≥ 90 on applicant/landlord routes.

---

## 4. Parallel Execution Map

- **Sequential first:** Phase 0 (locks schema & shared contracts).
- **Parallelizable right after Phase 0:** Phase 1 (Broker Core) + Phase 2 (Applicant Portal) + Phase 3 (Extraction & Verification Engine).
- **Parallelizable after Phases 1–3:** Phase 4 (Broker Review UX) + Phase 5 (Ficha PDF & Landlord Portal).
- **Final pass:** Phase 6 (Billing, Privacy Cleanup & Launch).
