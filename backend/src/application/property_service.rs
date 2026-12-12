use std::sync::Arc;
use uuid::Uuid;

use crate::domain::entities::Property;
use crate::domain::error::DomainError;
use crate::domain::ports::ArrendaRepository;

/// Application service for managing broker rental properties.
#[derive(Clone)]
pub struct PropertyService {
    repo: Arc<dyn ArrendaRepository>,
}

impl PropertyService {
    pub fn new(repo: Arc<dyn ArrendaRepository>) -> Self {
        Self { repo }
    }

    pub async fn list_for_broker(&self, broker_id: Uuid) -> Result<Vec<Property>, DomainError> {
        self.repo.list_properties_by_broker(broker_id).await
    }

    pub async fn get_by_slug(&self, slug: &str) -> Result<Property, DomainError> {
        self.repo
            .find_property_by_slug(slug)
            .await?
            .ok_or_else(|| DomainError::NotFound(format!("Propiedad '{slug}' no encontrada")))
    }

    pub async fn create(&self, property: &Property) -> Result<Property, DomainError> {
        if property.rent_amount <= 0 {
            return Err(DomainError::Validation(
                "El canon de arriendo debe ser mayor a cero".to_string(),
            ));
        }
        self.repo.create_property(property).await
    }
}
