use std::env;

use async_trait::async_trait;
use aws_sdk_ssm::Client as SsmClient;

use crate::domain::error::DomainError;
use crate::domain::ports::ConfigProvider;

/// Runtime configuration loaded from environment variables with optional fallback
/// to AWS SSM Parameter Store under `/arrenda/{stage}/*`.
#[derive(Debug, Clone)]
pub struct AppConfig {
    pub stage: String,
    pub port: u16,
    pub db_host: Option<String>,
    pub db_port: u16,
    pub db_name: Option<String>,
    pub db_username: Option<String>,
    pub db_password: Option<String>,
    pub docs_bucket: Option<String>,
    pub fichas_bucket: Option<String>,
    pub dynamodb_table_name: String,
    pub cloudfront_url: Option<String>,
    pub llm_api_key: Option<String>,
    pub auth_jwt_secret: Option<String>,
    pub google_client_id: Option<String>,
    pub google_client_secret: Option<String>,
    pub google_redirect_uri: Option<String>,
    pub billing_webhook_secret: Option<String>,
    pub retention_internal_secret: Option<String>,
}

impl AppConfig {
    /// Builds `AppConfig` from environment variables, falling back to AWS SSM
    /// when `LOAD_SSM_CONFIG=true` or when running inside AWS Lambda.
    pub async fn load(ssm: Option<&SsmConfigProvider>) -> Self {
        let stage = env::var("STAGE").unwrap_or_else(|_| "prod".to_string());
        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8080);

        let db_host = resolve_setting("DB_HOST", &stage, "db/host", ssm).await;
        let db_port = resolve_setting("DB_PORT", &stage, "db/port", ssm)
            .await
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(5432);
        let db_name = resolve_setting("DB_NAME", &stage, "db/name", ssm).await;
        let db_username = resolve_setting("DB_USERNAME", &stage, "db/username", ssm).await;
        let db_password = resolve_setting("DB_PASSWORD", &stage, "db/password", ssm).await;

        let docs_bucket = resolve_setting("DOCS_BUCKET", &stage, "storage/docs-bucket", ssm).await;
        let fichas_bucket =
            resolve_setting("FICHAS_BUCKET", &stage, "storage/fichas-bucket", ssm).await;

        let dynamodb_table_name = match env::var("DYNAMODB_TABLE")
            .ok()
            .filter(|v| !v.trim().is_empty())
        {
            Some(table) => table,
            None => resolve_setting("DYNAMODB_TABLE_NAME", &stage, "dynamodb/table-name", ssm)
                .await
                .unwrap_or_else(|| format!("arrenda-{stage}-state")),
        };

        let cloudfront_url =
            resolve_setting("CLOUDFRONT_URL", &stage, "app/cloudfront-url", ssm).await;
        let llm_api_key = resolve_setting("LLM_API_KEY", &stage, "llm/api-key", ssm).await;

        let auth_jwt_secret = match env::var("AUTH_JWT_SECRET")
            .ok()
            .filter(|v| !v.trim().is_empty())
        {
            Some(secret) => Some(secret),
            None => resolve_setting("JWT_SECRET", &stage, "auth/jwt-secret", ssm).await,
        };

        let google_client_id =
            resolve_setting("GOOGLE_CLIENT_ID", &stage, "auth/google-client-id", ssm).await;
        let google_client_secret = resolve_setting(
            "GOOGLE_CLIENT_SECRET",
            &stage,
            "auth/google-client-secret",
            ssm,
        )
        .await;
        let google_redirect_uri = resolve_setting(
            "GOOGLE_REDIRECT_URI",
            &stage,
            "auth/google-redirect-uri",
            ssm,
        )
        .await;

        let billing_webhook_secret = resolve_setting(
            "BILLING_WEBHOOK_SECRET",
            &stage,
            "billing/webhook-secret",
            ssm,
        )
        .await;
        let retention_internal_secret = resolve_setting(
            "RETENTION_INTERNAL_SECRET",
            &stage,
            "internal/retention-secret",
            ssm,
        )
        .await;

        Self {
            stage,
            port,
            db_host,
            db_port,
            db_name,
            db_username,
            db_password,
            docs_bucket,
            fichas_bucket,
            dynamodb_table_name,
            cloudfront_url,
            llm_api_key,
            auth_jwt_secret,
            google_client_id,
            google_client_secret,
            google_redirect_uri,
            billing_webhook_secret,
            retention_internal_secret,
        }
    }

    pub fn has_database_config(&self) -> bool {
        self.db_host.is_some()
            && self.db_name.is_some()
            && self.db_username.is_some()
            && self.db_password.is_some()
    }

    /// Returns true when both Google OAuth 2.0 Web Client ID and Client Secret are configured.
    pub fn has_google_oauth(&self) -> bool {
        let valid_id = self
            .google_client_id
            .as_deref()
            .map(|v| !v.trim().is_empty() && !v.trim().starts_with("CHANGE_ME"))
            .unwrap_or(false);
        let valid_secret = self
            .google_client_secret
            .as_deref()
            .map(|v| !v.trim().is_empty() && !v.trim().starts_with("CHANGE_ME"))
            .unwrap_or(false);
        valid_id && valid_secret
    }

    /// Returns the canonical OAuth 2.0 callback URI registered in Google Auth Platform.
    pub fn google_redirect_uri(&self) -> String {
        if let Some(ref custom) = self.google_redirect_uri {
            let trimmed = custom.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        format!(
            "{}/api/v1/auth/google/callback",
            self.public_base_url().trim_end_matches('/')
        )
    }

    /// Returns the configured JWT secret or a deterministic dev-only fallback.
    pub fn jwt_secret(&self) -> String {
        self.auth_jwt_secret
            .clone()
            .unwrap_or_else(|| "arrenda-dev-local-jwt-secret-change-me".to_string())
    }

    /// Returns the public base URL used to construct shareable links.
    pub fn public_base_url(&self) -> String {
        self.cloudfront_url
            .clone()
            .unwrap_or_else(|| "http://localhost:5173".to_string())
    }

    /// Returns the HMAC secret for billing webhooks (Mercado Pago / Flow.cl).
    pub fn billing_webhook_secret(&self) -> String {
        self.billing_webhook_secret
            .clone()
            .unwrap_or_else(|| "arrenda-prod-webhook-secret-change-me".to_string())
    }

    /// Returns the internal secret protecting the daily retention reconciliation endpoint.
    pub fn retention_internal_secret(&self) -> String {
        self.retention_internal_secret
            .clone()
            .unwrap_or_else(|| "arrenda-prod-retention-secret-change-me".to_string())
    }
}

async fn resolve_setting(
    env_key: &str,
    stage: &str,
    ssm_suffix: &str,
    ssm: Option<&SsmConfigProvider>,
) -> Option<String> {
    if let Ok(val) = env::var(env_key) {
        if !val.trim().is_empty() {
            return Some(val);
        }
    }

    if let Some(provider) = ssm {
        let param_path = format!("/arrenda/{stage}/{ssm_suffix}");
        if let Ok(Some(val)) = provider.get_parameter(&param_path).await {
            if !val.trim().is_empty() {
                return Some(val);
            }
        }
    }

    None
}

/// AWS SSM Parameter Store adapter implementing `ConfigProvider`.
#[derive(Clone)]
pub struct SsmConfigProvider {
    client: SsmClient,
}

impl SsmConfigProvider {
    pub fn new(client: SsmClient) -> Self {
        Self { client }
    }
}

#[async_trait]
impl ConfigProvider for SsmConfigProvider {
    async fn get_parameter(&self, key: &str) -> Result<Option<String>, DomainError> {
        let resp = self
            .client
            .get_parameter()
            .name(key)
            .with_decryption(true)
            .send()
            .await
            .map_err(|err| DomainError::Configuration(format!("SSM error for '{key}': {err}")))?;

        Ok(resp
            .parameter()
            .and_then(|p| p.value())
            .map(ToOwned::to_owned))
    }
}
