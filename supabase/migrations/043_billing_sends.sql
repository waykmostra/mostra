-- 043 : envoi des devis et factures.
--   - access_token : lien client propre à chaque document (/d/<jeton>), sans
--     compte ni projet ; seuls les documents émis s'ouvrent par ce lien.
--   - billing_sends : historique des envois et relances (mail automatique,
--     messagerie de Kylian ou lien copié).

ALTER TABLE billing_documents
  ADD COLUMN IF NOT EXISTS access_token TEXT;

UPDATE billing_documents
   SET access_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 WHERE access_token IS NULL;

ALTER TABLE billing_documents
  ALTER COLUMN access_token SET DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  ALTER COLUMN access_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS billing_documents_access_token_key
  ON billing_documents (access_token);

CREATE TABLE IF NOT EXISTS billing_sends (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id  UUID NOT NULL REFERENCES billing_documents(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('send', 'reminder')),
  channel      TEXT NOT NULL CHECK (channel IN ('email', 'mail_app', 'link')),
  to_email     TEXT,
  subject      TEXT,
  message      TEXT,
  provider_id  TEXT,
  sent_by      UUID REFERENCES profiles(id) ON DELETE SET NULL,
  sent_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS billing_sends_document_idx ON billing_sends (document_id, sent_at DESC);

ALTER TABLE billing_sends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "billing_sends_admin_all" ON billing_sends;
CREATE POLICY "billing_sends_admin_all"
  ON billing_sends FOR ALL USING (is_admin()) WITH CHECK (is_admin());
