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

/// Best-effort metadata & heuristic parser for PortalInmobiliario / TocToc / Yapo listing URLs.
/// Never fails property creation if the external portal blocks automated fetches or times out.
pub async fn prefill_url(
    _auth: AuthBroker,
    Json(req): Json<PrefillUrlRequest>,
) -> Result<Json<PrefillUrlResponse>, ApiError> {
    let trimmed_url = req.url.trim();
    let html_snippet = fetch_listing_html_best_effort(trimmed_url).await;
    let parsed = extract_prefill_from_url_and_html(trimmed_url, html_snippet.as_deref());
    Ok(Json(parsed))
}

async fn fetch_listing_html_best_effort(url: &str) -> Option<String> {
    if !is_safe_public_http_url(url) {
        return None;
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(3))
        .user_agent("Mozilla/5.0 (compatible; ArrendatarioExpressBot/1.0)")
        .build()
        .ok()?;

    let resp = client.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }

    let bytes = resp.bytes().await.ok()?;
    let cap = bytes.len().min(131_072);
    Some(String::from_utf8_lossy(&bytes[..cap]).into_owned())
}

fn is_safe_public_http_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    let Some(rest) = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))
    else {
        return false;
    };
    let host_port = rest.split('/').next().unwrap_or_default();
    let host = host_port.split(':').next().unwrap_or_default();
    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.starts_with("127.")
        || host.starts_with("10.")
        || host.starts_with("192.168.")
        || host.starts_with("169.254.")
        || host.starts_with("0.")
        || host.contains('[')
    {
        return false;
    }
    if let Some(second) = host.strip_prefix("172.") {
        if let Some(octet) = second.split('.').next().and_then(|s| s.parse::<u8>().ok()) {
            if (16..=31).contains(&octet) {
                return false;
            }
        }
    }
    true
}

fn extract_prefill_from_url_and_html(url: &str, html: Option<&str>) -> PrefillUrlResponse {
    let known_comunas = [
        ("providencia", "Providencia"),
        ("las-condes", "Las Condes"),
        ("las condes", "Las Condes"),
        ("nunoa", "Ñuñoa"),
        ("ñuñoa", "Ñuñoa"),
        ("vitacura", "Vitacura"),
        ("santiago", "Santiago"),
        ("vina-del-mar", "Viña del Mar"),
        ("viña del mar", "Viña del Mar"),
        ("valparaiso", "Valparaíso"),
        ("valparaíso", "Valparaíso"),
        ("concepcion", "Concepción"),
        ("concepción", "Concepción"),
        ("lo-barnechea", "Lo Barnechea"),
        ("lo barnechea", "Lo Barnechea"),
        ("la-reina", "La Reina"),
        ("la reina", "La Reina"),
        ("macul", "Macul"),
        ("san-miguel", "San Miguel"),
        ("san miguel", "San Miguel"),
        ("la-florida", "La Florida"),
        ("la florida", "La Florida"),
        ("independencia", "Independencia"),
        ("estacion-central", "Estación Central"),
        ("temuco", "Temuco"),
        ("antofagasta", "Antofagasta"),
        ("la-serena", "La Serena"),
        ("puerto-montt", "Puerto Montt"),
    ];

    let meta_title = html
        .and_then(|h| extract_meta_content(h, "og:title").or_else(|| extract_html_tag(h, "title")));
    let meta_desc = html.and_then(|h| {
        extract_meta_content(h, "og:description").or_else(|| extract_meta_content(h, "description"))
    });

    let combined_lower = format!(
        "{} {} {}",
        url,
        meta_title.as_deref().unwrap_or_default(),
        meta_desc.as_deref().unwrap_or_default()
    )
    .to_lowercase();

    let comuna = known_comunas
        .iter()
        .find(|(needle, _)| combined_lower.contains(needle))
        .map(|(_, display)| (*display).to_string())
        .unwrap_or_else(|| "Providencia".to_string());

    let title = meta_title
        .map(|t| {
            t.split('|')
                .next()
                .unwrap_or(&t)
                .split(" - Portal")
                .next()
                .unwrap_or(&t)
                .trim()
                .to_string()
        })
        .filter(|t| t.len() >= 6)
        .unwrap_or_else(|| {
            if combined_lower.contains("casa") {
                format!("Casa en arriendo en {comuna}")
            } else if combined_lower.contains("estudio") {
                format!("Departamento Estudio en {comuna}")
            } else {
                format!("Departamento 2D 2B en {comuna}")
            }
        });

    let (rent_amount, rent_currency) =
        parse_rent_from_text(&combined_lower).unwrap_or((650_000, RentCurrency::Clp));

    let pets_allowed = combined_lower.contains("acepta mascota")
        || combined_lower.contains("pet friendly")
        || combined_lower.contains("mascotas permitidas");

    PrefillUrlResponse {
        title,
        comuna,
        rent_amount,
        rent_currency,
        common_expenses_clp: 95_000,
        pets_allowed,
    }
}

fn extract_meta_content(html: &str, key: &str) -> Option<String> {
    let lower = html.to_lowercase();
    for attr in [format!("property=\"{key}\""), format!("name=\"{key}\"")] {
        if let Some(pos) = lower.find(&attr) {
            let window_start = pos.saturating_sub(200);
            let window_end = (pos + 400).min(html.len());
            let tag_slice = &html[window_start..window_end];
            let tag_lower = &lower[window_start..window_end];
            if let Some(cpos) = tag_lower.find("content=\"") {
                let rest = &tag_slice[cpos + 9..];
                if let Some(end_q) = rest.find('"') {
                    let val = rest[..end_q].trim();
                    if !val.is_empty() {
                        return Some(val.to_string());
                    }
                }
            }
        }
    }
    None
}

fn extract_html_tag(html: &str, tag: &str) -> Option<String> {
    let lower = html.to_lowercase();
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = lower.find(&open)? + open.len();
    let end = lower[start..].find(&close)? + start;
    let val = html[start..end].trim();
    if val.is_empty() {
        None
    } else {
        Some(val.to_string())
    }
}

fn parse_rent_from_text(lower: &str) -> Option<(i64, RentCurrency)> {
    // Match "uf 22" or "22 uf"
    let tokens: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '.')
        .filter(|s| !s.is_empty())
        .collect();

    for window in tokens.windows(2) {
        if window[0] == "uf" {
            if let Ok(val) = window[1].replace('.', "").parse::<i64>() {
                if (5..=300).contains(&val) {
                    return Some((val, RentCurrency::Uf));
                }
            }
        } else if window[1] == "uf" {
            if let Ok(val) = window[0].replace('.', "").parse::<i64>() {
                if (5..=300).contains(&val) {
                    return Some((val, RentCurrency::Uf));
                }
            }
        }
    }

    // Match CLP rent like "$650.000" or "650000"
    for tok in &tokens {
        let digits: String = tok.chars().filter(|c| c.is_ascii_digit()).collect();
        if let Ok(val) = digits.parse::<i64>() {
            if (200_000..=15_000_000).contains(&val) {
                return Some((val, RentCurrency::Clp));
            }
        }
    }

    None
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
