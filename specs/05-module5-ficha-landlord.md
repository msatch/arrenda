# Spec 05 — Module 5: Branded 1-Page "Ficha del Postulante" & Landlord Portal

> **Product Reference:** `FOUNDATION.md` §6 (Module 5).
> **Route:** `/ficha/:shareToken` (plus print/PDF export from broker dashboard & landlord portal).
> **Goal:** Let the broker present an executive-grade, 1-page **Ficha del Postulante** to the property owner so the landlord can decide in 60 seconds without opening 14 raw PDFs.

---

## 1. Functional Requirements

### 1.1 Generating a Landlord Share (`POST /api/v1/applications/:id/fichas`)
- Broker configures:
  - Optional 4–6 digit **Access PIN** (`pin`, stored as salted hash in `landlord_shares.pin_hash`, never plaintext).
  - `include_raw_docs` (boolean, default `false`): whether the landlord can access the neatly renamed supporting folder.
  - `expires_in_days` (default `14`, max `30`, capped at document retention).
- Creates `landlord_shares` row + DynamoDB `SHARE#<share_token>` entry with TTL, transitions `application.status` to `sent_to_landlord`, and returns:
  - `share_url`: `{cloudfront_url}/ficha/{share_token}`
  - Ready-to-paste Chilean Spanish WhatsApp message for the landlord:
    > *"Hola, te comparto la Ficha del Postulante para {property_title} ({applicant_name}, renta verificada {ratio}x). Puedes revisarla y aprobar en 1 clic aquí: {share_url}"*

### 1.2 Executive 1-Page "Ficha del Postulante" Content
Both the **Print/PDF export** (`@media print` A4/Letter single-page layout + downloadable PDF) and the **Web View** (`/ficha/:shareToken`) display:
1. **Broker Branding Header:** Broker logo (if set), broker full name, agency name, WhatsApp phone, and property summary (title, comuna, monthly rent in CLP/UF, *gastos comunes*).
2. **Executive Verdict Banner:** Applicant name(s), employment profile (*Dependiente / Independiente / Mixto*), verified monthly net income (tabular numerals), Rent-to-Income ratio (`3.8x`), and objective match badge (*"Cumple requisitos"* / *"Requiere revisión"*).
3. **Financial & Stability Breakdown:**
   - Recent monthly income trend (3–6 months, base vs variable).
   - Employer name & tenure + 12-month AFP continuity badge (`12/12 cotizaciones pagadas`).
   - *Co-postulante (Complemento de renta)* and/or *Aval* summary (if present).
   - Commercial report summary (`Sin morosidades` / active alerts + report date).
4. **Verification Checklist:**
   - Green checks for passed validations, concise callouts for any `amber`/`red` signals (showing *"Aclarado por el corredor"* + `broker_override_note` when dismissed), and the broker's personal recommendation (`broker_notes`).
5. **Subtle Growth Footer (Free / Independiente tiers):**
   - *"Evaluación verificada con Arrendatario Express"* (omitted on `pro` tier).

### 1.3 Optional Supporting Document Bundle
- When `include_raw_docs = true` (and PIN unlocked if set), `GET /api/v1/public/fichas/:share_token/bundle` returns short-lived presigned S3 GET URLs (10 min TTL) with clean, standardized filenames:
  - `01_Cedula.pdf`
  - `02_Liquidaciones_1.pdf`, `02_Liquidaciones_2.pdf`, ...
  - `03_AFP_12m.pdf`
  - `04_Contrato.pdf` / `04_Carpeta_SII.pdf`
  - `05_Dicom_CMF.pdf`
  - Prefixed with `Aval_` or `Copostulante_` for delegate documents.

### 1.4 Secure Shareable Web View & 1-Click Landlord Decision (`/ficha/:shareToken`)
- **Expired Share:** Returns `410 Gone` (`EXPIRED`) and displays *"Este enlace ha expirado. Solicita uno nuevo a tu corredor."*
- **PIN Protection:** If `pin_hash` is set, displays a clean numeric PIN gate (`POST /api/v1/public/fichas/:share_token/unlock`), rate-limited to 5 attempts per 15 minutes per IP/token via DynamoDB `RATELIMIT#ficha_pin#<share_token>`.
- **1-Click Decision Buttons (`POST /api/v1/public/fichas/:share_token/decision`):**
  - **"Aprobar Postulante"** (`approved`) → updates `landlord_shares.landlord_decision = 'approved'`, `decided_at = NOW()`, and `applications.status = 'approved'`.
  - **"Solicitar más información"** (`more_info`) + optional comment → records decision and keeps application visible for broker follow-up.
  - **"Ver otro candidato"** (`rejected`) + optional comment → records `rejected` and updates `applications.status = 'rejected'`.

---

## 2. Acceptance Criteria (Given / When / Then)

1. **PIN-Protected Share & Rate Limiting:**
   - **Given** a `landlord_share` created with `pin = "4829"`,
   - **When** `GET /api/v1/public/fichas/:share_token` is called without unlocking,
   - **Then** the response returns `{ "pin_required": true }` and **omits** applicant financial details and document URLs until `POST .../unlock` succeeds with `"4829"`.
2. **1-Click Landlord Approval:**
   - **Given** an active unlocked `landlord_share`,
   - **When** the landlord clicks **"Aprobar Postulante"** (`POST .../decision` with `landlord_decision = "approved"`),
   - **Then** `landlord_shares.landlord_decision` becomes `"approved"`, `decided_at` is set, and `applications.status` transitions to `"approved"`.
3. **Supporting Folder Gating:**
   - **Given** a `landlord_share` with `include_raw_docs = false`,
   - **When** `GET /api/v1/public/fichas/:share_token/bundle` is called,
   - **Then** the API returns `403 Forbidden`.
4. **Print-Ready 1-Page Layout:**
   - **Given** the rendered Ficha view,
   - **When** printed or exported to PDF,
   - **Then** `@media print` CSS hides interactive buttons/navigation and formats the Ficha cleanly onto a single page with tabular numerals.
