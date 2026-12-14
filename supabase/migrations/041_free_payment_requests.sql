-- ============================================================================
-- MOSTRA — Migration 041 : Paiements libres (sans projet ni compte)
-- ============================================================================
-- Une demande de paiement peut désormais être créée seule (action rapide
-- « Nouveau paiement ») : un lien /pay/<jeton> que la personne règle sans
-- compte. On la rattache ensuite à un client et/ou un projet ; le revenu,
-- le statut de paiement du projet et Finance suivent.
--
--   - payment_requests.project_id devient facultatif.
--   - payment_requests.client_id : client CRM rattaché (facultatif).
--   - payer_name / payer_email : ce que la personne a saisi sur Stripe,
--     pour savoir à qui rattacher un paiement libre.
--
-- IMPORTANT : à exécuter dans le SQL Editor Supabase (une fois). Idempotent.
-- ============================================================================

ALTER TABLE payment_requests ALTER COLUMN project_id DROP NOT NULL;

ALTER TABLE payment_requests
  ADD COLUMN IF NOT EXISTS client_id   UUID REFERENCES clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payer_name  TEXT,
  ADD COLUMN IF NOT EXISTS payer_email TEXT;

CREATE INDEX IF NOT EXISTS idx_payment_requests_client ON payment_requests(client_id) WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_requests_unattached ON payment_requests(created_at)
  WHERE project_id IS NULL;

-- Policy client : une demande sans projet n'est visible d'aucun client
-- (is_project_client(NULL) = false). Rien à changer.
