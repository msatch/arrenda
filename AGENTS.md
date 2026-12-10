# AGENTS.md — Arrendatario Express

## Context Pointers
- [`FOUNDATION.md`](FOUNDATION.md) — Read when deciding product scope, Chilean rental domain rules, user personas, UI tone, pricing, or whether a feature belongs in V1.
- [`TECHNICAL_ROADMAP.md`](TECHNICAL_ROADMAP.md) — Read when choosing stack, modifying database schema, defining module contracts, or picking up a build phase.

## Project Invariants
- **Chilean Spanish UI:** All user-facing copy, labels, WhatsApp templates, and PDFs use natural Chilean real-estate Spanish (`arriendo`, `gastos comunes`, `liquidación de sueldo`, `renta líquida`, `renta imponible`, `cotizaciones AFP`, `Carpeta Tributaria SII`, `complemento de renta`, `aval`, `UF`, `RUT`).
- **Deterministic financial & fraud math:** Compute income ratios, RUT validation, date freshness, and Liquidación ↔ AFP cross-checks in pure, unit-tested TypeScript. Reserve LLMs strictly for unstructured document extraction and classification.
- **Objective verification framing:** Present alerts as verifiable signals for broker review (`"Empleador en liquidación difiere de AFP"`), phrasing verdicts as decision support rather than legal credit-bureau rejections.
- **Privacy by default:** Store applicant documents in private buckets served only via short-lived signed URLs, enforce `broker_id` row-level security, and honor the 30-day raw-document retention policy.
- **Strict V1 scope:** Build only the 5 core modules defined in `FOUNDATION.md`; keep CRM multiposting, Equifax API reselling, lease signing, and Meta WhatsApp Business API bots deferred to V2.
