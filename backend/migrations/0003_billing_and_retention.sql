-- Arrendatario Express — Phase 6: Billing Events & Ley 21.719 Retention Reconciliation

CREATE TABLE IF NOT EXISTS billing_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider        TEXT NOT NULL CHECK (provider IN ('mercadopago', 'flow')),
    event_id        TEXT NOT NULL UNIQUE,
    broker_id       UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    plan_tier       TEXT NOT NULL CHECK (plan_tier IN ('free', 'independiente', 'pro', 'prepago')),
    amount_clp      BIGINT NOT NULL CHECK (amount_clp >= 0),
    credits_granted INTEGER NOT NULL CHECK (credits_granted >= 0),
    processed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_events_broker_id ON billing_events (broker_id);

ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_documents_unpurged_expires_at
    ON documents (expires_at)
    WHERE purged_at IS NULL;
