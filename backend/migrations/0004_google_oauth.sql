-- Arrendatario Express — Google OAuth / OpenID Connect Subject Persistence
-- Stores Google's immutable `sub` identifier separately from `user_id` (email)
-- per Google OpenID Connect identity linking best practices.

ALTER TABLE brokers
    ADD COLUMN IF NOT EXISTS google_sub TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_brokers_google_sub
    ON brokers (google_sub)
    WHERE google_sub IS NOT NULL;
