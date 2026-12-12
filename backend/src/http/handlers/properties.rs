use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::entities::{Property, PropertyRules, PropertyStatus, RentCurrency};
use crate::http::auth_extractor::AuthBroker;
use crate::http::error::ApiError;
use crate::http::state::AppState;

#[derive(Debug, Deserialize)]
pub struct ListPropertiesQuery {
    pub status: Option<PropertyStatus>,
}

#[derive(Debug, Serialize)]
pub struct ListPropertiesResponse {
    pub items: Vec<Property>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePropertyRequest {
    pub slug: Option<String>,
    pub source_url: Option<String>,
    pub title: String,
    pub comuna: String,
    pub rent_amount: i64,
    #[serde(default = "default_clp")]
    pub rent_currency: RentCurrency,
    #[serde(default)]
    pub common_expenses_clp: i64,
    #[serde(default)]
    pub pets_allowed: bool,
    pub available_from: Option<NaiveDate>,
    #[serde(default)]
    pub rules: PropertyRules,
}

fn default_clp() -> RentCurrency {
    RentCurrency::Clp
}

#[derive(Debug, Deserialize)]
pub struct UpdatePropertyRequest {
    pub title: Option<String>,
    pub comuna: Option<String>,
    pub rent_amount: Option<i64>,
    pub rent_currency: Option<RentCurrency>,
    pub common_expenses_clp: Option<i64>,
    pub pets_allowed: Option<bool>,
    pub available_from: Option<NaiveDate>,
    pub rules: Option<PropertyRules>,
    pub status: Option<PropertyStatus>,
}

#[derive(Debug, Deserialize)]
pub struct PrefillUrlRequest {
    pub url: String,
}

#[derive(Debug, Serialize)]
pub struct PrefillUrlResponse {
    pub title: String,
    pub comuna: String,
    pub rent_amount: i64,
    pub rent_currency: RentCurrency,
    pub common_expenses_clp: i64,
    pub pets_allowed: bool,
}

#[derive(Debug, Serialize)]
pub struct PublicPropertyBroker {
    pub full_name: String,
    pub agency_name: Option<String>,
    pub whatsapp_phone: String,
    pub logo_url: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct PublicPropertyResponse {
    pub property: Property,
    pub broker: PublicPropertyBroker,
}

pub async fn list_properties(
    auth: AuthBroker,
    State(state): State<AppState>,
    Query(query): Query<ListPropertiesQuery>,
) -> Result<Json<ListPropertiesResponse>, ApiError> {
    let mut items = state.repo.list_properties_by_broker(auth.broker_id).await?;
    if let Some(status) = query.status {
        items.retain(|p| p.status == status);
    }
    Ok(Json(ListPropertiesResponse { items }))
}

pub async fn create_property(
    auth: AuthBroker,
    State(state): State<AppState>,
    Json(req): Json<CreatePropertyRequest>,
) -> Result<(StatusCode, Json<Property>), ApiError> {
    if req.title.trim().is_empty() || req.comuna.trim().is_empty() {
        return Err(ApiError::validation(
            "El título y la comuna son obligatorios",
        ));
    }
    if req.rent_amount <= 0 {
        return Err(ApiError::validation(
            "El canon de arriendo debe ser mayor a cero",
        ));
    }

    let slug = req
        .slug
        .map(|s| slugify(&s))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let suffix = &Uuid::new_v4().to_string()[..6];
            format!(
                "{}-{suffix}",
                slugify(&format!("{} {}", req.comuna, req.title))
            )
        });

    let property = Property {
        id: Uuid::new_v4(),
        broker_id: auth.broker_id,
        slug,
        source_url: req.source_url,
        title: req.title.trim().to_string(),
        comuna: req.comuna.trim().to_string(),
        rent_amount: req.rent_amount,
        rent_currency: req.rent_currency,
        common_expenses_clp: req.common_expenses_clp.max(0),
        pets_allowed: req.pets_allowed,
        available_from: req.available_from,
        rules: req.rules,
        status: PropertyStatus::Active,
        created_at: Utc::now(),
    };

    let created = state.repo.create_property(&property).await?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn get_property(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(property_id): Path<Uuid>,
) -> Result<Json<Property>, ApiError> {
    let property = state
        .repo
        .find_property_by_id(auth.broker_id, property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;
    Ok(Json(property))
}

pub async fn patch_property(
    auth: AuthBroker,
    State(state): State<AppState>,
    Path(property_id): Path<Uuid>,
    Json(req): Json<UpdatePropertyRequest>,
) -> Result<Json<Property>, ApiError> {
    let mut property = state
        .repo
        .find_property_by_id(auth.broker_id, property_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Propiedad no encontrada"))?;

    if let Some(title) = req.title {
        property.title = title.trim().to_string();
    }
    if let Some(comuna) = req.comuna {
        property.comuna = comuna.trim().to_string();
    }
    if let Some(rent) = req.rent_amount {
        if rent <= 0 {
            return Err(ApiError::validation(
                "El canon de arriendo debe ser mayor a cero",
            ));
        }
        property.rent_amount = rent;
    }
    if let Some(currency) = req.rent_currency {
        property.rent_currency = currency;
    }
    if let Some(gc) = req.common_expenses_clp {
        property.common_expenses_clp = gc.max(0);
    }
    if let Some(pets) = req.pets_allowed {
        property.pets_allowed = pets;
    }
    if req.available_from.is_some() {
        property.available_from = req.available_from;
    }
    if let Some(rules) = req.rules {
        property.rules = rules;
    }
    if let Some(status) = req.status {
        property.status = status;
    }

    let updated = state.repo.update_property(&property).await?;
    Ok(Json(updated))
}

/// Best-effort heuristic parser for PortalInmobiliario / TocToc / Yapo listing URLs.
pub async fn prefill_url(
    _auth: AuthBroker,
    Json(req): Json<PrefillUrlRequest>,
) -> Result<Json<PrefillUrlResponse>, ApiError> {
    let lower = req.url.to_lowercase();
    let known_comunas = [
        ("providencia", "Providencia"),
        ("las-condes", "Las Condes"),
        ("nunoa", "Ñuñoa"),
        ("vitacura", "Vitacura"),
        ("santiago", "Santiago"),
        ("vina-del-mar", "Viña del Mar"),
        ("concepcion", "Concepción"),
        ("lo-barnechea", "Lo Barnechea"),
        ("la-reina", "La Reina"),
        ("macul", "Macul"),
    ];

    let comuna = known_comunas
        .iter()
        .find(|(slug, _)| lower.contains(slug))
        .map(|(_, display)| (*display).to_string())
        .unwrap_or_else(|| "Providencia".to_string());

    let title = if lower.contains("casa") {
        format!("Casa en arriendo en {comuna}")
    } else if lower.contains("estudio") {
        format!("Departamento Estudio en {comuna}")
    } else {
        format!("Departamento 2D 2B en {comuna}")
    };

    Ok(Json(PrefillUrlResponse {
        title,
        comuna,
        rent_amount: 650_000,
        rent_currency: RentCurrency::Clp,
        common_expenses_clp: 95_000,
        pets_allowed: false,
    }))
}

pub async fn get_public_property(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> Result<Json<PublicPropertyResponse>, ApiError> {
    let property = state
        .repo
        .find_property_by_slug(&slug)
        .await?
        .filter(|p| p.status == PropertyStatus::Active)
        .ok_or_else(|| ApiError::not_found("Propiedad no disponible o no encontrada"))?;

    let broker = state
        .repo
        .find_broker_by_id(property.broker_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Corredor no encontrado"))?;

    Ok(Json(PublicPropertyResponse {
        property,
        broker: PublicPropertyBroker {
            full_name: broker.full_name,
            agency_name: broker.agency_name,
            whatsapp_phone: broker.whatsapp_phone,
            logo_url: broker.logo_url,
        },
    }))
}

fn slugify(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_dash = false;
    for ch in input.chars() {
        let mapped = match ch.to_ascii_lowercase() {
            'á' | 'à' | 'ä' => 'a',
            'é' | 'è' | 'ë' => 'e',
            'í' | 'ì' | 'ï' => 'i',
            'ó' | 'ò' | 'ö' => 'o',
            'ú' | 'ù' | 'ü' => 'u',
            'ñ' => 'n',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        };
        if mapped == '-' {
            if !prev_dash && !out.is_empty() {
                out.push('-');
                prev_dash = true;
            }
        } else {
            out.push(mapped);
            prev_dash = false;
        }
    }
    out.trim_matches('-').chars().take(48).collect()
}
