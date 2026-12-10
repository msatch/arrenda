use std::env;
use std::net::SocketAddr;
use std::sync::Arc;

use tracing::info;
use tracing_subscriber::EnvFilter;

use arrenda_api::application::property_service::PropertyService;
use arrenda_api::application::verification_service::VerificationService;
use arrenda_api::domain::ports::PropertyRepository;
use arrenda_api::http::router::build_router;
use arrenda_api::http::state::AppState;
use arrenda_api::infrastructure::config::{AppConfig, SsmConfigProvider};
use arrenda_api::infrastructure::postgres::{create_pg_pool, PostgresPropertyRepository};

#[tokio::main]
async fn main() -> Result<(), lambda_http::Error> {
    init_tracing();

    let is_lambda = env::var("AWS_LAMBDA_RUNTIME_API").is_ok();
    let load_ssm = is_lambda || env::var("LOAD_SSM_CONFIG").as_deref() == Ok("true");

    let ssm_provider = if load_ssm {
        let sdk_config = aws_config::load_defaults(aws_config::BehaviorVersion::latest()).await;
        let ssm_client = aws_sdk_ssm::Client::new(&sdk_config);
        Some(SsmConfigProvider::new(ssm_client))
    } else {
        None
    };

    let config = AppConfig::load(ssm_provider.as_ref()).await;

    let property_repo: Option<Arc<dyn PropertyRepository>> = if config.has_database_config() {
        match create_pg_pool(&config).await {
            Ok(pool) => Some(Arc::new(PostgresPropertyRepository::new(pool))),
            Err(err) => {
                tracing::warn!(error = %err, "PostgreSQL pool not initialized at startup");
                None
            }
        }
    } else {
        None
    };

    let port = config.port;
    let state = AppState::new(
        config,
        PropertyService::new(property_repo),
        VerificationService::new(),
    );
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
