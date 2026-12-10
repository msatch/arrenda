//! Infrastructure layer — concrete adapters for AWS (SSM, DynamoDB, S3) and PostgreSQL.

pub mod config;
pub mod dynamodb;
pub mod postgres;
pub mod s3;
