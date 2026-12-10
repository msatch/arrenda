use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Serialize;

use crate::domain::error::DomainError;

#[derive(Debug, Serialize)]
struct ErrorBody {
    error: &'static str,
    message: String,
}

/// Structured HTTP error type converting `DomainError` into consistent JSON responses.
#[derive(Debug)]
pub struct ApiError {
    status: StatusCode,
    code: &'static str,
    message: String,
}

impl ApiError {
    pub fn not_implemented(feature: impl Into<String>) -> Self {
        Self {
            status: StatusCode::NOT_IMPLEMENTED,
            code: "not_implemented",
            message: feature.into(),
        }
    }
}

impl From<DomainError> for ApiError {
    fn from(err: DomainError) -> Self {
        match err {
            DomainError::NotFound(msg) => Self {
                status: StatusCode::NOT_FOUND,
                code: "not_found",
                message: msg,
            },
            DomainError::Validation(msg) => Self {
                status: StatusCode::BAD_REQUEST,
                code: "validation_error",
                message: msg,
            },
            DomainError::Conflict(msg) => Self {
                status: StatusCode::CONFLICT,
                code: "conflict",
                message: msg,
            },
            DomainError::Unauthorized(msg) => Self {
                status: StatusCode::UNAUTHORIZED,
                code: "unauthorized",
                message: msg,
            },
            DomainError::Forbidden(msg) => Self {
                status: StatusCode::FORBIDDEN,
                code: "forbidden",
                message: msg,
            },
            DomainError::NotImplemented(msg) => Self {
                status: StatusCode::NOT_IMPLEMENTED,
                code: "not_implemented",
                message: msg,
            },
            DomainError::Persistence(msg)
            | DomainError::Storage(msg)
            | DomainError::Configuration(msg) => Self {
                status: StatusCode::INTERNAL_SERVER_ERROR,
                code: "internal_error",
                message: msg,
            },
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let body = ErrorBody {
            error: self.code,
            message: self.message,
        };
        (self.status, Json(body)).into_response()
    }
}
