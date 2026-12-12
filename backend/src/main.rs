use std::env;
use std::net::SocketAddr;
use std::sync::Arc;

use tracing::info;
use tracing_subscriber::EnvFilter;

use arrenda_api::domain::ports::{
    ArrendaRepository, DocumentExtractor, DocumentStorage, SessionStore,
};
use arrenda_api::http::router::build_router;
use arrenda_api::http::state::AppState;
use arrenda_api::infrastructure::config::{AppConfig, SsmConfigProvider};
use arrenda_api::infrastructure::dynamodb::DynamoSessionStore;
use arrenda_api::infrastructure::llm::{LlmVisionExtractor, MockDocumentExtractor};
use arrenda_api::infrastructure::memory::{
    InMemoryRepository, InMemorySessionStore, LocalStubDocumentStorage,
};
use arrenda_api::infrastructure::postgres::{create_pg_pool, PostgresRepository};
use arrenda_api::infrastructure::s3::S3DocumentStorage;

#[tokio::main]
async fn main() -> Result<(), lambda_http::Error> {
    init_tracing();

    let is_lambda = env::var("AWS_LAMBDA_RUNTIME_API").is_ok();
    let load_ssm = is_lambda || env::var("LOAD_SSM_CONFIG").as_deref() == Ok("true");

    let aws_sdk_config = if load_ssm || is_lambda {
        Some(aws_config::load_defaults(aws_config::BehaviorVersion::latest()).await)
    } else {
        None
    };

    let ssm_provider = aws_sdk_config
        .as_ref()
        .map(|cfg| SsmConfigProvider::new(aws_sdk_ssm::Client::new(cfg)));

    let config = AppConfig::load(ssm_provider.as_ref()).await;

    let repo: Arc<dyn ArrendaRepository> = if config.has_database_config() {
        match create_pg_pool(&config).await {
            Ok(pool) => Arc::new(PostgresRepository::new(pool)),
            Err(err) => {
                tracing::warn!(error = %err, "Falling back to InMemoryRepository");
                Arc::new(InMemoryRepository::new())
            }
        }
    } else {
        Arc::new(InMemoryRepository::new())
    };

    let sessions: Arc<dyn SessionStore> = if let Some(ref sdk_cfg) = aws_sdk_config {
        Arc::new(DynamoSessionStore::new(
            aws_sdk_dynamodb::Client::new(sdk_cfg),
            config.dynamodb_table_name.clone(),
        ))
    } else {
        Arc::new(InMemorySessionStore::new())
    };

    let storage: Arc<dyn DocumentStorage> = if let Some(ref sdk_cfg) = aws_sdk_config {
        Arc::new(S3DocumentStorage::new(aws_sdk_s3::Client::new(sdk_cfg)))
    } else {
        Arc::new(LocalStubDocumentStorage::new())
    };

    let extractor: Arc<dyn DocumentExtractor> = match config.llm_api_key.as_deref() {
        Some(key) if !key.trim().is_empty() => Arc::new(LlmVisionExtractor::new(key)),
        _ => Arc::new(MockDocumentExtractor::new()),
    };

    let port = config.port;
    let state = AppState::new(config, repo, sessions, storage, extractor);
    let app = build_router(state);

    if is_lambda {
        info!("Starting arrenda-api in AWS Lambda mode");
        lambda_http::run(app).await?;
    } else {
        let addr = SocketAddr::from(([127, 0, 0, 1], port));
        let listener = tokio::net::TcpListener::bind(addr).await?;
        info!(%addr, "Starting arrenda-api in local HTTP mode");
        axum::serve(listener, app).await?;
    }

    Ok(())
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,arrenda_api=debug"));

    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .json()
        .with_current_span(false)
        .init();
}
