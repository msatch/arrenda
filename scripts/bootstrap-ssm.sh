#!/usr/bin/env bash
# Seeds AWS SSM Parameter Store parameters under /arrenda/prod/* without hardcoding secrets.
# Usage: ./scripts/bootstrap-ssm.sh [-r us-east-1] [-p aws-profile] [--dry-run]

set -euo pipefail

REGION="us-east-1"
PROFILE=""
DRY_RUN="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    -r|--region)  REGION="$2"; shift 2 ;;
    -p|--profile) PROFILE="$2"; shift 2 ;;
    --dry-run)    DRY_RUN="true"; shift ;;
    -h|--help)
      echo "Usage: $0 [-r us-east-1] [-p aws-profile] [--dry-run]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

PREFIX="/arrenda/prod"

prompt_plain() {
  local env_var="$1"
  local prompt_text="$2"
  local default_val="${3:-}"
  local current="${!env_var:-}"

  if [[ -n "$current" ]]; then
    echo "$current"
    return
  fi

  local input=""
  if [[ -n "$default_val" ]]; then
    read -r -p "${prompt_text} [${default_val}]: " input
    echo "${input:-$default_val}"
  else
    read -r -p "${prompt_text}: " input
    echo "$input"
  fi
}

prompt_secret() {
  local env_var="$1"
  local prompt_text="$2"
  local current="${!env_var:-}"

  if [[ -n "$current" ]]; then
    echo "$current"
    return
  fi

  local input=""
  read -r -s -p "${prompt_text}: " input
  echo "" >&2
  echo "$input"
}

put_ssm_param() {
  local name="$1"
  local value="$2"
  local type="$3"

  if [[ -z "$value" ]]; then
    echo "WARN: Skipping ${name} (empty value)." >&2
    return
  fi

  if [[ "$DRY_RUN" == "true" ]]; then
    local display="$value"
    [[ "$type" == "SecureString" ]] && display="********"
    echo "[DryRun] aws ssm put-parameter --name ${name} --type ${type} --value ${display} --overwrite --region ${REGION}"
    return
  fi

  local cmd=(aws ssm put-parameter --name "$name" --type "$type" --value "$value" --overwrite --region "$REGION")
  if [[ -n "$PROFILE" ]]; then
    cmd+=(--profile "$PROFILE")
  fi

  "${cmd[@]}" >/dev/null
  echo "OK: ${name} (${type})"
}

echo "Bootstrapping SSM parameters under ${PREFIX} (region: ${REGION})..."

DB_HOST="$(prompt_plain ARRENDA_DB_HOST "RDS DB host" "localhost")"
DB_PORT="$(prompt_plain ARRENDA_DB_PORT "RDS DB port" "5432")"
DB_NAME="$(prompt_plain ARRENDA_DB_NAME "RDS DB name" "arrenda")"
DB_USER="$(prompt_plain ARRENDA_DB_USERNAME "RDS DB username" "arrenda_app")"
DOCS_BUCKET="$(prompt_plain ARRENDA_DOCS_BUCKET "Applicant docs S3 bucket" "arrenda-prod-applicant-docs")"
FICHAS_BUCKET="$(prompt_plain ARRENDA_FICHAS_BUCKET "Fichas S3 bucket" "arrenda-prod-fichas")"
DDB_TABLE="$(prompt_plain ARRENDA_DDB_TABLE "DynamoDB state table name" "arrenda-prod-state")"
CF_URL="$(prompt_plain ARRENDA_CLOUDFRONT_URL "CloudFront URL (https://...)" "https://localhost:5173")"

DB_PASSWORD="$(prompt_secret ARRENDA_DB_PASSWORD "RDS DB password (SecureString)")"
LLM_API_KEY="$(prompt_secret ARRENDA_LLM_API_KEY "LLM API key (SecureString)")"
JWT_SECRET="$(prompt_secret ARRENDA_JWT_SECRET "Auth JWT secret (SecureString)")"
WEBHOOK_SECRET="$(prompt_secret ARRENDA_BILLING_WEBHOOK_SECRET "Billing webhook HMAC secret (SecureString)")"
RETENTION_SECRET="$(prompt_secret ARRENDA_RETENTION_SECRET "Internal retention secret (SecureString)")"

put_ssm_param "${PREFIX}/db/host"                   "$DB_HOST"          "String"
put_ssm_param "${PREFIX}/db/port"                   "$DB_PORT"          "String"
put_ssm_param "${PREFIX}/db/name"                   "$DB_NAME"          "String"
put_ssm_param "${PREFIX}/db/username"               "$DB_USER"          "String"
put_ssm_param "${PREFIX}/db/password"               "$DB_PASSWORD"      "SecureString"
put_ssm_param "${PREFIX}/storage/docs-bucket"       "$DOCS_BUCKET"      "String"
put_ssm_param "${PREFIX}/storage/fichas-bucket"     "$FICHAS_BUCKET"    "String"
put_ssm_param "${PREFIX}/dynamodb/table-name"       "$DDB_TABLE"        "String"
put_ssm_param "${PREFIX}/app/cloudfront-url"        "$CF_URL"           "String"
put_ssm_param "${PREFIX}/llm/api-key"               "$LLM_API_KEY"      "SecureString"
put_ssm_param "${PREFIX}/auth/jwt-secret"           "$JWT_SECRET"       "SecureString"
put_ssm_param "${PREFIX}/billing/webhook-secret"    "$WEBHOOK_SECRET"   "SecureString"
put_ssm_param "${PREFIX}/internal/retention-secret" "$RETENTION_SECRET" "SecureString"

echo "Done seeding SSM parameters under ${PREFIX}."
