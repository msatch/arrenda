# Spec 03 — Module 3: Automated Extraction & Deterministic Cross-Verification Engine

> **Product Reference:** `FOUNDATION.md` §6 (Module 3).
> **Core Invariant:** LLMs are used **strictly** for unstructured document classification and field extraction. Every financial ratio, RUT validation, date freshness check, and **Liquidación ↔ AFP** anti-fraud cross-check runs in **pure, 100% unit-tested Rust** (`backend/src/domain/chile/`).

---

## 1. Document Extraction Architecture (Port & Adapters)

### 1.1 `DocumentExtractor` Domain Port (`backend/src/domain/ports.rs`)
```rust
#[async_trait]
pub trait DocumentExtractor: Send + Sync {
    async fn classify_upload(&self, input: &UploadSanityInput) -> Result<SanityCheckResult, DomainError>;
    async fn extract_document(&self, input: &DocumentExtractionInput) -> Result<ExtractionResult, DomainError>;
}
```

### 1.2 Adapters
1. **HTTP Multimodal LLM Adapter (`infrastructure/llm/`):**
   - Uses `/arrenda/{stage}/llm/api-key` (SSM `SecureString`, env `LLM_API_KEY`).
   - Sends PDF/image bytes with strict JSON Schema output matching Spec 00 §5.
   - Updates DynamoDB `JOB#<document_id>` (`queued` → `processing` → `completed` | `failed`) and writes structured `extractions` row in PostgreSQL.
2. **Deterministic Local / Mock Extractor (`infrastructure/llm/mock.rs`):**
   - Enabled automatically when `LLM_API_KEY` is unset (local dev, CI, unit/integration tests).
   - Returns deterministic Chilean fixtures keyed by filename/metadata so the full end-to-end pipeline runs offline with zero API cost.

### 1.3 Instant Upload Sanity Check
On `POST /api/v1/public/documents/:id/complete`:
- **Unreadable/Blurry:** Marks `upload_status = 'rejected_unreadable'` with Chilean Spanish `rejection_reason` (*"El documento no es legible o está borroso. Por favor súbelo nuevamente con buena iluminación."*).
- **Wrong Document Type:** Marks `upload_status = 'wrong_type'` (e.g., *"Este archivo corresponde a una Cédula de Identidad, pero fue subido en Certificado AFP."*).
- **Missing Sequential Months (Liquidaciones):** Accepts the file (`valid`), and returns non-blocking `sanity_feedback` (e.g., *"Detectamos liquidaciones de Septiembre y Octubre; falta Noviembre."*).

---

## 2. Deterministic Verification & Anti-Fraud Rules (`backend/src/domain/chile/`)

Every check produces a `VerificationCheck` with `check_code`, `severity` (`pass` | `amber` | `red`), objective Chilean Spanish `title`, and factual `detail`.

| `check_code` | Rule & Math | `pass` | `amber` | `red` |
|---|---|---|---|---|
| `INCOME_RATIO` | `threshold = rent_clp + (include_gc ? common_expenses_clp : 0)` (converting UF via configured UF value). Computes both **average** and **minimum** recent monthly `net_salary_clp` (summing `co_applicant` if `allow_co_applicant = true`). | `avg_ratio >= multiplier` AND `min_ratio >= multiplier * 0.90` | `avg_ratio >= multiplier` but `min_ratio < multiplier * 0.90` (variable bonus dependency) OR `avg_ratio >= multiplier * 0.85` | `avg_ratio < multiplier * 0.85` |
| `LIQUIDACION_AFP_EMPLOYER` | Compares normalized Employer RUT on each `liquidacion` against `afp_12m` period for the same `period_ym`. | All matched periods have identical Employer RUT | Period missing in AFP (recent month not yet posted) | Employer RUT differs for the same period (*"RUT del empleador en liquidación (76.111.222-3) difiere del registrado en AFP (77.999.888-K) para 2026-10."*) |
| `LIQUIDACION_AFP_TAXABLE` | Compares `taxable_salary_clp` (*renta imponible*) on `liquidacion` vs `afp_12m` for matching `period_ym`. Tolerance: `±5%` (accounts for *tope imponible* / rounding). | Difference ≤ 5% across all matched periods | Difference > 5% and ≤ 15% | Difference > 15% (*"La renta imponible en liquidación de 2026-10 ($2.100.000) difiere en 55% respecto de la cotización AFP ($1.350.000)."*) |
| `IDENTITY_CONSISTENCY` | Validates Modulo-11 RUT check-digit and compares normalized RUT + full name across `cedula`, `liquidacion`, `afp_12m`, and `dicom_cmf`. | All documents have valid RUT and matching identity | Minor name variation (e.g., missing second surname) with identical RUT | Invalid RUT check-digit OR mismatched RUT across documents |
| `AFP_CONTINUITY_TENURE` | Counts paid months in last 12 AFP periods and checks unpaid (`declared_unpaid`) periods and job tenure vs `property.rules.min_tenure_months`. | ≥ `min_tenure_months` paid, 0 unpaid periods | 1–2 gap months or 1 `declared_unpaid` period | Tenure < `min_tenure_months` OR ≥ 3 gap/unpaid months |
| `DOC_FRESHNESS_INTEGRITY` | Checks `cedula.expiry_date`, `dicom_cmf.report_date` (>30 days old), missing sequential paystubs, and suspicious `pdf_producer` metadata (e.g., Photoshop, Canva, ILovePDF, Sejda). | All docs current and clean metadata | Commercial report 31–45 days old OR missing 1 sequential month | Expired Cédula, commercial report >45 days old, OR suspicious PDF editor metadata detected |
| `COMMERCIAL_STATUS` | Evaluates `dicom_cmf.active_adverse_records` and `total_overdue_clp`. | `0` active adverse records and `$0` overdue | Small overdue amount (`<= $100.000 CLP`) or single historical alert | `active_adverse_records >= 1` with overdue `> $100.000 CLP` |

> **Objective Framing Invariant:** Every `amber`/`red` message must describe the factual discrepancy for broker review—never `"Postulante rechazado por fraude"` or credit-bureau legal conclusions.

---

## 3. Anonymized Synthetic Chilean Test Fixtures

Unit tests in `backend/src/domain/chile/` must cover at least 4 anonymized synthetic cases:
1. **Clean Dependent (`pass`):** Valid RUT, 3.6x net income, 12/12 paid AFP matching Employer RUT & *renta imponible* within 2%, clean Dicom (<15 days).
2. **Tampered Paystub (`red`):** Paystub *renta imponible* `$2.100.000` vs AFP `$1.350.000` (+55%) and `pdf_producer = "Adobe Photoshop"` → triggers `LIQUIDACION_AFP_TAXABLE` (`red`) and `DOC_FRESHNESS_INTEGRITY` (`red`).
3. **Employer Mismatch + Bonus Volatility (`red` / `amber`):** Different Employer RUT between paystub and AFP + high one-off bonus causing `min_ratio < multiplier * 0.90`.
4. **Complemento de Renta (`pass`):** Primary (`2.0x`) + Co-applicant (`1.6x`) = `3.6x` combined meeting `3.0x` rule with `include_gc = true`.

---

## 4. Acceptance Criteria (Given / When / Then)

1. **Liquidación ↔ AFP Discrepancy Detected:**
   - **Given** an extracted `liquidacion` for `2026-10` with `taxable_salary_clp = 2_100_000` and an `afp_12m` period for `2026-10` with `taxable_salary_clp = 1_350_000`,
   - **When** `run_verification_checks` executes,
   - **Then** it emits `check_code = "LIQUIDACION_AFP_TAXABLE"`, `severity = "red"`, with objective Chilean Spanish detail citing both amounts.
2. **Complemento de Renta Math:**
   - **Given** `rent_amount = 700_000`, `common_expenses_clp = 100_000`, `include_gc = true`, `income_multiplier = 3.0` (`threshold = 2_400_000`), and two co-applicants earning `1_400_000` + `1_200_000` (`2_600_000`),
   - **When** `run_verification_checks` executes,
   - **Then** `INCOME_RATIO` is `pass` with ratio `3.25x`.
3. **Offline Testability:**
   - **Given** `LLM_API_KEY` is not set,
   - **When** `cargo test` runs,
   - **Then** all deterministic verification and mock extraction tests pass with zero network calls.
