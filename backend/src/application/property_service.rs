use std::sync::Arc;
use uuid::Uuid;

use crate::domain::entities::Property;
use crate::domain::error::DomainError;
use crate::domain::ports::PropertyRepository;

/// Application service for managing broker rental properties.
#[derive(Clone)]
pub struct PropertyService {
    repo: Option<Arc<dyn PropertyRepository>>,
}

impl PropertyService {
    pub fn new(repo: Option<Arc<dyn PropertyRepository>>) -> Self {
        Self { repo }
    }

    pub async fn list_for_broker(&self, broker_id: Uuid) -> Result<Vec<Property>, DomainError> {
        let repo = self.repo.as_ref().ok_or_else(|| {
            DomainError::NotImplemented("Repositorio de propiedades no configurado aún".to_string())
        })?;
        repo.list_by_broker(broker_id).await
    }

    pub async fn get_by_slug(&self, slug: &str) -> Result<Property, DomainError> {
        let repo = self.repo.as_ref().ok_or_else(|| {
            DomainError::NotImplemented("Repositorio de propiedades no configurado aún".to_string())
        })?;
        repo.find_by_slug(slug)
            .await?
            .ok_or_else(|| DomainError::NotFound(format!("Propiedad '{slug}' no encontrada")))
    }

    pub async fn create(&self, property: &Property) -> Result<Property, DomainError> {
        if property.rent_amount <= 0 {
            return Err(DomainError::Validation(
                "El canon de arriendo debe ser mayor a cero".to_string(),
            ));
        }
        let repo = self.repo.as_ref().ok_or_else(|| {
            DomainError::NotImplemented("Repositorio de propiedades no configurado aún".to_string())
        })?;
        repo.create(property).await
    }
}
