# AGENTS.md — Arrendatario Express

## Context Pointers
- [`docs/HANDOFF.md`](docs/HANDOFF.md) — Read at session start for live `prod` AWS endpoints/IDs, SSM secret activation, and prioritized next-session backlog.
- [`FOUNDATION.md`](FOUNDATION.md) — Read when deciding product scope, Chilean rental domain rules, personas, UI tone, pricing tiers, or V1 boundaries.
- [`TECHNICAL_ROADMAP.md`](TECHNICAL_ROADMAP.md) — Read when checking phase delivery status, modifying the 8-table PostgreSQL + DynamoDB data model, or reviewing stack choices.
- [`specs/README.md`](specs/README.md) — Read when changing `/api/v1/*` wire DTOs ([`specs/00-api-contracts.md`](specs/00-api-contracts.md)) or module acceptance criteria (`01`–`06`).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Read when modifying Clean Architecture layers, S3/DynamoDB/RDS ownership, `/arrenda/prod/*` SSM parameters, or Ley 21.719 controls.
- [`docs/CICD.md`](docs/CICD.md) — Read when editing `.github/workflows/`, ARM64 `cargo-lambda` builds, AWS OIDC roles, RDS snapshots, or rollback procedures.

## Testing

Follow [the TDD strategy](docs/TDD.md) for features and fixes. Reproduce the behavior with a failing automated test first, implement the change, then run the affected package checks. Include the regression test in the same PR.

## Project Invariants
- **Chilean Spanish UI:** Write all user-facing copy, labels, WhatsApp templates, alerts, and Ficha views in natural Chilean real-estate Spanish (`arriendo`, `gastos comunes`, `liquidación de sueldo`, `renta líquida`, `renta imponible`, `cotizaciones AFP`, `Carpeta Tributaria SII`, `complemento de renta`, `aval`, `UF`, `RUT`).
- **Deterministic financial & fraud math:** Compute income ratios, RUT Modulo-11 validation, date freshness, AFP continuity, and Liquidación ↔ AFP cross-checks in pure, unit-tested Rust (`backend/src/domain/chile/`). Reserve Multimodal LLMs (`backend/src/infrastructure/llm/`) strictly for unstructured document classification and JSON field extraction.
- **Objective verification framing:** Present alerts as verifiable signals (`pass` | `amber` | `red`) for broker judgment (`"Empleador en liquidación difiere de AFP"`), phrasing verdicts as decision support rather than credit-bureau rejections.
- **Privacy by default (Ley 21.719):** Keep all S3 buckets private (`BlockPublicAccess.BLOCK_ALL`) served via short-lived presigned URLs, scope every relational query and S3 key by `broker_id`, enforce signed `view_token` checks on PIN-protected Fichas, and preserve the 30-day raw-document retention lifecycle.
- **Single `prod` stack & wire parity:** Keep all AWS resources in `arrenda-stack-prod` tagged `"Name": "arrenda-stack-{resource_name}"`, pre-seed only the 5 `SecureString` secrets via `scripts/bootstrap-ssm.{sh,ps1}` (leaving the 8 `String` params CDK-owned), and keep Rust HTTP DTOs aligned 1-to-1 with `frontend/src/shared/types/domain.ts`.
- **Strict V1 scope:** Maintain only the 5 core modules + Phase 6 billing/retention/calculator defined in `FOUNDATION.md`; keep CRM multiposting, paid Equifax API reselling, lease e-signing, and Meta WhatsApp Business API bots deferred to V2.
