# CI/CD Plan & Operational Runbook — Arrendatario Express

This document defines the GitHub Actions CI/CD architecture, one-time AWS OIDC setup, secrets policy, build/caching strategy, database migration safety, frontend deployment, and rollback procedures for the `msatch/arrenda` monorepo.

---

## 1. Pipeline Architecture

```mermaid
flowchart LR
    subgraph PR["Pull Request / Push to main (ci.yml)"]
        PF["dorny/paths-filter"]
        PF -->|backend/**| BE["Rust: fmt, clippy, test"]
        PF -->|infra/**| INF["CDK: build, test, synth"]
        PF -->|frontend/**| FE["SPA: typecheck, test, build"]
    end

    subgraph DEV["Push to main / workflow_dispatch (deploy-dev.yml)"]
        D_OIDC["AWS OIDC (dev role)"] --> D_RUST["cargo-lambda build --release --arm64"]
        D_RUST --> D_CDK["cdk deploy arrenda-stack-dev -c stage=dev"]
        D_CDK --> D_FE["pnpm build + S3 sync + CloudFront invalidation"]
    end

    subgraph PROD["Tag v* / workflow_dispatch (deploy-prod.yml)"]
        P_GATE["GitHub Env: prod (Manual Approval)"] --> P_OIDC["AWS OIDC (prod role)"]
        P_OIDC --> P_SNAP["RDS Pre-Deploy Snapshot"]
        P_SNAP --> P_RUST["cargo-lambda build --release --arm64"]
        P_RUST --> P_CDK["cdk deploy arrenda-stack-prod -c stage=prod"]
        P_CDK --> P_FE["pnpm build + S3 sync + CloudFront invalidation"]
    end

    PR -->|Merge to main| DEV
    DEV -->|Cut release tag v*| PROD
```

### Workflow Inventory
| Workflow | File | Trigger | AWS Auth | Concurrency |
|---|---|---|---|---|
| **CI** | `.github/workflows/ci.yml` | `pull_request` (`main`), `push` (`main`) | None | Cancel in-progress per ref |
| **Deploy Dev** | `.github/workflows/deploy-dev.yml` | `push` (`main`), `workflow_dispatch` | OIDC (`AWS_ROLE_ARN_DEV`) | Queue (`cancel-in-progress: false`) |
| **Deploy Prod** | `.github/workflows/deploy-prod.yml` | `push` tags (`v*`), `workflow_dispatch` | OIDC (`AWS_ROLE_ARN_PROD`) | Queue (`cancel-in-progress: false`) |

---

## 2. One-Time AWS OIDC & IAM Role Setup

We authenticate GitHub Actions to AWS using **OpenID Connect (OIDC)** (`aws-actions/configure-aws-credentials@v4`). **Zero long-lived AWS IAM access keys** are created or stored in GitHub.

### 2.1 Create the GitHub OIDC Identity Provider (Once per AWS Account)

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com
```

### 2.2 Create Scoped Deploy Roles (`dev` and `prod`)

Replace `<AWS_ACCOUNT_ID>` with your 12-digit AWS account ID.

#### Dev Deploy Role (`arrenda-github-deploy-dev`)
Allows assumption **only** from `msatch/arrenda` when running in the `dev` environment or on branch `main`:

```bash
cat > trust-dev.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<AWS_ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:msatch/arrenda:environment:dev"
        }
      }
    }
  ]
}
EOF

aws iam create-role \
  --role-name arrenda-github-deploy-dev \
  --assume-role-policy-document file://trust-dev.json
```

#### Prod Deploy Role (`arrenda-github-deploy-prod`)
Allows assumption **only** from `msatch/arrenda` when running in the `prod` environment (which enforces required reviewer approval in GitHub):

```bash
cat > trust-prod.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<AWS_ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:msatch/arrenda:environment:prod"
        }
      }
    }
  ]
}
EOF

aws iam create-role \
  --role-name arrenda-github-deploy-prod \
  --assume-role-policy-document file://trust-prod.json
```

### 2.3 Least-Privilege IAM Policy Recommendations

Rather than attaching `AdministratorAccess` to the GitHub deploy roles, grant only what CDK bootstrap assumption, frontend publishing, and RDS snapshotting require:

```bash
cat > deploy-policy.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AssumeCDKBootstrapRoles",
      "Effect": "Allow",
      "Action": "sts:AssumeRole",
      "Resource": "arn:aws:iam::<AWS_ACCOUNT_ID>:role/cdk-*"
    },
    {
      "Sid": "ReadStackOutputs",
      "Effect": "Allow",
      "Action": "cloudformation:DescribeStacks",
      "Resource": "arn:aws:cloudformation:*:<AWS_ACCOUNT_ID>:stack/arrenda-stack-*/*"
    },
    {
      "Sid": "SyncFrontendBucket",
      "Effect": "Allow",
      "Action": [
        "s3:ListBucket",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": [
        "arn:aws:s3:::arrenda-*-storage-frontendassetsbucket*",
        "arn:aws:s3:::arrenda-*-storage-frontendassetsbucket*/*"
      ]
    },
    {
      "Sid": "InvalidateCloudFront",
      "Effect": "Allow",
      "Action": "cloudfront:CreateInvalidation",
      "Resource": "arn:aws:cloudfront::<AWS_ACCOUNT_ID>:distribution/*"
    },
    {
      "Sid": "ReadSSMStageParameters",
      "Effect": "Allow",
      "Action": "ssm:GetParameter",
      "Resource": "arn:aws:ssm:*:<AWS_ACCOUNT_ID>:parameter/arrenda/*"
    },
    {
      "Sid": "CreateRDSSnapshots",
      "Effect": "Allow",
      "Action": [
        "rds:CreateDBSnapshot",
        "rds:DescribeDBSnapshots"
      ],
      "Resource": "*"
    }
  ]
}
EOF

aws iam put-role-policy \
  --role-name arrenda-github-deploy-dev \
  --policy-name arrenda-cicd-deploy \
  --policy-document file://deploy-policy.json

aws iam put-role-policy \
  --role-name arrenda-github-deploy-prod \
  --policy-name arrenda-cicd-deploy \
  --policy-document file://deploy-policy.json
```

> **Note:** The target AWS account is already CDK-bootstrapped. All AWS resources for a stage deploy in a **single CDK stack** (`arrenda-stack-{stage}`, e.g. `arrenda-stack-dev` / `arrenda-stack-prod`) with every taggable resource tagged `"Name": "arrenda-stack-{resource_name}"`.

---

## 3. GitHub Environments, Variables & Secrets Policy

### 3.1 GitHub Environments
Configure two environments under **Settings → Environments** in `msatch/arrenda`:
1. **`dev`**:
   - Deployment branches: `main` only.
   - Required reviewers: None (auto-deploys on merge to `main`).
2. **`prod`**:
   - Deployment branches/tags: `v*` tags and `main` (for `workflow_dispatch`).
   - **Required reviewers:** At least 1 maintainer approval before the job starts and before the OIDC token for `prod` is ever minted.

### 3.2 Repository / Environment Variables
Set these as **Repository Variables** (not Secrets, since ARNs and regions are non-sensitive identifiers):
- `AWS_REGION`: e.g. `us-east-1` (defaults to `us-east-1` if unset).
- `AWS_ROLE_ARN_DEV`: `arn:aws:iam::<AWS_ACCOUNT_ID>:role/arrenda-github-deploy-dev`
- `AWS_ROLE_ARN_PROD`: `arn:aws:iam::<AWS_ACCOUNT_ID>:role/arrenda-github-deploy-prod`

> **Safe Pre-OIDC Behavior:** Until `AWS_ROLE_ARN_DEV` is configured as a repository variable, `deploy-dev.yml` automatically skips the `deploy` job and runs a green `skip-notice` job so pushes to `main` stay green during initial setup.

### 3.3 Secrets Policy (SSM Parameter Store as Single Source of Truth)
- **Do NOT duplicate application secrets in GitHub Secrets.**
- All runtime secrets and configuration (database credentials, LLM API keys, JWT signing keys, RDS instance identifier) live in **AWS SSM Parameter Store** under `/arrenda/{stage}/*` (`SecureString` encrypted with KMS).
- **Pre-deploy prerequisite:** Before the first `cdk deploy` for a stage, run `scripts/bootstrap-ssm.ps1` (Windows) or `scripts/bootstrap-ssm.sh` (macOS/Linux) to seed `/arrenda/{stage}/db/password` (SSM `SecureString`) and the other `/arrenda/{stage}/*` parameters—there is **zero AWS Secrets Manager dependency**.
- GitHub Actions never handles plaintext application secrets; the Lambda execution role reads `/arrenda/{stage}/*` directly at runtime.

---

## 4. Rust ARM64 Lambdalith Build & Caching Strategy

- **Target artifact:** `backend/target/lambda/arrenda-api/bootstrap` compiled via `cargo lambda build --release --arm64`.
- **Cross-compilation:** `ubuntu-latest` runners are `x86_64`. We install `zig` (`goto-bus-stop/setup-zig@v2`) and prebuilt `cargo-lambda` (`taiki-e/install-action@cargo-lambda`) so cross-compilation to `aarch64-unknown-linux-gnu` requires zero slow source builds.
- **Caching:** `Swatinem/rust-cache@v2` with `workspaces: backend -> target` caches compiled crates and incremental artifacts across runs, cutting typical Rust builds from ~5–8 minutes down to ~45–90 seconds.
- **Verification:** Deploy workflows assert `test -f target/lambda/arrenda-api/bootstrap` before invoking `cdk deploy` so a misnamed binary fails fast.

---

## 5. Safe RDS PostgreSQL Migration Strategy

SQL migrations live in `backend/migrations/` and are managed with `sqlx`.

1. **Backward-compatible (Expand-and-Contract) migrations:** Always make schema changes additive first (add nullable columns / new tables) so the previous Lambda version remains compatible during rollout and rollback.
2. **Pre-deploy RDS Snapshot in Production:** `deploy-prod.yml` reads `/arrenda/prod/db/instance-identifier` from SSM (falling back to the CDK default `arrenda-prod-pg`), creates a manual snapshot (`arrenda-prod-predeploy-<timestamp>-<sha>`), and waits for `db-snapshot-available` before deploying CDK or running migrations.
3. **Execution (`sqlx migrate run`):**
   - Because RDS lives in private VPC subnets, run migrations either via embedded `sqlx::migrate!("./migrations").run(&pool).await` on Lambda cold-start/migration hook (protected by a PostgreSQL advisory lock) or via a dedicated one-shot migration Lambda invoked inside the VPC.
   - Never expose RDS publicly just for GitHub Actions runners.

---

## 6. Frontend S3 Sync & CloudFront Invalidation

Both `deploy-dev.yml` and `deploy-prod.yml` read `FrontendBucketName` and `CloudFrontDistributionId` dynamically from CloudFormation stack outputs on the single stage stack (`arrenda-stack-dev` / `arrenda-stack-prod`)—avoiding hardcoded bucket names or distribution IDs.

- **Hashed static assets (`assets/*`):** Uploaded via `aws s3 sync frontend/dist s3://$BUCKET --delete --exclude "index.html" --cache-control "public, max-age=31536000, immutable"`.
- **SPA entrypoint (`index.html`):** Uploaded separately with `--cache-control "no-cache, no-store, must-revalidate"` so browsers immediately pick up new Vite asset hashes.
- **CloudFront invalidation:** `aws cloudfront create-invalidation --paths "/*"` ensures edge caches serve the updated release within seconds.

---

## 7. Branch Protection, Rollback & Cost Guardrails

### Branch Protection (`main`)
Configure on `msatch/arrenda` (**Settings → Branches → Branch protection rules**):
- Require a pull request before merging (no direct pushes to `main`).
- Require status checks to pass before merging (`Detect changed packages` + any triggered package CI job).
- Require conversation resolution before merging.
- Disable force pushes and branch deletions.

### Rollback Procedure
1. **Application / Frontend / Lambda rollback:**
   - Revert the offending commit on `main` (for `dev`) or re-run `Deploy Prod` via `workflow_dispatch` on the previous known-good `v*` tag.
   - S3 `--delete` + CloudFront invalidation restores the previous SPA bundle; CDK deploys the previous `bootstrap` binary.
2. **Database rollback (Prod emergency):**
   - Restore the pre-deploy RDS snapshot (`arrenda-prod-predeploy-<timestamp>-<sha>`) created automatically by `deploy-prod.yml`, or apply a forward-fix migration.

### Cost Guardrails
- **GitHub Actions minutes:** Path filtering (`dorny/paths-filter@v3`) skips untouched packages on PRs, and `Swatinem/rust-cache@v2` + `npm`/`pnpm` caches minimize runner time.
- **AWS CloudFront invalidations:** First 1,000 invalidation paths/month are free; using `"/*"` counts as 1 path per deploy.
- **RDS Snapshots:** Periodically prune manual `arrenda-prod-predeploy-*` snapshots older than 30 days to avoid snapshot storage creep.
- **CDK diff review:** All `infra/` PRs must check `npx cdk diff` (enforced via `.github/pull_request_template.md`) before merge.
