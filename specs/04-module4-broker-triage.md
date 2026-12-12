# Spec 04 — Module 4: Broker Triage Dashboard & Side-by-Side Comparison

> **Product Reference:** `FOUNDATION.md` §6 (Module 4).
> **Route:** `/dashboard/properties/:id`.
> **Goal:** Give the broker complete visibility over all applicants for a property in 30 seconds, chase missing documents in 1 click, inspect extracted values alongside original PDFs, and compare top candidates side by side.

---

## 1. Functional Requirements

### 1.1 Per-Property Pipeline Board
- Displays applicants grouped into clear Chilean Spanish status buckets:
  1. `prequalifying` — **Pre-calificando** (includes badge *"No cumple criterios básicos"* when `prequal_passed = false`)
  2. `incomplete_docs` — **Docs Incompletos** (shows completion count, e.g., `3/5 docs`)
  3. `ready_for_review` — **Listo para Revisar** (shows green/amber/red check summary)
  4. `sent_to_landlord` — **Enviado al Propietario** (shows landlord decision badge if responded)
  5. `approved` / `rejected` — **Aprobado / Descartado**
- Broker can transition status manually (`PATCH /api/v1/applications/:id`).

### 1.2 1-Click Missing Document Reminder ("Recordar por WhatsApp")
- Available on every `incomplete_docs` application (`GET /api/v1/applications/:id/missing-docs-message`).
- Computes **only** the missing or rejected required documents across `primary`, `co_applicant`, and `aval`.
- Generates a ready-to-send Chilean Spanish WhatsApp message:
  > *"Hola {first_name}, para avanzar con tu postulación a {property_title} solo nos falta: {missing_list}. Puedes subirlos aquí: {resume_url}"*
- Provides both **1-click Copy** and **Abrir en WhatsApp (`wa.me`)**.

### 1.3 Split-Screen Verification Review
- Selecting an applicant opens a split-screen workspace:
  - **Left/Primary Pane:** Extracted financial summary, monthly salary breakdown, AFP continuity, and all `verification_checks` grouped by severity (`red`, `amber`, `pass`).
  - **Right/Preview Pane:** Original uploaded PDF/image loaded on demand via short-lived presigned S3 GET URL (`GET /api/v1/documents/:id/presign-view`, 5 min TTL).
- **Broker Override & Human Context:**
  - On any `amber` or `red` check, the broker can click **"Marcar como revisado / aclarado"** and add `broker_override_note` (e.g., *"Difiere por bono anual confirmado por RRHH"*), persisted via `PATCH /api/v1/applications/:id/checks/:check_id`.
  - Broker can add a personal recommendation in `application.broker_notes` (*"Excelente trato en la visita, busca arriendo largo plazo"*), which appears on the *Ficha del Postulante*.

### 1.4 Side-by-Side Candidate Comparison Grid
- Broker selects 2–4 candidates on the property and opens the comparison view (`GET /api/v1/properties/:property_id/compare?ids=...`).
- Displays aligned tabular columns (`tabular-nums`):
  - Verified Monthly Net Income & Rent-to-Income Ratio (e.g., `3.8x` vs `3.1x`)
  - Employment Stability (`12/12 AFP` vs `5/12 AFP`)
  - Commercial Status (`Sin morosidades` vs `1 alerta`)
  - *Complemento de Renta* / *Aval* status
  - Desired move-in date & Pets
  - Active `red` / `amber` alert count (excluding broker-dismissed alerts, shown with a *"Revisado"* indicator)

---

## 2. Acceptance Criteria (Given / When / Then)

1. **Tailored Missing-Doc WhatsApp Reminder:**
   - **Given** an `incomplete_docs` application where `cedula` and `liquidacion` are `valid` but `afp_12m` and `dicom_cmf` are missing,
   - **When** the broker calls `GET /api/v1/applications/:id/missing-docs-message`,
   - **Then** `message_text` lists **only** `Certificado de 12 cotizaciones AFP` and `Informe Comercial (Dicom / CMF)` plus the `/apply/:resumeToken` URL.
2. **Broker Alert Override:**
   - **Given** an `amber` verification check on an application owned by the broker,
   - **When** the broker submits `PATCH /api/v1/applications/:id/checks/:check_id` with `broker_dismissed = true` and `broker_override_note = "Bono anual confirmado"`,
   - **Then** the check persists both fields and displays as *"Revisado / Aclarado"* without deleting the original signal.
3. **Side-by-Side Comparison:**
   - **Given** 2 applications for the same property,
   - **When** `GET /api/v1/properties/:id/compare?ids=a,b` is called,
   - **Then** both candidates are returned with verified ratio, AFP continuity, commercial status, and active alert counts.
