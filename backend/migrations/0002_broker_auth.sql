-- Arrendatario Express — Broker Auth Extension (Wave 2)
-- Adds nullable password_hash for local/MVP HS256 auth while remaining compatible with external IdPs.

ALTER TABLE brokers
    ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_brokers_lower_user_id ON brokers (LOWER(user_id));
CREATE INDEX IF NOT EXISTS idx_applications_property_status ON applications (property_id, status);
CREATE INDEX IF NOT EXISTS idx_documents_participant_type ON documents (participant_id, doc_type);
