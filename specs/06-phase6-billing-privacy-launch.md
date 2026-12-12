# Spec 06 — Phase 6: Billing, Ley 21.719 Retention Reconciliation & Launch Lead-Magnet

> **Product Reference:** `FOUNDATION.md` §8 (Business Model & Pricing), §9 (Zero-Network GTM — Free Lead-Magnet), and `TECHNICAL_ROADMAP.md` Phase 6.
> **Environment:** Single `prod` environment (`arrenda-stack-prod`, `/arrenda/prod/*`).

---

## 1. Plan Gating & Chilean Billing (Mercado Pago / Flow.cl)

### 1.1 Pricing Tiers (Chile Launch)
| `plan_tier` | Display Name | Price (CLP) | Credits Granted | Notes |
|---|---|---|---|---|
| `free` | Prueba Gratis | `$0` | `3` (on signup) | No credit card; includes subtle Ficha watermark. |
| `independiente` | Plan Independiente | `$34.900 / mes` | `15` | Unlimited properties & pre-quals; custom branding. |
| `pro` | Plan Pro / Corredora | `$69.900 / mes` | `50` | Custom branding without platform watermark. |
| `prepago` | Pack Prepago | `$19.900` (único) | `5` | Occasional brokers; valid 6 months. |

### 1.2 Billing Endpoints
- **`GET /api/v1/billing/summary` (Broker JWT):**
  - Returns `{ "plan_tier", "credits_remaining", "plans": PlanOffer[] }` for the authenticated broker.
- **`POST /api/v1/billing/checkout` (Broker JWT):**
  - Request: `{ "plan_tier": "independiente" | "pro" | "prepago", "provider": "mercadopago" | "flow" }`
  - Response: `{ "checkout_id", "checkout_url", "provider", "amount_clp", "credits_to_grant", "status" }`
- **`POST /api/v1/billing/webhooks/mercadopago` & `POST /api/v1/billing/webhooks/flow`:**
  - **HMAC-SHA256 Verification:** Verifies `X-Webhook-Signature` header (`hex(hmac_sha256(secret, raw_body))`) against `/arrenda/prod/billing/webhook-secret` (SSM `SecureString`). Rejects invalid/missing signatures with `401 Unauthorized`.
  - **Idempotency:** Records `WEBHOOK#<provider>#<event_id>` in DynamoDB `arrenda-prod-state` (with TTL). Duplicate deliveries return `200 OK` without double-crediting.
  - **Fulfillment:** On approved payment event, atomically updates `brokers.plan_tier` (except `prepago` preserves active subscription tier if already `independiente`/`pro`) and increments `brokers.credits_remaining` by `credits_to_grant`.

### 1.3 Credit Gating on Ficha Generation
- `POST /api/v1/applications/:id/fichas`:
  - If the application **already** has at least one `landlord_shares` row (re-sharing / updating PIN), **0 credits** are consumed.
  - If this is the **first** Ficha generated for the application:
    - If `credits_remaining == 0`, returns `402 Payment Required` with error code `INSUFFICIENT_CREDITS` and Chilean Spanish message: *"No tienes créditos disponibles para generar una nueva Ficha del Postulante. Mejora tu plan o compra un Pack Prepago en Planes y Créditos."*
    - Otherwise atomically decrements `credits_remaining` by `1`.
- Frontend (`ApplicationReviewPage.tsx`) catches `402` / `INSUFFICIENT_CREDITS` and renders a clear upgrade CTA linking to `/dashboard/planes` (`BillingPage`).

---

## 2. Ley 21.719 30-Day Retention Reconciliation Job

### 2.1 Dual-Layer Retention Enforcement
1. **Infrastructure Layer (S3):** `applicant-docs` S3 bucket enforces an automatic **30-day S3 Lifecycle expiration rule** (`ley-21719-30-day-retention`).
2. **Database Reconciliation Layer (EventBridge + Lambda):**
   - AWS EventBridge daily cron rule (`04:00 UTC` / `01:00 CLT`) invokes `POST /api/v1/internal/retention/reconcile` (or internal Lambda handler) authenticated via `X-Internal-Secret` matching `/arrenda/prod/internal/retention-secret` (SSM `SecureString`).
   - Queries `documents` where `expires_at <= NOW()` and `purged_at IS NULL`.
   - Sets `storage_path = ''` (or `NULL` / redacted sentinel) and `purged_at = NOW()` on expired `documents`, **preserving** anonymized audit metadata (`verification_checks`, `extractions` metadata, `applications` status).
   - Returns `{ "purged_documents_count": number, "reconciled_at": "ISO-8601" }`.

---

## 3. Public SEO Lead-Magnet (`/calculadora`)

- **Route:** `/calculadora` (`RentCalculatorPage`, public, no auth required, mobile-first neutral MUI).
- **Title:** *"Calculadora 3x Arriendo Chile (CLP / UF) + Checklist de Documentos"*.
- **Interactive Calculator:**
  - Monthly rent input in `CLP` or `UF` (editable UF value in CLP, default `$38.500`).
  - Optional *gastos comunes* (`CLP`).
  - Multiplier selector (`2.5x`, `3x`, `3.5x`, `4x`, default `3x`).
  - *Complemento de renta* toggle (splits required income across 2 co-applicants or compares combined declared net income against threshold with instant `Cumple` / `No cumple` status in `tabular-nums`).
- **Interactive Chilean Document Checklist:**
  - Tabs: `Trabajador Dependiente`, `Trabajador Independiente`, `Extranjero`.
  - Checkboxes with completion counter and *"¿Dónde lo descargo?"* tips for AFP, SII Carpeta Tributaria, F22, Boletas, and Dicom/CMF.
- **Growth Actions:**
  - 1-click **"Copiar resultado y checklist para WhatsApp"**.
  - Subtle CTA to `/register`: *"¿Eres corredor? Evalúa postulantes en 5 minutos gratis"*.

---

## 4. Acceptance Criteria (Given / When / Then)

1. **Credit Exhaustion Gating (402):**
   - **Given** a broker with `credits_remaining = 0` and an application with no prior `landlord_shares`,
   - **When** they call `POST /api/v1/applications/:id/fichas`,
   - **Then** the API returns `402 Payment Required` with `error.code = "INSUFFICIENT_CREDITS"`.
2. **Signed Webhook Crediting & Idempotency:**
   - **Given** a valid Mercado Pago or Flow.cl webhook payload signed with `X-Webhook-Signature` (`hex(hmac_sha256(secret, raw_body))`),
   - **When** `POST /api/v1/billing/webhooks/mercadopago` is called twice with the same `event_id`,
   - **Then** the first call increments `credits_remaining` by the plan's credits and updates `plan_tier`, and the second call returns `200 OK` without double-crediting.
3. **Invalid Webhook Signature Rejected:**
   - **Given** a webhook request with an invalid or missing `X-Webhook-Signature`,
   - **Then** the API returns `401 Unauthorized` and makes zero DB changes.
4. **30-Day Retention Reconciliation:**
   - **Given** a document with `expires_at <= NOW()` and associated `verification_checks`,
   - **When** `POST /api/v1/internal/retention/reconcile` is called with the valid `X-Internal-Secret`,
   - **Then** the document is marked purged (`purged_at != null`), `purged_documents_count >= 1`, and the `verification_checks` audit records remain intact.
5. **Public 3x Calculator:**
   - **Given** a visitor on `/calculadora`,
   - **When** they enter `rent = 20 UF` (`UF = $38.500`), `gastos comunes = $100.000`, `multiplier = 3x`,
   - **Then** the required monthly net income displays `$2.610.000` (`(770.000 + 100.000) * 3`) in tabular numerals and the WhatsApp copy button copies the formatted result + checklist.
