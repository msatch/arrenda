# Test-driven development strategy

Every feature and bug fix ships with automated evidence of the behavior in the same pull request. Reviewers should be able to identify which test would catch a regression.

## One behavior at a time

1. **Red** — Turn an acceptance criterion or bug report into a small, observable example. Run the focused test on the old code. Confirm the failure shows the missing behavior. Fix broken setup before continuing.
2. **Green** — Make the smallest change that passes the example. Add separate examples for relevant boundaries, invalid input and access denial.
3. **Refactor** — Simplify with the tests passing. Run all checks for every affected package on the exact commit being proposed. Record the failing assertion and passing commands in the PR.
4. **Review** — Ask whether reverting the behavior would fail a test. For behavior-preserving refactors, cite existing tests or add characterization tests first. For documentation-only changes, describe the checks performed.

## Choose the smallest test that can catch the failure

| Change | Where to start | Example |
| --- | --- | --- |
| Chilean verification rules | Rust unit tests in `backend/src/domain/chile/` | Test just below and exactly at the income threshold with fixed dates and amounts. |
| API or persistence | `backend/tests/api_integration.rs` and repository tests | Check the response and persisted state. Include a different broker attempting the same operation. Exercise SQL changes against disposable PostgreSQL. |
| UI or API client | Vitest and Testing Library beside the feature | Drive the form, check the serialized request and assert visible feedback. Stub the network boundary. |
| Infrastructure | CDK assertions and synthesis in `infra/` | Assert private buckets and the 30-day document expiration rule. |

For wire changes, update the spec, Rust DTO, TypeScript types and both sides' tests together. Use synthetic data. Keep live AWS, payments and model calls out of unit tests.

## Worked example

From `frontend/`, run `pnpm test BrokerFlow -t 'saves only supported broker profile fields'`. Before the fix, saving a name also sent `tax_rut` and `razon_social` to an API that supported neither. The regression test checks the complete PATCH body. When the API gains new fields, extend this example alongside the server tests.

## Before merge

Use Node 22 and pnpm 9 for the frontend. Run each row from its package directory.

| Package | Checks |
| --- | --- |
| frontend | `pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm build` |
| backend | `cargo clippy --all-targets -- -D warnings && cargo test && cargo fmt --check` |
| infra | `npm ci && npm run build && npm test && npx cdk synth` |

If local edits are only partly committed, use a clean worktree to verify the proposed commit. Uncommitted type declarations can hide broken builds.

## Merge policy

Every change to `main` goes through a pull request. The required `CI gate` runs even when package jobs fail or skip. It checks change detection and requires success for each selected package. Documentation-only PRs still run the gate tests. Run them locally from the repository root with `node --test .github/scripts/ci-gate.test.mjs`.

Use the PR template to record the failing example and passing checks. Review test relevance before merging. CI verifies job results and cannot establish test-first order. Each month, review escaped defects and flaky tests to prioritize missing regression cases.
