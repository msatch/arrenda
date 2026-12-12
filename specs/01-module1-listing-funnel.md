# Spec 01 — Module 1: Broker Onboarding & 30-Second Rental Listing Setup

> **Product Reference:** `FOUNDATION.md` §6 (Module 1).
> **Goal:** Let an independent Chilean broker configure their branding once and spin up a dedicated rental application funnel + WhatsApp reply template in under 30 seconds.

---

## 1. Functional Requirements

### 1.1 Broker Onboarding & Branding Profile
- Broker registers/logs in and configures:
  - `full_name` (required)
  - `agency_name` (optional, e.g., *"Corredora Providencia"*)
  - `whatsapp_phone` (required, normalized Chilean format `+569XXXXXXXX`)
  - `logo_url` (optional, uploaded via presigned S3 PUT)
- New brokers start on `plan_tier = 'free'` with `credits_remaining = 3` (3 free full candidate evaluations).

### 1.2 30-Second Rental Listing Creation (`/dashboard/properties/new`)
- **Manual Creation + Optional URL Prefill:**
  - Broker can paste a PortalInmobiliario / TocToc / Yapo URL and click **"Autocompletar desde enlace"** (`POST /api/v1/properties/prefill-url`). Prefill is best-effort and never blocks manual entry.
- **Listing Fields:**
  - `title` (required, e.g., *"Depto 2D2B Providencia cerca Metro Pedro de Valdivia"*)
  - `comuna` (required, Chilean comuna)
  - `rent_amount` (> 0) and `rent_currency` (`CLP` | `UF`, default `CLP`)
  - `common_expenses_clp` (≥ 0, default `0`)
  - `pets_allowed` (boolean, default `false`)
  - `available_from` (optional `YYYY-MM-DD`)
- **Screening Rules (`rules_json`) Pre-filled with Chilean Defaults:**
  - `income_multiplier`: default `3.0` (presets: `2.5`, `3.0`, `3.5`, `4.0`)
  - `include_gc`: default `false` (whether *gastos comunes* are added to the rent threshold)
  - `allow_co_applicant`: default `true` (*Complemento de renta*)
  - `aval_policy`: default `if_needed` (`always_required` | `if_needed` | `not_required`)
  - `min_tenure_months`: default `6` (`0`, `6`, `12`)
  - `required_docs`: default `["cedula", "liquidacion", "afp_12m", "dicom_cmf"]` (toggleable per property)
- **Slug Generation:**
  - Auto-generates a clean, URL-safe unique `slug` from `comuna` + `title` (e.g., `providencia-2d2b-a4f2`), editable if unique.

### 1.3 Instant Distribution Outputs
- **Public Property Link:** `{cloudfront_url}/p/{slug}`.
- **1-Click "Copiar mensaje para WhatsApp":**
  - Generates a polite, customizable Chilean Spanish reply:
    > *"¡Hola! Sí, {title} en {comuna} sigue disponible. Para agendar visita y postular rápido, completa tus datos en 2 minutos aquí: {public_url}"*
  - Copies to clipboard with instant visual confirmation (*"Mensaje copiado para WhatsApp"*).

### 1.4 Property Lifecycle Management (`/dashboard`)
- Broker lists all their properties filtered by `status` (`active`, `paused`, `rented`, `archived`).
- Changing status to `paused`, `rented`, or `archived` immediately prevents new public applications on `/p/:slug` (displaying *"Esta propiedad ya no recibe nuevas postulaciones"*).

---

## 2. Acceptance Criteria (Given / When / Then)

1. **Create Property with Chilean Defaults:**
   - **Given** an authenticated broker on `/dashboard/properties/new`,
   - **When** they enter `title`, `comuna`, `rent_amount = 750000` (`CLP`), `common_expenses_clp = 110000`, and submit without changing rules,
   - **Then** `POST /api/v1/properties` returns `201 Created` with `rules.income_multiplier = 3.0`, `rules.include_gc = false`, `rules.allow_co_applicant = true`, `rules.aval_policy = "if_needed"`, `rules.min_tenure_months = 6`, and a unique `slug`.
2. **UF Currency Support:**
   - **Given** a broker selects `rent_currency = "UF"` and enters `rent_amount = 22`,
   - **Then** the property is persisted with `rent_currency = "UF"` and displayed with tabular numerals (`UF 22`).
3. **1-Click WhatsApp Template:**
   - **Given** a created active property,
   - **When** the broker clicks **"Copiar mensaje para WhatsApp"**,
   - **Then** the clipboard receives the Chilean Spanish template containing the property title, comuna, and `/p/{slug}` URL.
4. **Tenant Isolation:**
   - **Given** Broker A owns Property X,
   - **When** Broker B calls `GET /api/v1/properties/{X}` or `PATCH /api/v1/properties/{X}`,
   - **Then** the API returns `404 Not Found`.
