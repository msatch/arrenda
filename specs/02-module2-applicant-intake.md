# Spec 02 — Module 2: Guided Applicant & Delegate Intake Portal

> **Product Reference:** `FOUNDATION.md` §6 (Module 2).
> **Routes:** `/p/:slug`, `/apply/:resumeToken`, `/delegate/:delegateToken`.
> **Goal:** Pre-qualify leads in 60 seconds before wasting broker time, and collect complete, legible Chilean documents on mobile—including private uploads from a *Co-postulante* or *Aval*.

---

## 1. Functional Requirements

### 1.1 Step A — 60-Second Pre-Qualification (`/p/:slug`)
- Displays broker branding (name, agency, logo) and property summary (title, comuna, rent, *gastos comunes*, pets policy).
- Mobile-first form collects:
  - `full_name`, `whatsapp_phone`, `email`, optional `rut` (validated via Modulo-11 if provided).
  - `desired_move_in_date`, `occupants_count`, `has_pets` (`Sí / No` + `pet_details`).
  - `employment_type`: `dependent` (*Trabajador Dependiente*), `independent` (*Independiente / Honorarios / Empresa*), or `mixed` (*Mixto*).
  - `declared_income_clp` (*renta líquida aproximada*).
  - `will_complement_income` (`Sí / No` + optional partner declared income).
  - `has_aval` (`Sí / No`).
- **Deterministic Soft-Filtering (Backend):**
  - Evaluates against `property.rules`:
    - **Pets rule:** Fails if `has_pets = true` and `property.pets_allowed = false`.
    - **Income rule:** Computes `required_income = (rent_clp + (include_gc ? common_expenses_clp : 0)) * income_multiplier`. Compares `declared_income_clp` (plus partner declared income if `allow_co_applicant` is true). Fails if below `85%` of `required_income` and no `co_applicant` or `aval` is declared.
    - **Aval rule:** Flags if `aval_policy = 'always_required'` and `has_aval = false`.
  - **Outcome:**
    - Creates `application` (`status = 'incomplete_docs'` if `prequal_passed = true`, or `status = 'prequalifying'` with `prequal_passed = false` if soft-filtered) + `primary` `participant` + DynamoDB `SESSION#<resume_token>`.
    - If `prequal_passed = true`: redirects smoothly to `/apply/:resumeToken` (Step B).
    - If `prequal_passed = false`: politely confirms receipt (*"Recibimos tus datos; el corredor revisará tu postulación y te contactará por WhatsApp"*) without promising a visit, and tags the application in the broker's dashboard.

### 1.2 Step B — Dynamic Chilean Document Checklist & Smart Upload (`/apply/:resumeToken`)
- **Explicit Ley 21.719 Privacy & Consent Notice:**
  - Before uploading the first file, the applicant must accept the consent checkbox:
    > *"Autorizo el tratamiento de mis documentos únicamente para evaluar esta postulación de arriendo. Mis archivos se almacenan de forma privada y se eliminan automáticamente a los 30 días (Ley 21.719)."*
  - Persists `consent_accepted_at` via `PATCH /api/v1/public/apply/:resume_token/consent`.
- **Dynamic Checklist by `employment_type`** (intersected with `property.rules.required_docs`):
  - **`dependent`:** `cedula`, `liquidacion` (last 3 months), `afp_12m`, `contrato` (if required), `dicom_cmf`.
  - **`independent`:** `cedula`, `carpeta_sii`, `f22`, `boletas` / `f29`, `dicom_cmf`.
  - **`mixed`:** Union of required dependent + independent documents.
- **1-Line Download Tooltips (*"¿Dónde lo descargo?"*):**
  - `afp_12m`: *"Descárgalo en el portal de tu AFP o con ClaveÚnica en Previred (certificado con RUT del empleador)."*
  - `carpeta_sii`: *"En sii.cl → Servicios Online → Situación Tributaria → Carpeta Tributaria Electrónica (para solicitar créditos)."*
  - `dicom_cmf`: *"Informe de Deudas gratuito en conocetudeuda.cmfchile.cl (ClaveÚnica) o Dicom Platinum / Destácame."*
- **Direct-to-S3 Presigned Upload + Instant Sanity Feedback:**
  - Client requests `POST /api/v1/public/documents/presign-upload`, uploads directly to S3 `applicant-docs` (supports mobile camera + PDF picker, max 15 MB), then calls `POST /api/v1/public/documents/:id/complete`.
  - Displays immediate upload status (`Validando...`, `Aceptado`, or clear Chilean Spanish rejection such as *"La imagen se ve borrosa; toma una foto más nítida"* or *"Este archivo parece ser una cédula, súbelo en el espacio de Cédula de Identidad"*).
- **Save & Resume:**
  - Progress indicator (`"4 de 5 documentos listos"`). Reloading `/apply/:resumeToken` restores exact state.
  - Once all required documents for all active participants are `valid`, application transitions automatically to `status = 'ready_for_review'`.

### 1.3 Private Delegate Invite Links (`/delegate/:delegateToken`)
- From `/apply/:resumeToken`, the primary applicant can add a `co_applicant` (*Complemento de renta*) or `aval` (*Aval / Codeudor Solidario*) with name + `employment_type` (`POST /api/v1/public/apply/:resume_token/participants`).
- Generates a private `delegate_token` and 1-click **"Copiar enlace privado para mi Aval / Co-postulante"**.
- Opening `/delegate/:delegateToken` shows **only** that delegate's consent notice and document checklist. The delegate cannot view the primary applicant's files, and the primary applicant sees only completion status (*"Aval: 3 de 4 documentos listos"*), never the delegate's raw files.

---

## 2. Acceptance Criteria (Given / When / Then)

1. **Pre-Qualification Pass → Step B:**
   - **Given** an active property with `rent_amount = 600000`, `income_multiplier = 3.0`, `pets_allowed = false`,
   - **When** an applicant submits `declared_income_clp = 2100000`, `has_pets = false`, `employment_type = "dependent"`,
   - **Then** `prequal_passed = true`, `status = "incomplete_docs"`, and the UI navigates to `/apply/:resumeToken` showing the dependent Chilean checklist.
2. **Pre-Qualification Soft-Filter (Pets Disallowed):**
   - **Given** `pets_allowed = false`,
   - **When** an applicant submits `has_pets = true`,
   - **Then** `prequal_passed = false`, `status = "prequalifying"`, and a polite non-promising confirmation is shown.
3. **Consent Gate:**
   - **Given** an applicant on `/apply/:resumeToken` who has not accepted Ley 21.719 consent,
   - **Then** document upload controls remain disabled until consent is accepted and persisted (`consent_accepted_at != null`).
4. **Delegate Privacy Isolation:**
   - **Given** a `delegate_token` for an `aval`,
   - **When** `GET /api/v1/public/delegate/:delegate_token` is called,
   - **Then** the response contains zero documents or extracted data belonging to the `primary` participant.
