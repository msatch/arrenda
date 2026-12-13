-- Arrendatario Express — Multi-Company Profiles (Users & Workspace Memberships)
-- Decouples personal identity (`users`) from commercial company/workspace (`brokers`)
-- via a many-to-many `workspace_members` table while preserving `broker_id` isolation
-- across all 8 downstream tables and S3 buckets.

-- 1. Personal User Identity (1 login -> N companies/workspaces)
CREATE TABLE IF NOT EXISTS users (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email            TEXT NOT NULL UNIQUE,
    password_hash    TEXT,
    google_sub       TEXT,
    full_name        TEXT NOT NULL,
    trial_granted_at TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_lower_email ON users (LOWER(email));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
    ON users (google_sub)
    WHERE google_sub IS NOT NULL;

-- 2. Workspace / Company Memberships (many-to-many Users <-> Brokers/Workspaces)
CREATE TABLE IF NOT EXISTS workspace_members (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    broker_id  UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    role       TEXT NOT NULL DEFAULT 'owner'
               CHECK (role IN ('owner', 'admin', 'agent')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, broker_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user_id ON workspace_members (user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_broker_id ON workspace_members (broker_id);

-- 3. Extend `brokers` (Workspaces / Companies) for multi-company & SII readiness
ALTER TABLE brokers
    ADD COLUMN IF NOT EXISTS seat_limit   INTEGER NOT NULL DEFAULT 1 CHECK (seat_limit >= 1),
    ADD COLUMN IF NOT EXISTS tax_rut      TEXT,
    ADD COLUMN IF NOT EXISTS razon_social TEXT;

-- Allow one user email to own/belong to multiple workspaces (companies)
ALTER TABLE brokers
    DROP CONSTRAINT IF EXISTS brokers_user_id_key;

DROP INDEX IF EXISTS idx_brokers_google_sub;

-- Update seat_limit for any existing Pro workspaces
UPDATE brokers
SET seat_limit = 3
WHERE plan_tier = 'pro' AND seat_limit < 3;

-- 4. Backfill existing brokers into `users` + `workspace_members` (idempotent)
INSERT INTO users (email, password_hash, google_sub, full_name, trial_granted_at, created_at)
SELECT
    LOWER(TRIM(b.user_id)),
    b.password_hash,
    b.google_sub,
    b.full_name,
    b.created_at,
    b.created_at
FROM brokers b
ON CONFLICT (email) DO NOTHING;

INSERT INTO workspace_members (user_id, broker_id, role, created_at)
SELECT
    u.id,
    b.id,
    'owner',
    b.created_at
FROM brokers b
INNER JOIN users u ON LOWER(u.email) = LOWER(TRIM(b.user_id))
ON CONFLICT (user_id, broker_id) DO NOTHING;
