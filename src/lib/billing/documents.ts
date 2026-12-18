import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { db } from '@/lib/supabase/helpers'
import { randomBytes } from 'crypto'
import { addDays, computeTotals, todayParis } from './compute'
import type {
  BillingDocument,
  BillingIssuer,
  BillingLine,
  BillingRecipient,
  BillingSettings,
  Company,
} from '@/lib/types'

type Admin = ReturnType<typeof createAdminClient>

/** Réglages de l'émetteur (une seule ligne). */
export async function getBillingSettings(admin: Admin): Promise<BillingSettings | null> {
  const { data } = await admin.from('billing_settings').select('*').eq('id', true).maybeSingle()
  return (data as BillingSettings | null) ?? null
}

export function issuerFrom(settings: BillingSettings): BillingIssuer {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { last_quote_number, last_invoice_number, updated_at, ...issuer } = settings
  return issuer
}

/** Ce qui manque à l'émetteur pour émettre un document conforme. */
export function missingIssuerFields(s: BillingSettings | null): string[] {
  if (!s) return ['réglages de facturation']
  const missing: string[] = []
  if (!s.trade_name.trim()) missing.push('nom commercial')
  if (!s.owner_name.trim()) missing.push('nom de l’entrepreneur (EI)')
  if (!s.siret?.trim()) missing.push('SIRET')
  if (!s.address?.trim() || !s.postal_code?.trim() || !s.city?.trim()) missing.push('adresse')
  return missing
}

/** Destinataire pré-rempli depuis la société et/ou le contact. */
export async function recipientFrom(
  admin: Admin,
  ids: { companyId: string | null; clientId: string | null },
): Promise<BillingRecipient> {
  const [{ data: rawCompany }, { data: rawClient }] = await Promise.all([
    ids.companyId
      ? admin.from('companies').select('*').eq('id', ids.companyId).maybeSingle()
      : Promise.resolve({ data: null }),
    ids.clientId
      ? admin.from('clients').select('contact_name, email').eq('id', ids.clientId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const company = rawCompany as Company | null
  const client = rawClient as { contact_name: string; email: string | null } | null

  if (company) {
    return {
      name: company.legal_name || company.name,
      contact_name: client?.contact_name ?? null,
      address: company.address,
      postal_code: company.postal_code,
      city: company.city,
      country: company.country,
      siret: company.siret,
      vat_number: company.vat_number,
      email: client?.email ?? null,
    }
  }
  return {
    name: client?.contact_name ?? '',
    contact_name: null,
    email: client?.email ?? null,
    country: 'France',
  }
}

/** Nettoie les lignes saisies (le navigateur n'est jamais cru sur parole). */
export function sanitizeLines(raw: unknown): BillingLine[] | { error: string } {
  if (!Array.isArray(raw)) return { error: 'Lignes invalides' }
  const lines: BillingLine[] = []
  for (const r of raw.slice(0, 100)) {
    const l = r as Partial<BillingLine>
    const label = String(l.label ?? '').trim().slice(0, 300)
    const quantity = Number(l.quantity)
    const unit = Math.round(Number(l.unit_price_cents))
    const vat = Number(l.vat_rate ?? 0)
    if (!label && !unit) continue // ligne vide
    if (!label) return { error: 'Chaque ligne doit avoir un libellé.' }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) return { error: `Quantité invalide : « ${label} »` }
    if (!Number.isFinite(unit) || Math.abs(unit) > 100_000_000) return { error: `Prix invalide : « ${label} »` }
    if (![0, 2.1, 5.5, 10, 20].includes(vat)) return { error: `Taux de TVA invalide : « ${label} »` }
    lines.push({ label, quantity, unit_price_cents: unit, vat_rate: vat })
  }
  return lines
}

/**
 * Émet un brouillon : numéro continu, date du jour, émetteur et destinataire
 * figés, totaux recalculés. Une facture reçoit en plus son lien de paiement
 * Stripe (demande de paiement rattachée au même projet / client).
 */
export async function issueDocument(
  admin: Admin,
  id: string,
  userId: string,
): Promise<{ success: true; number: string } | { success: false; error: string }> {
  const { data } = await admin.from('billing_documents').select('*').eq('id', id).maybeSingle()
  const doc = data as BillingDocument | null
  if (!doc) return { success: false, error: 'Document introuvable' }
  if (doc.number) return { success: false, error: 'Ce document est déjà émis.' }
  if (!doc.recipient?.name?.trim()) return { success: false, error: 'Le destinataire est requis.' }
  if (!doc.lines.length) return { success: false, error: 'Ajoutez au moins une ligne.' }

  const settings = await getBillingSettings(admin)
  const missing = missingIssuerFields(settings)
  if (missing.length) return { success: false, error: `Complétez les réglages de facturation : ${missing.join(', ')}.` }

  const totals = computeTotals(doc.lines)
  if (doc.kind === 'invoice' && totals.ttc <= 0) return { success: false, error: 'Le total de la facture doit être positif.' }

  const issueDate = todayParis()
  const { data: number, error: numErr } = await db(admin).rpc('next_billing_number', { p_kind: doc.kind, p_date: issueDate })
  if (numErr || !number) return { success: false, error: numErr?.message ?? 'Numérotation impossible' }

  const update: Partial<BillingDocument> = {
    number: number as string,
    status: doc.kind === 'quote' ? 'sent' : 'issued',
    issue_date: issueDate,
    valid_until: doc.kind === 'quote' ? addDays(issueDate, settings!.quote_validity_days) : null,
    issuer: issuerFrom(settings!),
    total_ht_cents: totals.ht,
    total_vat_cents: totals.vat,
    total_ttc_cents: totals.ttc,
    issued_at: new Date().toISOString(),
  }

  // Facture : lien de paiement Stripe automatique (≥ 0,50 €, minimum Stripe).
  if (doc.kind === 'invoice' && totals.ttc >= 50) {
    const { data: pr } = await db(admin)
      .from('payment_requests')
      .insert({
        label: `Facture ${number}${doc.title ? ` — ${doc.title}` : ''}`.slice(0, 120),
        amount_cents: totals.ttc,
        pay_token: randomBytes(24).toString('base64url'), // même format que newPayToken()
        project_id: doc.project_id,
        client_id: doc.client_id,
        created_by: userId,
      })
      .select('id')
      .single()
    if (pr) update.payment_request_id = (pr as { id: string }).id
  }

  const { error } = await db(admin).from('billing_documents').update(update).eq('id', id).is('number', null)
  if (error) return { success: false, error: error.message }
  return { success: true, number: number as string }
}

/** Facture payée via son lien Stripe : appelée à l'encaissement de la demande. */
export async function markInvoicePaidByPayment(admin: Admin, paymentRequestId: string, paidAt: string): Promise<void> {
  await db(admin)
    .from('billing_documents')
    .update({ status: 'paid', paid_at: paidAt })
    .eq('payment_request_id', paymentRequestId)
    .eq('kind', 'invoice')
    .eq('status', 'issued')
}
