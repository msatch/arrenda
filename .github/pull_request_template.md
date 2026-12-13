## Summary
<!-- Briefly describe what changed and why. -->

## Scope
- [ ] `backend/` (Rust ARM64 Lambdalith / SQL migrations)
- [ ] `infra/` (AWS CDK TypeScript)
- [ ] `frontend/` (React + Vite + MUI SPA)
- [ ] `docs/` or CI/CD

## Test evidence
<!-- See docs/TDD.md. For refactors cite existing coverage. For docs describe verification. -->
- Behavior and test name
- Failure observed before the change
- Passing commands and results on the proposed commit

## Checklist

### Code Quality & Tests
- [ ] Changes are focused, clean, and adhere to V1 scope boundaries (`FOUNDATION.md` §7)
- [ ] Deterministic financial/fraud math (income ratios, RUT validation, Liquidación ↔ AFP cross-checks) is unit-tested
- [ ] Relevant CI checks pass (`cargo fmt/clippy/test`, `cdk synth/test`, `pnpm typecheck/test/build`)

### Infrastructure & Cost (if `infra/` changed)
- [ ] Reviewed `npx cdk diff` for unintended resource replacements or data loss
- [ ] No new always-on / high-cost AWS resources introduced without justification

### Domain & Privacy Invariants (`AGENTS.md`)
- [ ] All user-facing copy uses natural Chilean real-estate Spanish (`arriendo`, `gastos comunes`, `liquidación de sueldo`, `renta líquida`, `cotizaciones AFP`, `aval`, `UF`, `RUT`)
- [ ] Automated alerts are framed as objective verification signals for broker review (never legal credit-bureau rejections)
- [ ] Applicant documents remain in private S3 buckets via short-lived signed URLs, with `broker_id` isolation and 30-day retention respected
- [ ] Zero hardcoded secrets or long-lived AWS credentials
