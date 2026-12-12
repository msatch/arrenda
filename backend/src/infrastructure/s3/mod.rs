use std::time::Duration;

use async_trait::async_trait;
use aws_sdk_s3::presigning::PresigningConfig;
use aws_sdk_s3::Client as S3Client;

use crate::domain::error::DomainError;
use crate::domain::ports::DocumentStorage;

/// Private S3 storage adapter generating short-lived presigned PUT/GET URLs
/// for `applicant-docs` and `fichas` buckets.
#[derive(Clone)]
pub struct S3DocumentStorage {
    client: S3Client,
}

impl S3DocumentStorage {
    pub fn new(client: S3Client) -> Self {
        Self { client }
    }
}

#[async_trait]
impl DocumentStorage for S3DocumentStorage {
    async fn presign_upload_url(
        &self,
        bucket: &str,
        object_key: &str,
        content_type: &str,
        expires_in_secs: u64,
    ) -> Result<String, DomainError> {
        let presigning = PresigningConfig::expires_in(Duration::from_secs(expires_in_secs))
            .map_err(|err| DomainError::Storage(format!("Duración de firma S3 inválida: {err}")))?;

        let presigned = self
            .client
            .put_object()
            .bucket(bucket)
            .key(object_key)
            .content_type(content_type)
            .presigned(presigning)
            .await
            .map_err(|err| {
                DomainError::Storage(format!("No se pudo generar URL firmada PUT: {err}"))
            })?;

        Ok(presigned.uri().to_string())
    }

    async fn presign_download_url(
        &self,
        bucket: &str,
        object_key: &str,
        expires_in_secs: u64,
    ) -> Result<String, DomainError> {
        let presigning = PresigningConfig::expires_in(Duration::from_secs(expires_in_secs))
            .map_err(|err| DomainError::Storage(format!("Duración de firma S3 inválida: {err}")))?;

        let presigned = self
            .client
            .get_object()
            .bucket(bucket)
            .key(object_key)
            .presigned(presigning)
            .await
            .map_err(|err| {
                DomainError::Storage(format!("No se pudo generar URL firmada GET: {err}"))
            })?;

        Ok(presigned.uri().to_string())
    }

    async fn get_object_bytes(
        &self,
        bucket: &str,
        object_key: &str,
    ) -> Result<Option<Vec<u8>>, DomainError> {
        let output = match self
            .client
            .get_object()
            .bucket(bucket)
            .key(object_key)
            .send()
            .await
        {
            Ok(out) => out,
            Err(err) => {
                let msg = err.to_string();
                if msg.contains("NoSuchKey") || msg.contains("404") || msg.contains("NotFound") {
                    return Ok(None);
                }
                return Err(DomainError::Storage(format!(
                    "No se pudo leer documento desde S3: {err}"
                )));
            }
        };

        let collected =
            output.body.collect().await.map_err(|err| {
                DomainError::Storage(format!("Error leyendo bytes desde S3: {err}"))
            })?;
        Ok(Some(collected.into_bytes().to_vec()))
    }
}
