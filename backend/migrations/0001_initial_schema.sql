-- Arrendatario Express — Canonical Initial Schema (Phase 0)
-- All tenant-scoped tables include broker_id for strict tenant isolation.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Brokers (Corredores independientes / micro-corredoras)
CREATE TABLE IF NOT EXISTS brokers (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           TEXT NOT NULL UNIQUE,
    full_name         TEXT NOT NULL,
    agency_name       TEXT,
    whatsapp_phone    TEXT NOT NULL,
    logo_url          TEXT,
    plan_tier         TEXT NOT NULL DEFAULT 'free'
                      CHECK (plan_tier IN ('free', 'independiente', 'pro', 'prepago')),
    credits_remaining INTEGER NOT NULL DEFAULT 3 CHECK (credits_remaining >= 0),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_brokers_user_id ON brokers (user_id);

-- 2. Properties (Propiedades en arriendo)
CREATE TABLE IF NOT EXISTS properties (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    broker_id           UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    slug                TEXT NOT NULL UNIQUE,
    source_url          TEXT,
    title               TEXT NOT NULL,
    comuna              TEXT NOT NULL,
    rent_amount         BIGINT NOT NULL CHECK (rent_amount > 0),
    rent_currency       TEXT NOT NULL DEFAULT 'CLP'
                        CHECK (rent_currency IN ('CLP', 'UF')),
    common_expenses_clp BIGINT NOT NULL DEFAULT 0 CHECK (common_expenses_clp >= 0),
    pets_allowed        BOOLEAN NOT NULL DEFAULT FALSE,
    available_from      DATE,
    rules_json          JSONB NOT NULL DEFAULT '{
        "income_multiplier": 3.0,
        "include_gc": false,
        "allow_co_applicant": true,
        "aval_policy": "if_needed",
        "min_tenure_months": 6,
        "required_docs": ["cedula", "liquidacion", "afp_12m", "dicom_cmf"]
    }'::jsonb,
    status              TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'paused', 'rented', 'archived')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_properties_broker_id ON properties (broker_id);
CREATE INDEX IF NOT EXISTS idx_properties_slug ON properties (slug);
CREATE INDEX IF NOT EXISTS idx_properties_broker_status ON properties (broker_id, status);

-- 3. Applications (Postulaciones de arriendo)
CREATE TABLE IF NOT EXISTS applications (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id          UUID NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
    broker_id            UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    status               TEXT NOT NULL DEFAULT 'prequalifying'
                         CHECK (status IN (
                             'prequalifying',
                             'incomplete_docs',
                             'ready_for_review',
                             'sent_to_landlord',
                             'approved',
                             'rejected'
                         )),
    prequal_passed       BOOLEAN,
    prequal_answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    resume_token         TEXT NOT NULL UNIQUE,
    consent_accepted_at  TIMESTAMPTZ,
    broker_notes         TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_applications_property_id ON applications (property_id);
CREATE INDEX IF NOT EXISTS idx_applications_broker_id ON applications (broker_id);
CREATE INDEX IF NOT EXISTS idx_applications_broker_status ON applications (broker_id, status);
CREATE INDEX IF NOT EXISTS idx_applications_resume_token ON applications (resume_token);

-- 4. Participants (Postulante principal, Co-postulante / Complemento de renta, Aval)
CREATE TABLE IF NOT EXISTS participants (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id      UUID NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
    broker_id           UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    role                TEXT NOT NULL
                        CHECK (role IN ('primary', 'co_applicant', 'aval')),
    employment_type     TEXT NOT NULL
                        CHECK (employment_type IN ('dependent', 'independent', 'mixed')),
    full_name           TEXT NOT NULL,
    rut                 TEXT,
    email               TEXT,
    whatsapp_phone      TEXT,
    declared_income_clp BIGINT CHECK (declared_income_clp IS NULL OR declared_income_clp >= 0),
    delegate_token      TEXT UNIQUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_participants_application_id ON participants (application_id);
CREATE INDEX IF NOT EXISTS idx_participants_broker_id ON participants (broker_id);
CREATE INDEX IF NOT EXISTS idx_participants_delegate_token ON participants (delegate_token)
    WHERE delegate_token IS NOT NULL;

-- 5. Documents (Archivos subidos a bucket privado con retención de 30 días)
CREATE TABLE IF NOT EXISTS documents (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id   UUID NOT NULL REFERENCES participants (id) ON DELETE CASCADE,
    broker_id        UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    doc_type         TEXT NOT NULL
                     CHECK (doc_type IN (
                         'cedula',
                         'liquidacion',
                         'afp_12m',
                         'contrato',
                         'carpeta_sii',
                         'f22',
                         'boletas',
                         'f29',
                         'dicom_cmf'
                     )),
    storage_path     TEXT NOT NULL,
    mime_type        TEXT NOT NULL,
    upload_status    TEXT NOT NULL DEFAULT 'uploaded'
                     CHECK (upload_status IN (
                         'uploaded',
                         'processing',
                         'valid',
                         'rejected_unreadable',
                         'wrong_type'
                     )),
    rejection_reason TEXT,
    uploaded_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at       TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days')
);

CREATE INDEX IF NOT EXISTS idx_documents_participant_id ON documents (participant_id);
CREATE INDEX IF NOT EXISTS idx_documents_broker_id ON documents (broker_id);
CREATE INDEX IF NOT EXISTS idx_documents_expires_at ON documents (expires_at);

-- 6. Extractions (Resultados estructurados de extracción LLM sobre documentos)
CREATE TABLE IF NOT EXISTS extractions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id    UUID NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    broker_id      UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    schema_version TEXT NOT NULL,
    raw_json       JSONB NOT NULL,
    confidence     REAL NOT NULL CHECK (confidence >= 0.0 AND confidence <= 1.0),
    extracted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_extractions_document_id ON extractions (document_id);
CREATE INDEX IF NOT EXISTS idx_extractions_broker_id ON extractions (broker_id);

-- 7. Verification Checks (Señales deterministas de verificación y antifraude)
CREATE TABLE IF NOT EXISTS verification_checks (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id       UUID NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
    broker_id            UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    check_code           TEXT NOT NULL,
    severity             TEXT NOT NULL CHECK (severity IN ('pass', 'amber', 'red')),
    title                TEXT NOT NULL,
    detail               TEXT NOT NULL,
    broker_override_note TEXT,
    broker_dismissed     BOOLEAN NOT NULL DEFAULT FALSE,
    computed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_checks_application_id ON verification_checks (application_id);
CREATE INDEX IF NOT EXISTS idx_verification_checks_broker_id ON verification_checks (broker_id);

-- 8. Landlord Shares (Enlaces compartibles de Ficha del Postulante para propietarios)
CREATE TABLE IF NOT EXISTS landlord_shares (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id    UUID NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
    broker_id         UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    share_token       TEXT NOT NULL UNIQUE,
    pin_hash          TEXT,
    include_raw_docs  BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at        TIMESTAMPTZ NOT NULL,
    landlord_decision TEXT NOT NULL DEFAULT 'pending'
                      CHECK (landlord_decision IN ('pending', 'approved', 'more_info', 'rejected')),
    landlord_comment  TEXT,
    decided_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_landlord_shares_application_id ON landlord_shares (application_id);
CREATE INDEX IF NOT EXISTS idx_landlord_shares_broker_id ON landlord_shares (broker_id);
CREATE INDEX IF NOT EXISTS idx_landlord_shares_share_token ON landlord_shares (share_token);
