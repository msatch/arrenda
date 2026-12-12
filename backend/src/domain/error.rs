use thiserror::Error;

/// Canonical domain errors independent of HTTP or infrastructure details.
#[derive(Debug, Error)]
pub enum DomainError {
    #[error("Recurso no encontrado: {0}")]
    NotFound(String),

    #[error("Error de validación: {0}")]
    Validation(String),

    #[error("Conflicto de estado: {0}")]
    Conflict(String),

    #[error("Acceso no autorizado: {0}")]
    Unauthorized(String),

    #[error("Operación prohibida: {0}")]
    Forbidden(String),

    #[error("Créditos insuficientes: {0}")]
    PaymentRequired(String),

    #[error("Demasiados intentos: {0}")]
    RateLimited(String),

    #[error("Recurso expirado: {0}")]
    Expired(String),

    #[error("Error de persistencia: {0}")]
    Persistence(String),

    #[error("Error de almacenamiento: {0}")]
    Storage(String),

    #[error("Error de configuración: {0}")]
    Configuration(String),

    #[error("Error de extracción documental: {0}")]
    Extraction(String),

    #[error("Error de proveedor externo: {0}")]
    ExternalService(String),

    #[error("Funcionalidad aún no implementada: {0}")]
    NotImplemented(String),
}
