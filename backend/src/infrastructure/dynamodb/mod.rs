use async_trait::async_trait;
use aws_sdk_dynamodb::types::AttributeValue;
use aws_sdk_dynamodb::Client as DynamoClient;

use crate::domain::error::DomainError;
use crate::domain::ports::SessionStore;

/// Single-table DynamoDB adapter for `arrenda-{stage}-state`
/// using keys `pk`, `sk`, `gsi1pk`, `gsi1sk`, and `ttl`.
#[derive(Clone)]
pub struct DynamoSessionStore {
    client: DynamoClient,
    table_name: String,
}

impl DynamoSessionStore {
    pub fn new(client: DynamoClient, table_name: impl Into<String>) -> Self {
        Self {
            client,
            table_name: table_name.into(),
        }
    }

    /// Stores an item with optional GSI1 keys for secondary lookup patterns.
    pub async fn put_item_with_gsi(
        &self,
        pk: &str,
        sk: &str,
        gsi1pk: Option<&str>,
        gsi1sk: Option<&str>,
        payload: &serde_json::Value,
        ttl_epoch_secs: Option<i64>,
    ) -> Result<(), DomainError> {
        let payload_json = serde_json::to_string(payload).map_err(|err| {
            DomainError::Persistence(format!("Error serializando payload DynamoDB: {err}"))
        })?;

        let mut req = self
            .client
            .put_item()
            .table_name(&self.table_name)
            .item("pk", AttributeValue::S(pk.to_string()))
            .item("sk", AttributeValue::S(sk.to_string()))
            .item("payload", AttributeValue::S(payload_json));

        if let Some(gpk) = gsi1pk {
            req = req.item("gsi1pk", AttributeValue::S(gpk.to_string()));
        }
        if let Some(gsk) = gsi1sk {
            req = req.item("gsi1sk", AttributeValue::S(gsk.to_string()));
        }
        if let Some(ttl) = ttl_epoch_secs {
            req = req.item("ttl", AttributeValue::N(ttl.to_string()));
        }

        req.send()
            .await
            .map_err(|err| DomainError::Persistence(format!("DynamoDB put_item error: {err}")))?;

        Ok(())
    }
}

#[async_trait]
impl SessionStore for DynamoSessionStore {
    async fn put_item(
        &self,
        pk: &str,
        sk: &str,
        payload: &serde_json::Value,
        ttl_epoch_secs: Option<i64>,
    ) -> Result<(), DomainError> {
        self.put_item_with_gsi(pk, sk, None, None, payload, ttl_epoch_secs)
            .await
    }

    async fn get_item(&self, pk: &str, sk: &str) -> Result<Option<serde_json::Value>, DomainError> {
        let resp = self
            .client
            .get_item()
            .table_name(&self.table_name)
            .key("pk", AttributeValue::S(pk.to_string()))
            .key("sk", AttributeValue::S(sk.to_string()))
            .send()
            .await
            .map_err(|err| DomainError::Persistence(format!("DynamoDB get_item error: {err}")))?;

        let Some(item) = resp.item() else {
            return Ok(None);
        };

        let Some(AttributeValue::S(raw)) = item.get("payload") else {
            return Ok(None);
        };

        let parsed = serde_json::from_str(raw).map_err(|err| {
            DomainError::Persistence(format!("Error deserializando payload DynamoDB: {err}"))
        })?;
        Ok(Some(parsed))
    }

    async fn delete_item(&self, pk: &str, sk: &str) -> Result<(), DomainError> {
        self.client
            .delete_item()
            .table_name(&self.table_name)
            .key("pk", AttributeValue::S(pk.to_string()))
            .key("sk", AttributeValue::S(sk.to_string()))
            .send()
            .await
            .map_err(|err| {
                DomainError::Persistence(format!("DynamoDB delete_item error: {err}"))
            })?;

        Ok(())
    }
}
