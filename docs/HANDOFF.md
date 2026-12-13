# Session Handoff — Arrendatario Express (`arrenda`)

> **Last Updated:** 2026-12-12  
> **Repository:** `git@github.com:msatch/arrenda.git` (`main`)  
> **Local Workspace:** `/home/matias/arrenda` (WSL2 Linux)  
> **Production Status:** **LIVE** (`arrenda-stack-prod` in `us-east-1`, CI + Deploy Prod green)

---

## 1. Where Things Stand

All **Phases 0–6** of the V1 roadmap ([`TECHNICAL_ROADMAP.md`](../TECHNICAL_ROADMAP.md)) and all **7 specifications** ([`specs/README.md`](../specs/README.md)) are implemented, contract-aligned end-to-end between Rust and React/TypeScript, covered by automated tests, and deployed to AWS production:

- **Phase 0 (Foundation):** Single AWS CDK stack (`arrenda-stack-prod`) with 5 modular constructs (`Network`, `Data`, `Storage`, `Backend`, `Frontend`), `ResourceNameTagger` aspect, SecureString-only SSM bootstrap scripts (`scripts/bootstrap-ssm.{sh,ps1}`), SQLx PostgreSQL migrations (`0001`–`0004`), and GitHub Actions OIDC CI/CD (`.github/workflows/{ci,deploy-prod}.yml`).
- **Module 1 (Broker & 30s Property Funnel):** RFC 8725 hardened HS256 JWT auth (`/register`, `/login`) + Google OAuth 2.0 / OpenID Connect with PKCE (`S256`), `HttpOnly; SameSite=Lax` anti-CSRF cookie binding, RS256 JWKS verification, and 60s single-use ticket exchange (`/auth/google/{start,callback,exchange}`), broker branding profile + private S3 logo upload & `/api/v1/public/branding/:broker_id/:filename` presigned redirect, Chilean screening defaults (`3x`, *complemento*, *aval*, tenure, required docs), SSRF-safe best-effort portal URL metadata prefill, public `/p/:slug` link, and 1-click WhatsApp invite templates.
- **Module 2 (Guided Applicant & Delegate Intake):** 60-second pre-qualification with deterministic soft-filtering, Ley 21.719 consent persistence, dynamic Chilean document checklists with *"¿Dónde lo descargo?"* tips, isolated private delegate links (`/delegate/:delegateToken`) for *Co-postulante* and *Aval*, direct-to-S3 presigned uploads, and save-and-resume (`/apply/:resumeToken`).
- **Module 3 (Extraction & Deterministic Verification Engine):** `LlmVisionExtractor` supporting Google Gemini (`AIza...`) and OpenAI-compatible Vision (`sk-...` / `LLM_API_URL`) with strict JSON schemas, S3 object byte loading, DynamoDB `JOB#<docId>` tracking, missing sequential *liquidación* month feedback, offline `MockDocumentExtractor` fallback, and 100% deterministic Rust verification rules (`INCOME_RATIO`, `LIQUIDACION_AFP_EMPLOYER`, `LIQUIDACION_AFP_TAXABLE`, `IDENTITY_CONSISTENCY`, `AFP_CONTINUITY_TENURE`, `DOC_FRESHNESS_INTEGRITY`, `COMMERCIAL_STATUS`).
- **Module 4 (Broker Triage & Comparison):** Per-property pipeline board (`/dashboard/properties/:id`), tailored 1-click missing-documents WhatsApp reminder (`wa.me` + copy), split-screen PDF/image presigned review workspace (`/dashboard/applications/:id`) with alert dismissal/override notes, manual stage selector, 0-credit Ficha preview modal, and 2–4 candidate side-by-side comparison table (`/dashboard/properties/:id/comparar`).
- **Module 5 (Branded Ficha del Postulante & Landlord Portal):** Print-ready single-page A4/Letter executive Ficha (`/ficha/:shareToken`), optional 4–6 digit PIN gate with DynamoDB rate limiting and signed `view_token` enforcement on `/bundle` and `/decision`, standardized supporting-folder filenames (`01_Cedula.pdf`, `02_Liquidaciones_1.pdf`, `03_AFP_12m.pdf`, `05_Dicom_CMF.pdf`), subtle tier-aware growth footer, and 1-click landlord decision buttons.
- **Phase 6 (Billing, Ley 21.719 Retention & Lead-Magnet):** 3-credit free trial gating (`402 INSUFFICIENT_CREDITS`), `/dashboard/planes` (`BillingPage`) + `/checkout/:provider/:checkoutId` (`CheckoutStatusPage`), HMAC-SHA256 signed & DynamoDB-idempotent Mercado Pago / Flow.cl webhooks (preserving active subscription tiers on `prepago` top-ups), 30-day S3 lifecycle deletion + daily `04:00 UTC` EventBridge metadata reconciliation, and public `/calculadora` SEO lead-magnet.

---

## 2. Live Production Environment (`us-east-1`)

| Component | Identifier / Endpoint | Notes |
|---|---|---|
| **Primary Custom Domain (Umbral)** | `https://umbralarriendo.com` (`www.umbralarriendo.com` → 301) | Route 53 Hosted Zone `Z05545541JRXOCIKVVLWI` + DNS-validated ACM TLS (`us-east-1`) |
| **CloudFront Origin Domain** | `https://d3mqmcxdijt5qh.cloudfront.net` | 301-redirects SPA visits to `https://umbralarriendo.com`; proxies `/api/*` |
| **Health Check** | `https://umbralarriendo.com/api/v1/health` | Expect `"status": "ok"`, `"database_configured": true` |
| **CloudFront Distribution ID** | `E1F99U9ASF3WRT` | Invalidated automatically by `deploy-prod.yml` |
| **API Gateway HTTP API v2** | `https://l7aiglnvt6.execute-api.us-east-1.amazonaws.com` | Direct API origin behind CloudFront |
| **Lambda Function** | `arrenda-prod-api` | Rust ARM64 `provided.al2023`, 512 MB, 30s timeout |
| **EventBridge Retention Rule** | `arrenda-prod-retention-schedule` | Daily `cron(0 4 * * ? *)` (`source: "arrenda.retention"`) |
| **RDS PostgreSQL 16** | `arrenda-prod-pg` (`db.t4g.micro`) | `rds.force_ssl=1`, zero-NAT mode (`privateRds: false`), SQLx migrations auto-run on cold start |
| **DynamoDB State Table** | `arrenda-prod-state` | `PAY_PER_REQUEST`, `pk`/`sk` + `GSI1` + `ttl` + PITR |
| **S3 Frontend Bucket** | `arrenda-stack-prod-frontendfrontendassetsbucketcab-mznvokcflscz` | Private, CloudFront OAC |
| **S3 Applicant Docs Bucket** | `arrenda-stack-prod-storageapplicantdocsbucket796b8-aqocnpl82vco` | Private, 30-day S3 Lifecycle expiration (`ley-21719-30-day-retention`) |
| **S3 Fichas & Logos Bucket** | `arrenda-stack-prod-storagefichasbucket36280a75-ssoj4lqru2vu` | Private, presigned PUT/GET & `/api/v1/public/branding/*` redirect |
| **SSM Parameter Prefix** | `/arrenda/prod/*` | 8 CDK-owned `String` params + 5 pre-seeded `SecureString` secrets |

---

## 3. Recommended Next-Session Priorities

### Priority 1 — Activate Real Multimodal LLM API Key in Production SSM
`/arrenda/prod/llm/api-key` currently holds the bootstrap placeholder `CHANGE_ME_LLM_API_KEY`, so `arrenda-prod-api` uses `MockDocumentExtractor` ($0 variable cost). `LlmVisionExtractor` is already deployed and auto-detects **Google Gemini** (`AIza...`, default `gemini-2.5-flash`) or **OpenAI-compatible Vision** (`sk-...`, default `gpt-4o-mini`):

```bash
# Set real Gemini or OpenAI API key in SSM SecureString
aws ssm put-parameter \
  --region us-east-1 \
  --name "/arrenda/prod/llm/api-key" \
  --type "SecureString" \
  --value "<YOUR_GEMINI_OR_OPENAI_API_KEY>" \
  --overwrite

# Force a fresh Lambda cold start so AppConfig reloads SSM parameters immediately
aws lambda update-function-configuration \
  --region us-east-1 \
  --function-name arrenda-prod-api \
  --description "Reload SSM config $(date -u +%Y-%m-%dT%H:%M:%SZ)"
```

*(Optional env overrides on `arrenda-prod-api`: `LLM_PROVIDER=gemini|openai`, `LLM_MODEL=...`, `LLM_API_URL=...`.)*

### Priority 1B — Activate Google OAuth 2.0 Web Client Credentials in GCP & AWS SSM
Google Sign-In (*"Continuar con Google"*) is implemented end-to-end with OAuth 2.0 Authorization Code + PKCE (`S256`), `HttpOnly; SameSite=Lax` CSRF binding, Google RS256 JWKS verification, and single-use ticket exchange. Because Google Auth Platform does not expose a `gcloud` API for consumer/Workspace Web Application OAuth 2.0 Client IDs (`gcloud iam oauth-clients` is Workforce Identity Federation only, and `gcloud iap oauth-clients` was retired in March 2026):

1. Open **Google Auth Platform → Clients** in Google Cloud Console (e.g. project `macro-incline-418800` or `to1-501122`):  
   `https://console.cloud.google.com/auth/clients?project=macro-incline-418800`
2. Configure **Branding** (`https://console.cloud.google.com/auth/branding?project=macro-incline-418800`) if not yet set, then click **Create Client → Web application**:
   - **Authorized domains (Branding):** `umbralarriendo.com`
   - **Authorized JavaScript origins:** `https://umbralarriendo.com` and `http://localhost:5173`
   - **Authorized redirect URIs:** `https://umbralarriendo.com/api/v1/auth/google/callback` and `http://localhost:5173/api/v1/auth/google/callback` *(or `http://localhost:8080/api/v1/auth/google/callback` when proxying directly)*
3. Store the Client ID and Client Secret in AWS SSM Parameter Store (`us-east-1`):

```bash
aws ssm put-parameter \
  --region us-east-1 \
  --name "/arrenda/prod/auth/google-client-id" \
  --type "SecureString" \
  --value "<YOUR_GOOGLE_WEB_CLIENT_ID>.apps.googleusercontent.com" \
  --overwrite

aws ssm put-parameter \
  --region us-east-1 \
  --name "/arrenda/prod/auth/google-client-secret" \
  --type "SecureString" \
  --value "<YOUR_GOOGLE_WEB_CLIENT_SECRET>" \
  --overwrite

aws lambda update-function-configuration \
  --region us-east-1 \
  --function-name arrenda-prod-api \
  --description "Reload Google OAuth SSM config $(date -u +%Y-%m-%dT%H:%M:%SZ)"
```

### Priority 2 — End-to-End Production Smoke Test & GTM Demo Recording (`FOUNDATION.md` §9–10)
1. Register a real broker account on `https://d3mqmcxdijt5qh.cloudfront.net/register` and upload a broker logo on `/dashboard/perfil`.
2. Create a sample Chilean rental property on `/dashboard/properties/new` and open `/p/:slug` from a mobile viewport.
3. Upload anonymized sample Chilean documents (`Cédula`, 3 `Liquidaciones`, `Certificado AFP 12m`, `Informe CMF`) + 1 *Aval* via `/delegate/:delegateToken`.
4. Verify extracted figures, dismiss an amber signal with a broker note on `/dashboard/applications/:id`, generate a PIN-protected Ficha, and record the 20-second WhatsApp demo clip for broker outreach.

### Priority 3 — Live Mercado Pago / Flow.cl Hosted Checkout API Integration
- Webhook signature verification (`X-Webhook-Signature` against `/arrenda/prod/billing/webhook-secret`), DynamoDB idempotency, 402 credit gating, and `/checkout/:provider/:checkoutId` are complete.
- Before onboarding paying brokers, add Mercado Pago Preferences API (`POST https://api.mercadopago.com/checkout/preferences`) and/or Flow.cl (`POST https://www.flow.cl/api/payment/create`) credentials under `/arrenda/prod/billing/*` so `POST /api/v1/billing/checkout` returns the live hosted gateway payment URL and maps the provider's native webhook payload into `process_billing_webhook`.

### Priority 4 — Custom Domain & TLS (`arrendatarioexpress.cl`)
- Request a free public ACM certificate in `us-east-1` for `app.arrendatarioexpress.cl` (and/or root domain).
- Pass `domainNames` + `certificate` to `cloudfront.Distribution` in `infra/lib/constructs/frontend-construct.ts`, so `/arrenda/prod/app/cloudfront-url` and generated WhatsApp magic links use the branded `.cl` domain.

### Priority 5 — Optional Polish Backlog
- **Frontend Route Code-Splitting:** Wrap route elements in `React.lazy` inside `frontend/src/app/router.tsx` (or configure `build.rollupOptions.output.manualChunks` in `frontend/vite.config.ts`) to bring the initial JS chunk (~727 kB minified / ~217 kB gzip) under 500 kB.
- **Daily UF Rate Lookup:** Currently UF conversions default to `$38.500 CLP` (editable on `/calculadora`). Optionally cache daily UF from `mindicador.cl/api/uf` in DynamoDB (`CONFIG#UF`, 24h TTL) with `$38.500` fallback.
- **GitHub Actions Node 24 Runner Cleanup:** Upgrade `actions/checkout`, `actions/setup-node`, `dorny/paths-filter`, and `goto-bus-stop/setup-zig` tags as upstream Node 24 releases stabilize to silence runner deprecation annotations.

---

## 4. Local Workstation & Git Notes (WSL2 Linux)

- **Active Workspace:** Open `/home/matias/arrenda` directly as the active workspace in Antigravity.
- **Git Remote & Auth:**
  - `origin` is configured as `git@github.com:msatch/arrenda.git`.
  - In an interactive terminal with your SSH key passphrase:
    ```bash
    eval "$(ssh-agent -s)" && ssh-add ~/.ssh/id_ed25519
    git pull
    git push
    ```
  - GitHub CLI (`gh`) is also authenticated (`msatch`) for HTTPS git operations, workflow monitoring (`gh run list`, `gh run watch`), and PRs.
- **Local Verification Commands (mirroring `.github/workflows/ci.yml`):**
  ```bash
  # 1. Backend (Rust 1.100+)
  cargo fmt --manifest-path backend/Cargo.toml -- --check
  cargo clippy --manifest-path backend/Cargo.toml --all-targets -- -D warnings
  cargo test --manifest-path backend/Cargo.toml

  # 2. Frontend (React + TypeScript + Vite + MUI)
  pnpm --dir frontend typecheck
  pnpm --dir frontend test
  pnpm --dir frontend build

  # 3. Infrastructure (AWS CDK v2)
  npm --prefix infra run build
  npm --prefix infra test
  npx --prefix infra cdk synth
  ```
