-- Arrendatario Express — Wave 3: Team Seats & Workspace Invitations (Plan Pro / Corredora)

CREATE TABLE IF NOT EXISTS workspace_invites (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    broker_id   UUID NOT NULL REFERENCES brokers (id) ON DELETE CASCADE,
    email       TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'agent'
                CHECK (role IN ('admin', 'agent')),
    token       TEXT NOT NULL UNIQUE,
    invited_by  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at  TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspace_invites_broker_id ON workspace_invites (broker_id);
CREATE INDEX IF NOT EXISTS idx_workspace_invites_token ON workspace_invites (token);
