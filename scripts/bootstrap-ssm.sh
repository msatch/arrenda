#!/usr/bin/env bash
# Seeds ONLY the 5 SecureString secrets under /arrenda/prod/* in AWS SSM Parameter Store.
#
# IMPORTANT (CloudFormation ownership):
# The 8 non-secret String parameters (/arrenda/prod/db/{host,port,name,username},
# /arrenda/prod/dynamodb/table-name, /arrenda/prod/storage/{docs-bucket,fichas-bucket},
# and /arrenda/prod/app/cloudfront-url) are created and owned automatically by the
# `arrenda-stack-prod` CDK stack. Pre-creating them causes CloudFormation
# `ParameterAlreadyExists` errors.
#
# Usage: ./scripts/bootstrap-ssm.sh [-r us-east-1] [-p aws-profile] [--generate] [--dry-run]

set -euo pipefail

REGION="us-east-1"
PROFILE=""
GENERATE_SECRETS="false"
DRY_RUN="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    -r|--region)  REGION="$2"; shift 2 ;;
    -p|--profile) PROFILE="$2"; shift 2 ;;
    --generate)   GENERATE_SECRETS="true"; shift ;;
    --dry-run)    DRY_RUN="true"; shift ;;
    -h|--help)
      echo "Usage: $0 [-r us-east-1] [-p aws-profile] [--generate] [--dry-run]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

PREFIX="/arrenda/prod"

gen_rds_password() {
  # RDS-safe 32-char password: letters + digits + -_!# ONLY (no /, ", @, ', \, or spaces)
  LC_ALL=C tr -dc 'A-HJ-NP-Za-km-z2-9-_!#' </dev/urandom | head -c 32
}

gen_random_hex() {
  # 48-char random hex (24 bytes)
  openssl rand -hex 24
}

get_secret_value() {
  local env_var="$1"
  local prompt_text="$2"
  local generator="${3:-}"
  local placeholder="${4:-}"
  local current="${!env_var:-}"

  if [[ -n "$current" ]]; then
    echo "$current"
    return
  fi

  if [[ "$GENERATE_SECRETS" == "true" ]]; then
    if [[ -n "$generator" ]]; then
      "$generator"
      return
    fi
    if [[ -n "$placeholder" ]]; then
      echo "$placeholder"
      return
    fi
  fi

  local input=""
  read -r -s -p "${prompt_text}: " input
  echo "" >&2
  if [[ -z "$input" && -n "$placeholder" ]]; then
    echo "$placeholder"
  else
    echo "$input"
  fi
}

put_ssm_secret() {
  local name="$1"
  local value="$2"

  if [[ -z "$value" ]]; then
    echo "WARN: Skipping ${name} (empty value)." >&2
    return
  fi

  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DryRun] aws ssm put-parameter --name ${name} --type SecureString --value ******** --overwrite --region ${REGION}"
    return
  fi

  local cmd=(aws ssm put-parameter --name "$name" --type "SecureString" --value "$value" --overwrite --region "$REGION")
  if [[ -n "$PROFILE" ]]; then
    cmd+=(--profile "$PROFILE")
  fi

  "${cmd[@]}" >/dev/null
  echo "OK: ${name} (SecureString)"
}

echo "Bootstrapping 5 SecureString secrets under ${PREFIX} (region: ${REGION})..."

DB_PASSWORD="$(get_secret_value ARRENDA_DB_PASSWORD "RDS DB password (SecureString)" gen_rds_password)"
JWT_SECRET="$(get_secret_value ARRENDA_JWT_SECRET "Auth JWT secret (SecureString)" gen_random_hex)"
LLM_API_KEY="$(get_secret_value ARRENDA_LLM_API_KEY "LLM API key (SecureString, Enter for placeholder)" "" "CHANGE_ME_LLM_API_KEY")"
WEBHOOK_SECRET="$(get_secret_value ARRENDA_BILLING_WEBHOOK_SECRET "Billing webhook HMAC secret (SecureString)" gen_random_hex)"
RETENTION_SECRET="$(get_secret_value ARRENDA_RETENTION_SECRET "Internal retention secret (SecureString)" gen_random_hex)"

put_ssm_secret "${PREFIX}/db/password"               "$DB_PASSWORD"
put_ssm_secret "${PREFIX}/auth/jwt-secret"           "$JWT_SECRET"
put_ssm_secret "${PREFIX}/llm/api-key"               "$LLM_API_KEY"
put_ssm_secret "${PREFIX}/billing/webhook-secret"    "$WEBHOOK_SECRET"
put_ssm_secret "${PREFIX}/internal/retention-secret" "$RETENTION_SECRET"

echo "Done seeding 5 SecureString secrets under ${PREFIX}."
