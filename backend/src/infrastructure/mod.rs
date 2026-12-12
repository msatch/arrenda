//! Infrastructure layer — concrete adapters for AWS (SSM, DynamoDB, S3),
//! PostgreSQL, pure-Rust HS256 auth, LLM vision extraction, and in-memory stores.

pub mod auth;
pub mod config;
pub mod dynamodb;
pub mod llm;
pub mod memory;
pub mod postgres;
pub mod s3;
