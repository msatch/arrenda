use std::time::Duration;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions, PgRow, PgSslMode};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::domain::entities::{
    Application, ApplicationStatus, Broker, Document, DocumentType, DocumentUploadStatus,
    EmploymentType, Extraction, LandlordDecision, LandlordShare, Participant, ParticipantRole,
    PlanTier, Property, PropertyRules, PropertyStatus, RentCurrency, User, VerificationCheck,
    VerificationSeverity, WorkspaceInvite, WorkspaceMember, WorkspaceMemberDetail, WorkspaceRole,
    WorkspaceSummary,
};
use crate::domain::error::DomainError;
use crate::domain::ports::ArrendaRepository;
use crate::infrastructure::config::AppConfig;

/// Builds a SQLx PostgreSQL connection pool with TLS enabled.
pub async fn create_pg_pool(config: &AppConfig) -> Result<PgPool, DomainError> {
    let host = config
        .db_host
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_HOST no configurado".to_string()))?;
    let database = config
        .db_name
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_NAME no configurado".to_string()))?;
    let username = config
        .db_username
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_USERNAME no configurado".to_string()))?;
    let password = config
        .db_password
        .as_deref()
        .ok_or_else(|| DomainError::Configuration("DB_PASSWORD no configurado".to_string()))?;

    let ssl_mode = if host == "localhost" || host == "127.0.0.1" {
        PgSslMode::Prefer
    } else {
        PgSslMode::Require
    };

    let options = PgConnectOptions::new()
        .host(host)
        .port(config.db_port)
        .database(database)
        .username(username)
        .password(password)
        .ssl_mode(ssl_mode);

    PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(options)
        .await
        .map_err(|err| DomainError::Persistence(format!("No se pudo conectar a PostgreSQL: {err}")))
}

/// Runs embedded SQL migrations from `backend/migrations/`.
pub async fn run_migrations(pool: &PgPool) -> Result<(), DomainError> {
    sqlx::migrate!("./migrations")
        .run(pool)
        .await
        .map_err(|err| DomainError::Persistence(format!("Error ejecutando migraciones: {err}")))
}

/// PostgreSQL implementation of `ArrendaRepository` enforcing `broker_id` tenant isolation.
#[derive(Clone)]
pub struct PostgresRepository {
    pool: PgPool,
}

impl PostgresRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

fn db_err(err: sqlx::Error) -> DomainError {
    DomainError::Persistence(format!("Error PostgreSQL: {err}"))
}

fn enum_to_str<T: serde::Serialize>(val: &T) -> String {
    serde_json::to_value(val)
        .ok()
        .and_then(|v| v.as_str().map(ToOwned::to_owned))
        .unwrap_or_default()
}

fn enum_from_str<T: serde::de::DeserializeOwned>(raw: &str) -> Result<T, DomainError> {
    serde_json::from_value(serde_json::Value::String(raw.to_string()))
        .map_err(|err| DomainError::Persistence(format!("Valor enum inválido '{raw}': {err}")))
}

fn map_user(row: &PgRow) -> Result<User, DomainError> {
    Ok(User {
        id: row.try_get("id").map_err(db_err)?,
        email: row.try_get("email").map_err(db_err)?,
        password_hash: row.try_get("password_hash").map_err(db_err)?,
        google_sub: row.try_get("google_sub").map_err(db_err)?,
        full_name: row.try_get("full_name").map_err(db_err)?,
        trial_granted_at: row.try_get("trial_granted_at").map_err(db_err)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

fn map_workspace_member(row: &PgRow) -> Result<WorkspaceMember, DomainError> {
    Ok(WorkspaceMember {
        id: row.try_get("id").map_err(db_err)?,
        user_id: row.try_get("user_id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        role: enum_from_str::<WorkspaceRole>(row.try_get::<&str, _>("role").map_err(db_err)?)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

fn map_workspace_invite(row: &PgRow) -> Result<WorkspaceInvite, DomainError> {
    Ok(WorkspaceInvite {
        id: row.try_get("id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        email: row.try_get("email").map_err(db_err)?,
        role: enum_from_str::<WorkspaceRole>(row.try_get::<&str, _>("role").map_err(db_err)?)?,
        token: row.try_get("token").map_err(db_err)?,
        invited_by: row.try_get("invited_by").map_err(db_err)?,
        expires_at: row.try_get("expires_at").map_err(db_err)?,
        accepted_at: row.try_get("accepted_at").map_err(db_err)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

fn map_broker(row: &PgRow) -> Result<Broker, DomainError> {
    Ok(Broker {
        id: row.try_get("id").map_err(db_err)?,
        user_id: row.try_get("user_id").map_err(db_err)?,
        full_name: row.try_get("full_name").map_err(db_err)?,
        agency_name: row.try_get("agency_name").map_err(db_err)?,
        whatsapp_phone: row.try_get("whatsapp_phone").map_err(db_err)?,
        logo_url: row.try_get("logo_url").map_err(db_err)?,
        plan_tier: enum_from_str::<PlanTier>(row.try_get::<&str, _>("plan_tier").map_err(db_err)?)?,
        credits_remaining: row.try_get("credits_remaining").map_err(db_err)?,
        seat_limit: row.try_get("seat_limit").unwrap_or(1),
        tax_rut: row.try_get("tax_rut").ok().flatten(),
        razon_social: row.try_get("razon_social").ok().flatten(),
        password_hash: row.try_get("password_hash").map_err(db_err)?,
        google_sub: row.try_get("google_sub").map_err(db_err)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

fn map_property(row: &PgRow) -> Result<Property, DomainError> {
    let rules_val: serde_json::Value = row.try_get("rules_json").map_err(db_err)?;
    let rules: PropertyRules = serde_json::from_value(rules_val).unwrap_or_default();
    Ok(Property {
        id: row.try_get("id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        slug: row.try_get("slug").map_err(db_err)?,
        source_url: row.try_get("source_url").map_err(db_err)?,
        title: row.try_get("title").map_err(db_err)?,
        comuna: row.try_get("comuna").map_err(db_err)?,
        rent_amount: row.try_get("rent_amount").map_err(db_err)?,
        rent_currency: enum_from_str::<RentCurrency>(
            row.try_get::<&str, _>("rent_currency").map_err(db_err)?,
        )?,
        common_expenses_clp: row.try_get("common_expenses_clp").map_err(db_err)?,
        pets_allowed: row.try_get("pets_allowed").map_err(db_err)?,
        available_from: row.try_get("available_from").map_err(db_err)?,
        rules,
        status: enum_from_str::<PropertyStatus>(row.try_get::<&str, _>("status").map_err(db_err)?)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

fn map_application(row: &PgRow) -> Result<Application, DomainError> {
    Ok(Application {
        id: row.try_get("id").map_err(db_err)?,
        property_id: row.try_get("property_id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        status: enum_from_str::<ApplicationStatus>(
            row.try_get::<&str, _>("status").map_err(db_err)?,
        )?,
        prequal_passed: row.try_get("prequal_passed").map_err(db_err)?,
        prequal_answers: row.try_get("prequal_answers_json").map_err(db_err)?,
        resume_token: row.try_get("resume_token").map_err(db_err)?,
        consent_accepted_at: row.try_get("consent_accepted_at").map_err(db_err)?,
        broker_notes: row.try_get("broker_notes").map_err(db_err)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

fn map_participant(row: &PgRow) -> Result<Participant, DomainError> {
    Ok(Participant {
        id: row.try_get("id").map_err(db_err)?,
        application_id: row.try_get("application_id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        role: enum_from_str::<ParticipantRole>(row.try_get::<&str, _>("role").map_err(db_err)?)?,
        employment_type: enum_from_str::<EmploymentType>(
            row.try_get::<&str, _>("employment_type").map_err(db_err)?,
        )?,
        full_name: row.try_get("full_name").map_err(db_err)?,
        rut: row.try_get("rut").map_err(db_err)?,
        email: row.try_get("email").map_err(db_err)?,
        whatsapp_phone: row.try_get("whatsapp_phone").map_err(db_err)?,
        declared_income_clp: row.try_get("declared_income_clp").map_err(db_err)?,
        delegate_token: row.try_get("delegate_token").map_err(db_err)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

fn map_document(row: &PgRow) -> Result<Document, DomainError> {
    Ok(Document {
        id: row.try_get("id").map_err(db_err)?,
        participant_id: row.try_get("participant_id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        doc_type: enum_from_str::<DocumentType>(
            row.try_get::<&str, _>("doc_type").map_err(db_err)?,
        )?,
        storage_path: row.try_get("storage_path").map_err(db_err)?,
        mime_type: row.try_get("mime_type").map_err(db_err)?,
        upload_status: enum_from_str::<DocumentUploadStatus>(
            row.try_get::<&str, _>("upload_status").map_err(db_err)?,
        )?,
        rejection_reason: row.try_get("rejection_reason").map_err(db_err)?,
        uploaded_at: row.try_get("uploaded_at").map_err(db_err)?,
        expires_at: row.try_get("expires_at").map_err(db_err)?,
    })
}

fn map_extraction(row: &PgRow) -> Result<Extraction, DomainError> {
    Ok(Extraction {
        id: row.try_get("id").map_err(db_err)?,
        document_id: row.try_get("document_id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        schema_version: row.try_get("schema_version").map_err(db_err)?,
        raw_json: row.try_get("raw_json").map_err(db_err)?,
        confidence: row.try_get("confidence").map_err(db_err)?,
        extracted_at: row.try_get("extracted_at").map_err(db_err)?,
    })
}

fn map_check(row: &PgRow) -> Result<VerificationCheck, DomainError> {
    Ok(VerificationCheck {
        id: row.try_get("id").map_err(db_err)?,
        application_id: row.try_get("application_id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        check_code: row.try_get("check_code").map_err(db_err)?,
        severity: enum_from_str::<VerificationSeverity>(
            row.try_get::<&str, _>("severity").map_err(db_err)?,
        )?,
        title: row.try_get("title").map_err(db_err)?,
        detail: row.try_get("detail").map_err(db_err)?,
        broker_override_note: row.try_get("broker_override_note").map_err(db_err)?,
        broker_dismissed: row.try_get("broker_dismissed").map_err(db_err)?,
        computed_at: row.try_get("computed_at").map_err(db_err)?,
    })
}

fn map_share(row: &PgRow) -> Result<LandlordShare, DomainError> {
    Ok(LandlordShare {
        id: row.try_get("id").map_err(db_err)?,
        application_id: row.try_get("application_id").map_err(db_err)?,
        broker_id: row.try_get("broker_id").map_err(db_err)?,
        share_token: row.try_get("share_token").map_err(db_err)?,
        pin_hash: row.try_get("pin_hash").map_err(db_err)?,
        include_raw_docs: row.try_get("include_raw_docs").map_err(db_err)?,
        expires_at: row.try_get("expires_at").map_err(db_err)?,
        landlord_decision: enum_from_str::<LandlordDecision>(
            row.try_get::<&str, _>("landlord_decision")
                .map_err(db_err)?,
        )?,
        landlord_comment: row.try_get("landlord_comment").map_err(db_err)?,
        decided_at: row.try_get("decided_at").map_err(db_err)?,
        created_at: row.try_get("created_at").map_err(db_err)?,
    })
}

#[async_trait]
impl ArrendaRepository for PostgresRepository {
    async fn create_user(&self, user: &User) -> Result<User, DomainError> {
        let row = sqlx::query(
            "INSERT INTO users (id, email, password_hash, google_sub, full_name, trial_granted_at, created_at)
             VALUES ($1, LOWER(TRIM($2)), $3, $4, $5, $6, $7) RETURNING *",
        )
        .bind(user.id)
        .bind(&user.email)
        .bind(&user.password_hash)
        .bind(&user.google_sub)
        .bind(&user.full_name)
        .bind(user.trial_granted_at)
        .bind(user.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(|err| {
            if let sqlx::Error::Database(ref db) = err {
                if db.code().as_deref() == Some("23505") {
                    return DomainError::Conflict(
                        "Ya existe una cuenta registrada con ese correo".to_string(),
                    );
                }
            }
            db_err(err)
        })?;
        map_user(&row)
    }

    async fn find_user_by_id(&self, user_id: Uuid) -> Result<Option<User>, DomainError> {
        let row = sqlx::query("SELECT * FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_user).transpose()
    }

    async fn find_user_by_email(&self, email: &str) -> Result<Option<User>, DomainError> {
        let row = sqlx::query("SELECT * FROM users WHERE LOWER(email) = LOWER(TRIM($1))")
            .bind(email)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_user).transpose()
    }

    async fn find_user_by_google_sub(&self, google_sub: &str) -> Result<Option<User>, DomainError> {
        let row = sqlx::query("SELECT * FROM users WHERE google_sub = $1")
            .bind(google_sub)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_user).transpose()
    }

    async fn update_user(&self, user: &User) -> Result<User, DomainError> {
        let row = sqlx::query(
            "UPDATE users
             SET full_name = $2, password_hash = $3, google_sub = $4, trial_granted_at = $5
             WHERE id = $1
             RETURNING *",
        )
        .bind(user.id)
        .bind(&user.full_name)
        .bind(&user.password_hash)
        .bind(&user.google_sub)
        .bind(user.trial_granted_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_user(&row)
    }

    async fn add_workspace_member(
        &self,
        member: &WorkspaceMember,
    ) -> Result<WorkspaceMember, DomainError> {
        let row = sqlx::query(
            "INSERT INTO workspace_members (id, user_id, broker_id, role, created_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id, broker_id) DO UPDATE SET role = EXCLUDED.role
             RETURNING *",
        )
        .bind(member.id)
        .bind(member.user_id)
        .bind(member.broker_id)
        .bind(enum_to_str(&member.role))
        .bind(member.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_workspace_member(&row)
    }

    async fn find_workspace_member(
        &self,
        user_id: Uuid,
        broker_id: Uuid,
    ) -> Result<Option<WorkspaceMember>, DomainError> {
        let row =
            sqlx::query("SELECT * FROM workspace_members WHERE user_id = $1 AND broker_id = $2")
                .bind(user_id)
                .bind(broker_id)
                .fetch_optional(&self.pool)
                .await
                .map_err(db_err)?;
        row.as_ref().map(map_workspace_member).transpose()
    }

    async fn list_user_workspaces(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<WorkspaceSummary>, DomainError> {
        let rows = sqlx::query(
            "SELECT b.*, wm.role AS member_role
             FROM workspace_members wm
             INNER JOIN brokers b ON b.id = wm.broker_id
             WHERE wm.user_id = $1
             ORDER BY b.created_at ASC",
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;

        let mut out = Vec::with_capacity(rows.len());
        for row in &rows {
            let broker = map_broker(row)?;
            let role = enum_from_str::<WorkspaceRole>(
                row.try_get::<&str, _>("member_role").map_err(db_err)?,
            )?;
            out.push(WorkspaceSummary { broker, role });
        }
        Ok(out)
    }

    async fn list_workspace_members(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<WorkspaceMemberDetail>, DomainError> {
        let rows = sqlx::query(
            "SELECT wm.id, wm.user_id, wm.broker_id, u.email, u.full_name, wm.role, wm.created_at
             FROM workspace_members wm
             INNER JOIN users u ON u.id = wm.user_id
             WHERE wm.broker_id = $1
             ORDER BY wm.created_at ASC",
        )
        .bind(broker_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;

        let mut out = Vec::with_capacity(rows.len());
        for row in &rows {
            out.push(WorkspaceMemberDetail {
                id: row.try_get("id").map_err(db_err)?,
                user_id: row.try_get("user_id").map_err(db_err)?,
                broker_id: row.try_get("broker_id").map_err(db_err)?,
                email: row.try_get("email").map_err(db_err)?,
                full_name: row.try_get("full_name").map_err(db_err)?,
                role: enum_from_str::<WorkspaceRole>(
                    row.try_get::<&str, _>("role").map_err(db_err)?,
                )?,
                created_at: row.try_get("created_at").map_err(db_err)?,
            });
        }
        Ok(out)
    }

    async fn remove_workspace_member(
        &self,
        broker_id: Uuid,
        user_id: Uuid,
    ) -> Result<bool, DomainError> {
        let res =
            sqlx::query("DELETE FROM workspace_members WHERE broker_id = $1 AND user_id = $2")
                .bind(broker_id)
                .bind(user_id)
                .execute(&self.pool)
                .await
                .map_err(db_err)?;
        Ok(res.rows_affected() > 0)
    }

    async fn create_workspace_invite(
        &self,
        invite: &WorkspaceInvite,
    ) -> Result<WorkspaceInvite, DomainError> {
        let row = sqlx::query(
            "INSERT INTO workspace_invites (id, broker_id, email, role, token, invited_by, expires_at, accepted_at, created_at)
             VALUES ($1, $2, LOWER(TRIM($3)), $4, $5, $6, $7, $8, $9)
             RETURNING *",
        )
        .bind(invite.id)
        .bind(invite.broker_id)
        .bind(&invite.email)
        .bind(enum_to_str(&invite.role))
        .bind(&invite.token)
        .bind(invite.invited_by)
        .bind(invite.expires_at)
        .bind(invite.accepted_at)
        .bind(invite.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_workspace_invite(&row)
    }

    async fn find_workspace_invite_by_token(
        &self,
        token: &str,
    ) -> Result<Option<WorkspaceInvite>, DomainError> {
        let row = sqlx::query("SELECT * FROM workspace_invites WHERE token = $1")
            .bind(token)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_workspace_invite).transpose()
    }

    async fn list_workspace_invites(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<WorkspaceInvite>, DomainError> {
        let rows = sqlx::query(
            "SELECT * FROM workspace_invites
             WHERE broker_id = $1 AND accepted_at IS NULL
             ORDER BY created_at DESC",
        )
        .bind(broker_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_workspace_invite).collect()
    }

    async fn mark_workspace_invite_accepted(
        &self,
        invite_id: Uuid,
        accepted_at: DateTime<Utc>,
    ) -> Result<(), DomainError> {
        sqlx::query("UPDATE workspace_invites SET accepted_at = $2 WHERE id = $1")
            .bind(invite_id)
            .bind(accepted_at)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(())
    }

    async fn delete_workspace_invite(
        &self,
        broker_id: Uuid,
        invite_id: Uuid,
    ) -> Result<bool, DomainError> {
        let res = sqlx::query("DELETE FROM workspace_invites WHERE broker_id = $1 AND id = $2")
            .bind(broker_id)
            .bind(invite_id)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(res.rows_affected() > 0)
    }

    async fn create_broker(&self, broker: &Broker) -> Result<Broker, DomainError> {
        let row = sqlx::query(
            "INSERT INTO brokers (id, user_id, full_name, agency_name, whatsapp_phone, logo_url, plan_tier, credits_remaining, seat_limit, tax_rut, razon_social, password_hash, google_sub, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
        )
        .bind(broker.id)
        .bind(&broker.user_id)
        .bind(&broker.full_name)
        .bind(&broker.agency_name)
        .bind(&broker.whatsapp_phone)
        .bind(&broker.logo_url)
        .bind(enum_to_str(&broker.plan_tier))
        .bind(broker.credits_remaining)
        .bind(broker.seat_limit)
        .bind(&broker.tax_rut)
        .bind(&broker.razon_social)
        .bind(&broker.password_hash)
        .bind(&broker.google_sub)
        .bind(broker.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_broker(&row)
    }

    async fn find_broker_by_id(&self, broker_id: Uuid) -> Result<Option<Broker>, DomainError> {
        let row = sqlx::query("SELECT * FROM brokers WHERE id = $1")
            .bind(broker_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_broker).transpose()
    }

    async fn find_broker_by_user_id(&self, user_id: &str) -> Result<Option<Broker>, DomainError> {
        let row = sqlx::query(
            "SELECT * FROM brokers WHERE LOWER(user_id) = LOWER($1) ORDER BY created_at ASC LIMIT 1",
        )
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        row.as_ref().map(map_broker).transpose()
    }

    async fn find_broker_by_google_sub(
        &self,
        google_sub: &str,
    ) -> Result<Option<Broker>, DomainError> {
        let row = sqlx::query(
            "SELECT * FROM brokers WHERE google_sub = $1 ORDER BY created_at ASC LIMIT 1",
        )
        .bind(google_sub)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        row.as_ref().map(map_broker).transpose()
    }

    async fn update_broker(&self, broker: &Broker) -> Result<Broker, DomainError> {
        let row = sqlx::query(
            "UPDATE brokers
             SET full_name=$2, agency_name=$3, whatsapp_phone=$4, logo_url=$5, tax_rut=$6, razon_social=$7, google_sub=$8
             WHERE id=$1 RETURNING *",
        )
        .bind(broker.id)
        .bind(&broker.full_name)
        .bind(&broker.agency_name)
        .bind(&broker.whatsapp_phone)
        .bind(&broker.logo_url)
        .bind(&broker.tax_rut)
        .bind(&broker.razon_social)
        .bind(&broker.google_sub)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_broker(&row)
    }

    async fn credit_broker_plan(
        &self,
        broker_id: Uuid,
        plan_tier: PlanTier,
        credits_to_add: i32,
    ) -> Result<Broker, DomainError> {
        let row = sqlx::query(
            "UPDATE brokers
             SET plan_tier = CASE
                 WHEN $2 = 'prepago' AND plan_tier IN ('independiente', 'pro') THEN plan_tier
                 ELSE $2
             END,
             seat_limit = CASE
                 WHEN $2 = 'pro' THEN GREATEST(seat_limit, 3)
                 ELSE seat_limit
             END,
             credits_remaining = credits_remaining + $3
             WHERE id = $1
             RETURNING *",
        )
        .bind(broker_id)
        .bind(enum_to_str(&plan_tier))
        .bind(credits_to_add)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?
        .ok_or_else(|| DomainError::NotFound("Corredor no encontrado".to_string()))?;
        map_broker(&row)
    }

    async fn decrement_broker_credit(&self, broker_id: Uuid) -> Result<Broker, DomainError> {
        let row = sqlx::query(
            "UPDATE brokers SET credits_remaining = credits_remaining - 1 WHERE id = $1 AND credits_remaining > 0 RETURNING *",
        )
        .bind(broker_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        match row {
            Some(r) => map_broker(&r),
            None => Err(DomainError::PaymentRequired(
                "Has agotado tus evaluaciones disponibles. Actualiza tu plan o compra un Pack Prepago para continuar."
                    .to_string(),
            )),
        }
    }

    async fn create_property(&self, property: &Property) -> Result<Property, DomainError> {
        let rules_json = serde_json::to_value(&property.rules).unwrap_or_default();
        let row = sqlx::query(
            "INSERT INTO properties (id, broker_id, slug, source_url, title, comuna, rent_amount, rent_currency, common_expenses_clp, pets_allowed, available_from, rules_json, status, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
        )
        .bind(property.id)
        .bind(property.broker_id)
        .bind(&property.slug)
        .bind(&property.source_url)
        .bind(&property.title)
        .bind(&property.comuna)
        .bind(property.rent_amount)
        .bind(enum_to_str(&property.rent_currency))
        .bind(property.common_expenses_clp)
        .bind(property.pets_allowed)
        .bind(property.available_from)
        .bind(rules_json)
        .bind(enum_to_str(&property.status))
        .bind(property.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_property(&row)
    }

    async fn find_property_by_id(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Option<Property>, DomainError> {
        let row = sqlx::query("SELECT * FROM properties WHERE id = $1 AND broker_id = $2")
            .bind(property_id)
            .bind(broker_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_property).transpose()
    }

    async fn find_property_by_slug(&self, slug: &str) -> Result<Option<Property>, DomainError> {
        let row = sqlx::query("SELECT * FROM properties WHERE slug = $1")
            .bind(slug)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_property).transpose()
    }

    async fn list_properties_by_broker(
        &self,
        broker_id: Uuid,
    ) -> Result<Vec<Property>, DomainError> {
        let rows =
            sqlx::query("SELECT * FROM properties WHERE broker_id = $1 ORDER BY created_at DESC")
                .bind(broker_id)
                .fetch_all(&self.pool)
                .await
                .map_err(db_err)?;
        rows.iter().map(map_property).collect()
    }

    async fn update_property(&self, property: &Property) -> Result<Property, DomainError> {
        let rules_json = serde_json::to_value(&property.rules).unwrap_or_default();
        let row = sqlx::query(
            "UPDATE properties SET title=$3, comuna=$4, rent_amount=$5, rent_currency=$6, common_expenses_clp=$7, pets_allowed=$8, available_from=$9, rules_json=$10, status=$11
             WHERE id=$1 AND broker_id=$2 RETURNING *",
        )
        .bind(property.id)
        .bind(property.broker_id)
        .bind(&property.title)
        .bind(&property.comuna)
        .bind(property.rent_amount)
        .bind(enum_to_str(&property.rent_currency))
        .bind(property.common_expenses_clp)
        .bind(property.pets_allowed)
        .bind(property.available_from)
        .bind(rules_json)
        .bind(enum_to_str(&property.status))
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_property(&row)
    }

    async fn create_application(&self, app: &Application) -> Result<Application, DomainError> {
        let row = sqlx::query(
            "INSERT INTO applications (id, property_id, broker_id, status, prequal_passed, prequal_answers_json, resume_token, consent_accepted_at, broker_notes, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
        )
        .bind(app.id)
        .bind(app.property_id)
        .bind(app.broker_id)
        .bind(enum_to_str(&app.status))
        .bind(app.prequal_passed)
        .bind(&app.prequal_answers)
        .bind(&app.resume_token)
        .bind(app.consent_accepted_at)
        .bind(&app.broker_notes)
        .bind(app.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_application(&row)
    }

    async fn find_application_by_id(
        &self,
        broker_id: Uuid,
        application_id: Uuid,
    ) -> Result<Option<Application>, DomainError> {
        let row = sqlx::query("SELECT * FROM applications WHERE id = $1 AND broker_id = $2")
            .bind(application_id)
            .bind(broker_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_application).transpose()
    }

    async fn find_application_by_resume_token(
        &self,
        resume_token: &str,
    ) -> Result<Option<Application>, DomainError> {
        let row = sqlx::query("SELECT * FROM applications WHERE resume_token = $1")
            .bind(resume_token)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_application).transpose()
    }

    async fn list_applications_by_property(
        &self,
        broker_id: Uuid,
        property_id: Uuid,
    ) -> Result<Vec<Application>, DomainError> {
        let rows = sqlx::query(
            "SELECT * FROM applications WHERE broker_id = $1 AND property_id = $2 ORDER BY created_at DESC",
        )
        .bind(broker_id)
        .bind(property_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_application).collect()
    }

    async fn update_application(&self, app: &Application) -> Result<Application, DomainError> {
        let row = sqlx::query(
            "UPDATE applications SET status=$3, consent_accepted_at=$4, broker_notes=$5 WHERE id=$1 AND broker_id=$2 RETURNING *",
        )
        .bind(app.id)
        .bind(app.broker_id)
        .bind(enum_to_str(&app.status))
        .bind(app.consent_accepted_at)
        .bind(&app.broker_notes)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_application(&row)
    }

    async fn create_participant(
        &self,
        participant: &Participant,
    ) -> Result<Participant, DomainError> {
        let row = sqlx::query(
            "INSERT INTO participants (id, application_id, broker_id, role, employment_type, full_name, rut, email, whatsapp_phone, declared_income_clp, delegate_token, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
        )
        .bind(participant.id)
        .bind(participant.application_id)
        .bind(participant.broker_id)
        .bind(enum_to_str(&participant.role))
        .bind(enum_to_str(&participant.employment_type))
        .bind(&participant.full_name)
        .bind(&participant.rut)
        .bind(&participant.email)
        .bind(&participant.whatsapp_phone)
        .bind(participant.declared_income_clp)
        .bind(&participant.delegate_token)
        .bind(participant.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_participant(&row)
    }

    async fn find_participant_by_delegate_token(
        &self,
        delegate_token: &str,
    ) -> Result<Option<Participant>, DomainError> {
        let row = sqlx::query("SELECT * FROM participants WHERE delegate_token = $1")
            .bind(delegate_token)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_participant).transpose()
    }

    async fn list_participants_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Participant>, DomainError> {
        let rows = sqlx::query(
            "SELECT * FROM participants WHERE application_id = $1 ORDER BY created_at ASC",
        )
        .bind(application_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_participant).collect()
    }

    async fn create_document(&self, doc: &Document) -> Result<Document, DomainError> {
        let row = sqlx::query(
            "INSERT INTO documents (id, participant_id, broker_id, doc_type, storage_path, mime_type, upload_status, rejection_reason, uploaded_at, expires_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
        )
        .bind(doc.id)
        .bind(doc.participant_id)
        .bind(doc.broker_id)
        .bind(enum_to_str(&doc.doc_type))
        .bind(&doc.storage_path)
        .bind(&doc.mime_type)
        .bind(enum_to_str(&doc.upload_status))
        .bind(&doc.rejection_reason)
        .bind(doc.uploaded_at)
        .bind(doc.expires_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_document(&row)
    }

    async fn find_document_by_id(
        &self,
        document_id: Uuid,
    ) -> Result<Option<Document>, DomainError> {
        let row = sqlx::query("SELECT * FROM documents WHERE id = $1")
            .bind(document_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_document).transpose()
    }

    async fn list_documents_by_participant(
        &self,
        participant_id: Uuid,
    ) -> Result<Vec<Document>, DomainError> {
        let rows = sqlx::query(
            "SELECT * FROM documents WHERE participant_id = $1 ORDER BY uploaded_at ASC",
        )
        .bind(participant_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_document).collect()
    }

    async fn list_documents_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Document>, DomainError> {
        let rows = sqlx::query(
            "SELECT d.* FROM documents d INNER JOIN participants p ON d.participant_id = p.id WHERE p.application_id = $1 ORDER BY d.uploaded_at ASC",
        )
        .bind(application_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_document).collect()
    }

    async fn update_document(&self, doc: &Document) -> Result<Document, DomainError> {
        let row = sqlx::query(
            "UPDATE documents SET upload_status=$2, rejection_reason=$3 WHERE id=$1 RETURNING *",
        )
        .bind(doc.id)
        .bind(enum_to_str(&doc.upload_status))
        .bind(&doc.rejection_reason)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_document(&row)
    }

    async fn purge_expired_documents(&self, now: DateTime<Utc>) -> Result<u64, DomainError> {
        let result = sqlx::query(
            "UPDATE documents SET storage_path = '', purged_at = $1 WHERE expires_at <= $1 AND purged_at IS NULL",
        )
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(result.rows_affected())
    }

    async fn create_extraction(&self, extraction: &Extraction) -> Result<Extraction, DomainError> {
        let row = sqlx::query(
            "INSERT INTO extractions (id, document_id, broker_id, schema_version, raw_json, confidence, extracted_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        )
        .bind(extraction.id)
        .bind(extraction.document_id)
        .bind(extraction.broker_id)
        .bind(&extraction.schema_version)
        .bind(&extraction.raw_json)
        .bind(extraction.confidence)
        .bind(extraction.extracted_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_extraction(&row)
    }

    async fn list_extractions_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<Extraction>, DomainError> {
        let rows = sqlx::query(
            "SELECT e.* FROM extractions e
             INNER JOIN documents d ON e.document_id = d.id
             INNER JOIN participants p ON d.participant_id = p.id
             WHERE p.application_id = $1 ORDER BY e.extracted_at ASC",
        )
        .bind(application_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_extraction).collect()
    }

    async fn replace_verification_checks(
        &self,
        application_id: Uuid,
        checks: &[VerificationCheck],
    ) -> Result<Vec<VerificationCheck>, DomainError> {
        sqlx::query("DELETE FROM verification_checks WHERE application_id = $1")
            .bind(application_id)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;

        let mut inserted = Vec::with_capacity(checks.len());
        for c in checks {
            let row = sqlx::query(
                "INSERT INTO verification_checks (id, application_id, broker_id, check_code, severity, title, detail, broker_override_note, broker_dismissed, computed_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
            )
            .bind(c.id)
            .bind(c.application_id)
            .bind(c.broker_id)
            .bind(&c.check_code)
            .bind(enum_to_str(&c.severity))
            .bind(&c.title)
            .bind(&c.detail)
            .bind(&c.broker_override_note)
            .bind(c.broker_dismissed)
            .bind(c.computed_at)
            .fetch_one(&self.pool)
            .await
            .map_err(db_err)?;
            inserted.push(map_check(&row)?);
        }
        Ok(inserted)
    }

    async fn list_verification_checks(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<VerificationCheck>, DomainError> {
        let rows = sqlx::query(
            "SELECT * FROM verification_checks WHERE application_id = $1 ORDER BY computed_at ASC",
        )
        .bind(application_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_check).collect()
    }

    async fn update_verification_check(
        &self,
        broker_id: Uuid,
        application_id: Uuid,
        check_id: Uuid,
        broker_dismissed: bool,
        broker_override_note: Option<String>,
    ) -> Result<Option<VerificationCheck>, DomainError> {
        let row = sqlx::query(
            "UPDATE verification_checks SET broker_dismissed=$4, broker_override_note=$5
             WHERE id=$1 AND application_id=$2 AND broker_id=$3 RETURNING *",
        )
        .bind(check_id)
        .bind(application_id)
        .bind(broker_id)
        .bind(broker_dismissed)
        .bind(broker_override_note)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        row.as_ref().map(map_check).transpose()
    }

    async fn create_landlord_share(
        &self,
        share: &LandlordShare,
    ) -> Result<LandlordShare, DomainError> {
        let row = sqlx::query(
            "INSERT INTO landlord_shares (id, application_id, broker_id, share_token, pin_hash, include_raw_docs, expires_at, landlord_decision, landlord_comment, decided_at, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
        )
        .bind(share.id)
        .bind(share.application_id)
        .bind(share.broker_id)
        .bind(&share.share_token)
        .bind(&share.pin_hash)
        .bind(share.include_raw_docs)
        .bind(share.expires_at)
        .bind(enum_to_str(&share.landlord_decision))
        .bind(&share.landlord_comment)
        .bind(share.decided_at)
        .bind(share.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_share(&row)
    }

    async fn find_landlord_share_by_token(
        &self,
        share_token: &str,
    ) -> Result<Option<LandlordShare>, DomainError> {
        let row = sqlx::query("SELECT * FROM landlord_shares WHERE share_token = $1")
            .bind(share_token)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(map_share).transpose()
    }

    async fn list_landlord_shares_by_application(
        &self,
        application_id: Uuid,
    ) -> Result<Vec<LandlordShare>, DomainError> {
        let rows = sqlx::query(
            "SELECT * FROM landlord_shares WHERE application_id = $1 ORDER BY created_at DESC",
        )
        .bind(application_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(map_share).collect()
    }

    async fn update_landlord_share(
        &self,
        share: &LandlordShare,
    ) -> Result<LandlordShare, DomainError> {
        let row = sqlx::query(
            "UPDATE landlord_shares SET landlord_decision=$2, landlord_comment=$3, decided_at=$4 WHERE id=$1 RETURNING *",
        )
        .bind(share.id)
        .bind(enum_to_str(&share.landlord_decision))
        .bind(&share.landlord_comment)
        .bind(share.decided_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        map_share(&row)
    }
}
