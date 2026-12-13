# Spec 00 — Canonical API, Auth, Storage & Extraction Contracts

> **Ground Truth:** Aligned 1-to-1 with `backend/migrations/0001_initial_schema.sql`, `backend/src/domain/entities.rs`, `frontend/src/shared/types/domain.ts`, and `docs/ARCHITECTURE.md`.
> **Wire Convention:** JSON `snake_case` everywhere. Timestamps in ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SSZ`). Dates in `YYYY-MM-DD`. UUIDs as lowercase hyphenated strings.

---

## 1. Authentication & Authorization Model (V1)

### 1.1 Broker & Workspace Routes (`/api/v1/workspaces`, `/api/v1/brokers/*`, `/api/v1/properties/*`, `/api/v1/applications/*`, `/api/v1/fichas/*`)
- **Mechanism:** `Authorization: Bearer <jwt>` signed with HS256 using `/arrenda/prod/auth/jwt-secret` (SSM `SecureString`, env `AUTH_JWT_SECRET` / `JWT_SECRET`), 24-hour TTL (`Cache-Control: no-store`), plus optional **`X-Workspace-Id: <broker_id>`** header to select the active company/workspace.
- **JWT Claims (RFC 8725 Hardened):**
  ```json
  {
    "iss": "arrenda-api",
    "aud": "arrenda-broker",
    "sub": "default-broker-uuid",
    "uid": "personal-user-uuid",
    "user_id": "email-or-external-id",
    "jti": "token-uuid-v4",
    "exp": 1765400000,
    "iat": 1765313600
  }
  ```
  *(Note: Landlord PIN-unlocked Ficha `view_token` JWTs use `aud: "arrenda-ficha-view"`, enforcing strict cross-audience isolation against broker routes.)*
- **Tenant Isolation & Membership Enforcement:** Every authenticated query resolves `broker_id` from `X-Workspace-Id` (or `claims.sub`) and verifies active membership in `workspace_members(user_id, broker_id)` (returning `403 Forbidden` if the user is not a member). Accessing another workspace's resource returns `404 Not Found` (avoiding existence leaks).
- **Auth Endpoints (Email/Password + Google OAuth 2.0 / OIDC + PKCE):**
  - `GET /api/v1/auth/providers` — Returns `{ "google_enabled": boolean }` (`Cache-Control: no-store`).
  - `POST /api/v1/auth/register` — Creates a personal `users` row (`trial_granted_at = NOW()`), a default `brokers` workspace (`plan_tier = 'free'`, `credits_remaining = 3`, `seat_limit = 1`), and `workspace_members (role = 'owner')`, returning `{ "access_token": "...", "broker": Broker, "workspaces": WorkspaceSummary[] }`.
  - `POST /api/v1/auth/login` — Authenticates by `email` + salted SHA-256 password hash on `users` and returns `{ "access_token": "...", "broker": Broker, "workspaces": WorkspaceSummary[] }`.
  - `GET /api/v1/auth/google/start?return_to=/dashboard` — Sanitizes `return_to`, stores 10-minute PKCE `S256` `code_verifier` + OIDC `nonce` + browser-binding hash in DynamoDB (`OAUTH_STATE#<state>`), sets an `HttpOnly; SameSite=Lax; Secure` binding cookie (`arrenda_oauth_binding`), and returns `302 Found` to `https://accounts.google.com/o/oauth2/v2/auth`.
  - `GET /api/v1/auth/google/callback?code=...&state=...` — Burns the single-use `OAUTH_STATE#<state>`, validates the `HttpOnly` binding cookie (Login CSRF defense), exchanges `code` + `code_verifier` at `https://oauth2.googleapis.com/token`, cryptographically verifies Google's RS256 `id_token` against `https://www.googleapis.com/oauth2/v3/certs` (`alg`, `kid`, `iss`, `aud`, `exp`, `iat`, `nonce`, `email_verified`), safely links/creates the personal `User` + default `Broker` workspace by Google `sub` (preventing pre-hijacking of password accounts on non-Workspace custom domains), and redirects `302 Found` to `/auth/google/callback?ticket=<60s-single-use-ticket>` (never exposing JWTs in URLs).
  - `POST /api/v1/auth/google/exchange` — Atomically burns `OAUTH_TICKET#<ticket>` and returns `{ "access_token": "...", "broker": Broker, "workspaces": WorkspaceSummary[], "return_to": "/dashboard" }` (`Cache-Control: no-store`).

### 1.2 Public Token-Gated Routes (No Broker JWT)
- `GET /api/v1/public/branding/:broker_id/:filename` — Validates `filename` (`logo.png` | `logo.jpg` | `logo.webp`) and returns a `307 Temporary Redirect` to a short-lived presigned S3 GET URL in `fichas` bucket.
- `GET /api/v1/public/properties/:slug` — Public listing metadata + broker branding + `rules` for active properties (`status = 'active'`).
- `POST /api/v1/public/properties/:slug/applications` — Submits 60s pre-qualification (plus optional Step A `consent_accepted`) and creates `application` + `primary` `participant`, returning `resume_token` and `soft_filter_reasons`.
- `GET /api/v1/public/apply/:resume_token` — Resumes applicant intake portal (`application`, `property`, `broker`, `primary_participant`, `participants`, `documents`, `required_docs`, `delegate_summaries`).
- `GET /api/v1/public/delegate/:delegate_token` — Opens private upload portal for a `co_applicant` or `aval` (exposes **only** that participant's `required_docs` & `documents` alongside `property` and `broker` branding—never the primary applicant's files).
- `GET /api/v1/public/fichas/:share_token` — Returns landlord Ficha metadata (`pin_required`, `expired`, or full `FichaPayload` if no PIN is set).
- `POST /api/v1/public/fichas/:share_token/unlock` — Verifies optional 4–6 digit PIN (rate-limited in DynamoDB) and returns `{ "pin_required": false, "expired": false, "ficha": FichaPayload, "view_token": "<hs256-jwt>" }`.
- `GET /api/v1/public/fichas/:share_token/bundle` — Returns standardized supporting-document presigned GET URLs (`01_Cedula.pdf`, `02_Liquidaciones_1.pdf`, `03_AFP_12m.pdf`, `05_Dicom_CMF.pdf`); enforces `Authorization: Bearer <view_token>` whenever `pin_hash` is set.
- `POST /api/v1/public/fichas/:share_token/decision` — Submits landlord decision (`approved` | `more_info` | `rejected`) + optional `landlord_comment`; enforces `Authorization: Bearer <view_token>` whenever `pin_hash` is set.

---

## 2. Canonical REST Endpoints (`/api/v1/*`)

### 2.1 Health
- `GET /api/v1/health` → `200 OK`
  ```json
  {
    "status": "ok",
    "service": "arrenda-api",
    "version": "0.1.0",
    "stage": "dev",
    "database_configured": true,
    "timestamp": "2026-12-10T20:00:00Z"
  }
  ```

### 2.2 Workspaces, Team Seats & Brokers (Multi-Company Profiles + Plan Pro + Module 1)
- `GET /api/v1/workspaces` → `200 OK` `{ "active_workspace_id": "uuid", "workspaces": WorkspaceSummary[] }`
- `POST /api/v1/workspaces` → `201 Created` (`WorkspaceSummary`) — Creates an additional company/workspace under the authenticated user (`0` credits when `trial_granted_at` is already set; validates optional Chilean `tax_rut` via Modulo-11).
- `GET /api/v1/workspaces/members` → `200 OK` (`TeamSummaryResponse`: `seat_limit`, `seats_used`, `current_role`, `members`, `pending_invites`).
- `POST /api/v1/workspaces/invites` → `201 Created` `{ "invite": WorkspaceInvite, "invite_url": "..." }` — Creates a 7-day team invitation (`owner` can invite `admin` or `agent`; `admin` can invite `agent`; enforces `seats_used < seat_limit`, returning `402 PaymentRequired` when at limit).
- `DELETE /api/v1/workspaces/invites/:invite_id` → `204 No Content` — Revokes a pending invitation (`owner`/`admin`).
- `DELETE /api/v1/workspaces/members/:user_id` → `204 No Content` — Removes a member with immediate Ley 21.719 access revocation (`owner` cannot be removed).
- `GET /api/v1/public/invites/:token` → `200 OK` (`PublicInvitePreview` — no JWT required).
- `POST /api/v1/invites/:token/accept` → `200 OK` (`WorkspaceSummary` — requires personal user JWT, adds membership and marks invite accepted).
- `GET /api/v1/brokers/me` → `200 OK` (`Broker`)
- `PATCH /api/v1/brokers/me` → `200 OK` (`Broker`) — Updates `full_name`, `agency_name`, `whatsapp_phone`, `logo_url`, `tax_rut` (Mod-11 validated), `razon_social` (requires `owner` or `admin` role).
- `POST /api/v1/brokers/me/logo-upload` → `200 OK` `{ "upload_url": "...", "logo_url": "...", "expires_in_seconds": 300 }`

### 2.3 Properties (Module 1)
- `GET /api/v1/properties?status=active` → `200 OK` `{ "items": Property[] }`
- `POST /api/v1/properties` → `201 Created` (`Property`)
- `GET /api/v1/properties/:id` → `200 OK` (`Property`)
- `PATCH /api/v1/properties/:id` → `200 OK` (`Property`)
- `POST /api/v1/properties/prefill-url` → `200 OK` `{ "title": "...", "comuna": "...", "rent_amount": 650000, "rent_currency": "CLP", "common_expenses_clp": 95000, "pets_allowed": false }` (best-effort metadata extraction from PortalInmobiliario/TocToc/Yapo URL; never fails creation if unreachable).

### 2.4 Applications & Triage (Modules 2 & 4)
- `GET /api/v1/properties/:property_id/applications?status=` → `200 OK` `{ "items": ApplicationSummary[] }`
- `GET /api/v1/properties/:property_id/compare?ids=uuid1,uuid2` → `200 OK` `{ "property": Property, "candidates": CandidateComparison[] }`
- `GET /api/v1/applications/:id` → `200 OK` (`ApplicationDetail`: application + participants + documents + extractions + verification_checks + latest `landlord_share`)
- `PATCH /api/v1/applications/:id` → `200 OK` (`Application`) — Updates `status`, `broker_notes`.
- `GET /api/v1/applications/:id/missing-docs-message` → `200 OK` `{ "whatsapp_phone": "...", "missing_docs": string[], "message_text": "...", "whatsapp_url": "https://wa.me/..." }`

### 2.5 Participants & Delegates (Module 2)
- `POST /api/v1/public/apply/:resume_token/participants` → `201 Created` (`Participant` with generated `delegate_token` and `delegate_url`).
- `PATCH /api/v1/public/apply/:resume_token/consent` → `200 OK` (`{ "consent_accepted_at": "..." }`).

### 2.6 Documents & Extraction (Modules 2 & 3)
- `POST /api/v1/public/documents/presign-upload` → `201 Created`
  - Request: `{ "token_type": "resume" | "delegate", "token": "...", "participant_id": "uuid", "doc_type": DocumentType, "mime_type": "application/pdf" | "image/jpeg" | "image/png", "file_size_bytes": 123456 }`
  - Response: `{ "document_id": "uuid", "upload_url": "...", "storage_path": "...", "expires_in_seconds": 600 }`
- `POST /api/v1/public/documents/:id/complete` → `200 OK`
  - Request: `{ "token_type": "resume" | "delegate", "token": "..." }`
  - Behavior: Verifies S3 object exists, runs instant sanity classification + triggers extraction/verification pipeline, returns `{ "document": Document, "sanity_feedback": string | null }`.
- `GET /api/v1/documents/:id/presign-view` (Broker JWT) → `200 OK` `{ "view_url": "...", "expires_in_seconds": 300 }`

### 2.7 Verification Checks (Modules 3 & 4)
- `POST /api/v1/applications/:id/verify` (Broker JWT) → `200 OK` `{ "checks": VerificationCheck[], "summary": VerificationSummary }`
- `PATCH /api/v1/applications/:id/checks/:check_id` (Broker JWT) → `200 OK` (`VerificationCheck`) — Updates `broker_dismissed`, `broker_override_note`.

### 2.8 Fichas & Landlord Shares (Module 5)
- `POST /api/v1/applications/:id/fichas` (Broker JWT) → `201 Created`
  - Request: `{ "pin": "1234" | null, "include_raw_docs": false, "expires_in_days": 14 }`
  - Response: `{ "share": LandlordShare, "share_url": "https://.../ficha/...", "whatsapp_message": "..." }`
- `GET /api/v1/applications/:id/fichas/preview` (Broker JWT) → `200 OK` (`FichaPayload`)
- `GET /api/v1/public/fichas/:share_token/bundle` → `200 OK` `{ "files": [{ "display_name": "01_Cedula.pdf", "doc_type": "cedula", "download_url": "...", "expires_in_seconds": 600 }] }` (only when `include_raw_docs = true` and PIN verified).

### 2.9 Billing & Internal Retention (Phase 6)
- `GET /api/v1/billing/summary` (Broker JWT) → `200 OK` `{ "plan_tier": PlanTier, "credits_remaining": number, "plans": PlanOffer[] }` (each `PlanOffer` carries `{ "plan_tier", "name", "price_clp", "credits", "billing_period", "description" }`).
- `POST /api/v1/billing/checkout` (Broker JWT) → `201 Created` `{ "checkout_id": string, "checkout_url": string, "provider": "mercadopago" | "flow", "amount_clp": number, "credits_to_grant": number, "status": string }`
- `POST /api/v1/billing/webhooks/mercadopago` & `POST /api/v1/billing/webhooks/flow` (HMAC-SHA256 `X-Webhook-Signature` verified via `/arrenda/prod/billing/webhook-secret`, idempotent via DynamoDB; `prepago` packs preserve active `independiente`/`pro` tier) → `200 OK`
- `POST /api/v1/internal/retention/reconcile` (`X-Internal-Secret` verified via `/arrenda/prod/internal/retention-secret`, triggered daily by EventBridge `source: "arrenda.retention"`) → `200 OK` `{ "purged_documents_count": number, "reconciled_at": string }`

### 2.10 Standard Error Response
All `4xx`/`5xx` errors return:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "RUT inválido: dígito verificador incorrecto.",
    "details": {}
  }
}
```
Standard codes: `UNAUTHORIZED` (401), `INSUFFICIENT_CREDITS` (402), `FORBIDDEN` (403), `NOT_FOUND` (404), `VALIDATION_ERROR` (422), `CONFLICT` (409), `RATE_LIMITED` (429), `EXPIRED` (410), `INTERNAL_ERROR` (500).

---

## 3. DynamoDB Single-Table Key Patterns (`arrenda-prod-state`)

Attributes: `pk` (String), `sk` (String), `gsi1pk` (String, optional), `gsi1sk` (String, optional), `ttl` (Number, Unix epoch seconds).

| Use Case | `pk` | `sk` | `gsi1pk` / `gsi1sk` | TTL |
|---|---|---|---|---|
| Applicant Intake Session | `SESSION#<resume_token>` | `META` | `APP#<application_id>` / `SESSION` | 30 days |
| Private Delegate Link | `DELEGATE#<delegate_token>` | `META` | `APP#<application_id>` / `PARTICIPANT#<participant_id>` | 30 days |
| Async Extraction Job State | `JOB#<document_id>` | `STATUS` | `APP#<application_id>` / `JOB#<document_id>` | 7 days |
| Landlord Share Lookup | `SHARE#<share_token>` | `META` | `APP#<application_id>` / `SHARE#<share_id>` | `share.expires_at` |
| Billing Webhook Idempotency | `WEBHOOK#<provider>#<event_id>` | `PROCESSED` | — | 90 days |
| Rate Limiting (PIN / Public POST) | `RATELIMIT#<scope>#<key>` | `WINDOW#<epoch_min>` | — | 15 minutes |
| Google OAuth PKCE & Nonce State | `OAUTH_STATE#<state>` | `META` | — | 10 minutes (single-use) |
| Google OAuth Callback Exchange Ticket | `OAUTH_TICKET#<ticket>` | `META` | — | 60 seconds (single-use) |

---

## 4. S3 Object Key Patterns & Presigned URL Policy

| Bucket | Key Pattern | Lifecycle / TTL | Access |
|---|---|---|---|
| `applicant-docs` | `{broker_id}/{application_id}/{participant_id}/{document_id}.{ext}` | **30-day S3 Lifecycle deletion** (Ley 21.719) | Presigned PUT (10 min, max 15 MB, MIME allowlist: `application/pdf`, `image/jpeg`, `image/png`); Presigned GET (5–10 min). |
| `fichas` | `{broker_id}/{application_id}/ficha-{share_id}.pdf` and `{broker_id}/branding/logo.{ext}` | Share TTL / persistent logo | Presigned GET (10 min). |

---

## 5. Strict JSON Schemas for LLM Vision Extraction (`extractions.raw_json`)

Every extraction records `schema_version = "v1"` and `confidence` (`0.0..=1.0`).

### 5.1 Instant Upload Sanity Classification
```json
{
  "is_readable": true,
  "detected_doc_type": "liquidacion",
  "matches_expected_type": true,
  "detected_period_ym": "2026-10",
  "rejection_reason": null
}
```

### 5.2 Per-Document Structured Schemas
- **`cedula`:** `{ "full_name": string, "rut": string, "document_number": string | null, "expiry_date": "YYYY-MM-DD" | null, "is_expired": boolean | null }`
- **`liquidacion`:** `{ "employee_name": string, "employee_rut": string, "employer_name": string, "employer_rut": string, "period_ym": "YYYY-MM", "net_salary_clp": integer, "taxable_salary_clp": integer, "base_salary_clp": integer | null, "variable_bonus_clp": integer | null, "contract_start_date": "YYYY-MM-DD" | null, "pdf_producer": string | null }`
- **`afp_12m`:** `{ "affiliate_name": string, "affiliate_rut": string, "afp_name": string | null, "issued_date": "YYYY-MM-DD" | null, "periods": [{ "period_ym": "YYYY-MM", "employer_rut": string, "taxable_salary_clp": integer, "status": "paid" | "declared_unpaid" | "missing" }] }`
- **`carpeta_sii` / `f22` / `boletas` / `f29`:** `{ "taxpayer_name": string, "taxpayer_rut": string, "activity_start_date": "YYYY-MM-DD" | null, "average_monthly_net_clp": integer | null, "average_monthly_gross_clp": integer | null, "periods_covered": integer, "tax_compliance_ok": boolean | null }`
- **`dicom_cmf`:** `{ "subject_name": string, "subject_rut": string, "report_date": "YYYY-MM-DD", "provider": "equifax" | "destacame" | "cmf" | "other", "total_overdue_clp": integer, "active_adverse_records": integer, "total_financial_debt_clp": integer | null }`
