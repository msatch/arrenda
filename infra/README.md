# Arrendatario Express — AWS CDK Infrastructure (`infra/`)

Ultra-low-cost, single-environment (`prod`-only), single-stack AWS CDK v2 TypeScript infrastructure for **Arrendatario Express**.

All AWS resources deploy in **one consolidated CDK Stack** (`arrenda-stack-prod`) composed of five modular constructs under `infra/lib/constructs/`. Every taggable resource is tagged with `"Name": "arrenda-stack-{resource_name}"` via explicit per-resource tags plus the `ResourceNameTagger` CDK Aspect (`infra/lib/aspects/resource-name-tagger.ts`).

## Construct Architecture (inside `arrenda-stack-prod`)

| Construct | Purpose | Key Cost, Privacy & Tagging Controls |
|---|---|---|
| `NetworkConstruct` | VPC (2 AZs, Public + Isolated subnets; Private egress when `-c privateRds=true`) & Security Groups | `natGateways: 0` + `privateRds: false` by default (~$0 NAT cost); opt-in `-c privateRds=true` adds 1 NAT Gateway; `Name: arrenda-stack-vpc` |
| `DataConstruct` | RDS PostgreSQL 16 (`db.t4g.micro`, Single-AZ, GP3) + DynamoDB (`PAY_PER_REQUEST`, GSI1, TTL, PITR) | `rds.force_ssl = 1`, pure SSM Parameter Store (`/arrenda/prod/db/password` SecureString, $0 Secrets Manager); `Name: arrenda-stack-postgres` & `arrenda-stack-state-table` |
| `StorageConstruct` | Private S3 buckets (`applicant-docs`, `fichas`) | Mandatory **30-day lifecycle expiration** on `applicant-docs` (Ley 21.719), `BlockPublicAccess.BLOCK_ALL`, `enforceSSL`; `Name: arrenda-stack-applicant-docs` & `arrenda-stack-fichas` |
| `BackendConstruct` | Single Rust Lambdalith (`provided.al2023`, `arm64`, 512MB) + API Gateway HTTP API v2 + daily EventBridge retention rule (`04:00 UTC`) | Falls back to `placeholder-lambda/` when Rust binary isn't built locally; `Name: arrenda-stack-api-lambda`, `arrenda-stack-http-api`, `arrenda-stack-retention-schedule` |
| `FrontendConstruct` | CloudFront Distribution + private `frontend-assets` S3 bucket with OAC + `/api/*` proxy | Auto-attached OAC `AWS::S3::BucketPolicy`, single-origin SPA + API, 403/404 -> `/index.html`; `Name: arrenda-stack-cloudfront` & `arrenda-stack-frontend-assets` |

## Quickstart

```bash
cd infra
npm install
npm run build
npm test
npx cdk synth
```

## Deploy & Context Overrides

Defaults to `arrenda-stack-prod` in `us-east-1` (or `CDK_DEFAULT_REGION`) with `natGateways: 0` (`privateRds: false`).

```bash
# Deploy single prod stack (zero-NAT MVP mode)
npx cdk deploy arrenda-stack-prod

# Opt-in private VPC + NAT Gateway hardening
npx cdk synth -c privateRds=true -c region=sa-east-1
```
