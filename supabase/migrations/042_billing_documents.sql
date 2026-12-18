-- ============================================================================
-- MOSTRA — Migration 042 : Devis et factures (micro-entreprise)
-- ============================================================================
--   - companies : identité légale (SIRET, SIREN, adresse, TVA intra, forme
--     juridique, activité), remplie automatiquement depuis l'annuaire officiel.
--   - billing_settings : une seule ligne, l'émetteur (Mostra Agency / EI) et
--     ses mentions. Données saisies dans l'app, JAMAIS dans le code (dépôt public).
--   - billing_documents : devis et factures. Le numéro (D-AAAAMM-N,
--     F-AAAAMM-N, compteur continu) est attribué à l'émission par
--     next_billing_number(), jamais au brouillon : pas de trou dans la
--     numérotation des factures. Une facture émise est figée (trigger).
--
-- IMPORTANT : à exécuter dans le SQL Editor Supabase (une fois). Idempotent.
-- ============================================================================


-- ── 1. Identité légale des sociétés ──────────────────────────────────────────

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS siret       TEXT CHECK (siret IS NULL OR siret ~ '^[0-9]{14}$'),
  ADD COLUMN IF NOT EXISTS siren       TEXT CHECK (siren IS NULL OR siren ~ '^[0-9]{9}$'),
  ADD COLUMN IF NOT EXISTS legal_name  TEXT,
  ADD COLUMN IF NOT EXISTS legal_form  TEXT,
  ADD COLUMN IF NOT EXISTS naf_code    TEXT,
  ADD COLUMN IF NOT EXISTS vat_number  TEXT,
  ADD COLUMN IF NOT EXISTS address     TEXT,
  ADD COLUMN IF NOT EXISTS postal_code TEXT,
  ADD COLUMN IF NOT EXISTS city        TEXT,
  ADD COLUMN IF NOT EXISTS country     TEXT NOT NULL DEFAULT 'France';

CREATE INDEX IF NOT EXISTS idx_companies_siren ON companies(siren) WHERE siren IS NOT NULL;


-- ── 2. Réglages de facturation (une seule ligne) ─────────────────────────────

CREATE TABLE IF NOT EXISTS billing_settings (
  id                   BOOLEAN     PRIMARY KEY DEFAULT TRUE CHECK (id),
  trade_name           TEXT        NOT NULL DEFAULT '',   -- « Mostra Agency »
  owner_name           TEXT        NOT NULL DEFAULT '',   -- « Kylian Mansa Barré EI »
  tagline              TEXT,
  address              TEXT,
  postal_code          TEXT,
  city                 TEXT,
  country              TEXT        NOT NULL DEFAULT 'France',
  email                TEXT,
  phone                TEXT,
  siret                TEXT,
  vat_number           TEXT,
  iban                 TEXT,
  bic                  TEXT,
  -- Mentions
  vat_exemption_note   TEXT        NOT NULL DEFAULT 'TVA non applicable, art. 293 B du CGI.',
  payment_terms        TEXT        NOT NULL DEFAULT '30 jours à compter de la réalisation de la prestation.',
  late_penalty_note    TEXT        NOT NULL DEFAULT 'En cas de retard de paiement : pénalités au taux de 3 fois le taux d''intérêt légal, et indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 du Code de commerce). Pas d''escompte pour paiement anticipé.',
  quote_terms          TEXT        NOT NULL DEFAULT 'Ce devis concerne uniquement de la prestation de service.',
  invoice_terms        TEXT        NOT NULL DEFAULT 'Cette facture concerne uniquement de la prestation de service.',
  deposit_note         TEXT        DEFAULT 'Acompte de 50 % exigible avant le démarrage de la prestation.',
  quote_validity_days  INT         NOT NULL DEFAULT 31 CHECK (quote_validity_days BETWEEN 1 AND 365),
  -- Derniers numéros attribués (compteurs continus)
  last_quote_number    INT         NOT NULL DEFAULT 0 CHECK (last_quote_number >= 0),
  last_invoice_number  INT         NOT NULL DEFAULT 0 CHECK (last_invoice_number >= 0),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO billing_settings (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS set_updated_at ON billing_settings;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON billing_settings
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

ALTER TABLE billing_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "billing_settings_admin_all" ON billing_settings;
CREATE POLICY "billing_settings_admin_all"
  ON billing_settings FOR ALL USING (is_admin()) WITH CHECK (is_admin());


-- ── 3. Devis et factures ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS billing_documents (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind                TEXT        NOT NULL CHECK (kind IN ('quote', 'invoice')),
  -- NULL tant que brouillon ; attribué à l'émission.
  number              TEXT        UNIQUE,
  status              TEXT        NOT NULL DEFAULT 'draft'
                                  CHECK (status IN ('draft', 'sent', 'accepted', 'refused', 'issued', 'paid', 'canceled')),
  title               TEXT        NOT NULL DEFAULT '',
  issue_date          DATE,
  valid_until         DATE,          -- devis
  service_date        TEXT,          -- facture : date / période de la prestation
  -- Destinataire
  company_id          UUID        REFERENCES companies(id) ON DELETE SET NULL,
  client_id           UUID        REFERENCES clients(id)   ON DELETE SET NULL,
  project_id          UUID        REFERENCES projects(id)  ON DELETE SET NULL,
  -- Copie figée à l'émission : le document reste juste si la fiche change.
  recipient           JSONB       NOT NULL DEFAULT '{}'::jsonb,
  issuer              JSONB,
  -- Lignes : [{ label, quantity, unit_price_cents, vat_rate }]
  lines               JSONB       NOT NULL DEFAULT '[]'::jsonb,
  total_ht_cents      INT         NOT NULL DEFAULT 0,
  total_vat_cents     INT         NOT NULL DEFAULT 0,
  total_ttc_cents     INT         NOT NULL DEFAULT 0,
  payment_terms       TEXT,
  terms               TEXT,
  notes               TEXT,
  -- Liens
  quote_id            UUID        REFERENCES billing_documents(id) ON DELETE SET NULL,
  payment_request_id  UUID        REFERENCES payment_requests(id)  ON DELETE SET NULL,
  issued_at           TIMESTAMPTZ,
  paid_at             TIMESTAMPTZ,
  created_by          UUID        REFERENCES profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_billing_documents_project ON billing_documents(project_id);
CREATE INDEX IF NOT EXISTS idx_billing_documents_company ON billing_documents(company_id);
CREATE INDEX IF NOT EXISTS idx_billing_documents_payment ON billing_documents(payment_request_id);

DROP TRIGGER IF EXISTS set_updated_at ON billing_documents;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON billing_documents
  FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- Une facture émise ne se modifie plus (obligation légale) : seuls son statut,
-- son paiement et le lien de paiement peuvent encore changer. Une erreur se
-- corrige par un avoir, jamais en réécrivant la facture.
CREATE OR REPLACE FUNCTION billing_documents_freeze()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.kind = 'invoice' AND OLD.number IS NOT NULL THEN
    IF NEW.number IS DISTINCT FROM OLD.number
       OR NEW.lines IS DISTINCT FROM OLD.lines
       OR NEW.total_ht_cents IS DISTINCT FROM OLD.total_ht_cents
       OR NEW.total_vat_cents IS DISTINCT FROM OLD.total_vat_cents
       OR NEW.total_ttc_cents IS DISTINCT FROM OLD.total_ttc_cents
       OR NEW.recipient IS DISTINCT FROM OLD.recipient
       OR NEW.issuer IS DISTINCT FROM OLD.issuer
       OR NEW.issue_date IS DISTINCT FROM OLD.issue_date
       OR NEW.title IS DISTINCT FROM OLD.title
    THEN
      RAISE EXCEPTION 'Facture % émise : elle ne peut plus être modifiée (faire un avoir).', OLD.number;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS billing_documents_freeze ON billing_documents;
CREATE TRIGGER billing_documents_freeze BEFORE UPDATE ON billing_documents
  FOR EACH ROW EXECUTE FUNCTION billing_documents_freeze();

-- Une facture émise ne se supprime pas.
CREATE OR REPLACE FUNCTION billing_documents_no_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.kind = 'invoice' AND OLD.number IS NOT NULL THEN
    RAISE EXCEPTION 'Facture % émise : elle ne peut pas être supprimée.', OLD.number;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS billing_documents_no_delete ON billing_documents;
CREATE TRIGGER billing_documents_no_delete BEFORE DELETE ON billing_documents
  FOR EACH ROW EXECUTE FUNCTION billing_documents_no_delete();

ALTER TABLE billing_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "billing_documents_admin_all"     ON billing_documents;
DROP POLICY IF EXISTS "billing_documents_select_client" ON billing_documents;
CREATE POLICY "billing_documents_admin_all"
  ON billing_documents FOR ALL USING (is_admin()) WITH CHECK (is_admin());
-- Le client voit les documents émis de ses projets (jamais les brouillons).
CREATE POLICY "billing_documents_select_client"
  ON billing_documents FOR SELECT
  USING (number IS NOT NULL AND project_id IS NOT NULL AND is_project_client(project_id));


-- ── 4. Numérotation continue, atomique ───────────────────────────────────────
-- Incrémente le compteur du type et renvoie « D-AAAAMM-N » / « F-AAAAMM-N »
-- pour la date d'émission. Le verrou de ligne évite deux numéros identiques.

CREATE OR REPLACE FUNCTION next_billing_number(p_kind TEXT, p_date DATE)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE n INT;
BEGIN
  IF NOT is_admin() AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'Réservé à l''admin';
  END IF;
  IF p_kind = 'quote' THEN
    UPDATE billing_settings SET last_quote_number = last_quote_number + 1
      WHERE id RETURNING last_quote_number INTO n;
    RETURN 'D-' || to_char(p_date, 'YYYYMM') || '-' || n;
  ELSIF p_kind = 'invoice' THEN
    UPDATE billing_settings SET last_invoice_number = last_invoice_number + 1
      WHERE id RETURNING last_invoice_number INTO n;
    RETURN 'F-' || to_char(p_date, 'YYYYMM') || '-' || n;
  END IF;
  RAISE EXCEPTION 'Type de document inconnu : %', p_kind;
END;
$$;

REVOKE ALL ON FUNCTION next_billing_number(TEXT, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION next_billing_number(TEXT, DATE) TO service_role;
