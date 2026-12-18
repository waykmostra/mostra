'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { db } from '@/lib/supabase/helpers'
import { computeTotals } from '@/lib/billing/compute'
import { issueDocument, recipientFrom, sanitizeLines } from '@/lib/billing/documents'
import { billingEmailEnabled, sendBillingEmail } from '@/lib/billing/send'
import { appUrl } from '@/lib/stripe'
import type { BillingDocument, BillingKind, BillingRecipient, BillingSendChannel, BillingSendKind, BillingSettings } from '@/lib/types'

/**
 * Devis et factures (migration 042) — admin uniquement.
 * Un brouillon se modifie librement ; l'émission lui donne son numéro et le
 * fige (une facture émise est verrouillée en base).
 */

type Result<T = object> = ({ success: true } & T) | { success: false; error: string }

function revalidate(id?: string) {
  revalidatePath('/billing')
  if (id) revalidatePath(`/billing/${id}`)
}

function cleanRecipient(r: BillingRecipient): BillingRecipient {
  const t = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null)
  return {
    name: t(r.name) ?? '',
    contact_name: t(r.contact_name),
    address: t(r.address, 300),
    postal_code: t(r.postal_code, 20),
    city: t(r.city, 100),
    country: t(r.country, 60) ?? 'France',
    siret: t(r.siret, 20)?.replace(/\s/g, '') ?? null,
    vat_number: t(r.vat_number, 20)?.replace(/\s/g, '') ?? null,
    email: t(r.email, 200),
  }
}

export interface SaveDocumentInput {
  id?: string
  kind: BillingKind
  title: string
  company_id: string | null
  client_id: string | null
  project_id: string | null
  recipient: BillingRecipient
  lines: unknown
  service_date: string | null
  payment_terms: string | null
  terms: string | null
  notes: string | null
}

/** Crée ou met à jour un brouillon. */
export async function saveBillingDocument(input: SaveDocumentInput): Promise<Result<{ id: string }>> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { admin, user } = auth

  if (input.kind !== 'quote' && input.kind !== 'invoice') return { success: false, error: 'Type invalide' }
  const lines = sanitizeLines(input.lines)
  if ('error' in lines) return { success: false, error: lines.error }
  const totals = computeTotals(lines)

  const row = {
    kind: input.kind,
    title: (input.title ?? '').trim().slice(0, 200),
    company_id: input.company_id || null,
    client_id: input.client_id || null,
    project_id: input.project_id || null,
    recipient: cleanRecipient(input.recipient ?? { name: '' }),
    lines,
    total_ht_cents: totals.ht,
    total_vat_cents: totals.vat,
    total_ttc_cents: totals.ttc,
    service_date: input.service_date?.trim().slice(0, 100) || null,
    payment_terms: input.payment_terms?.trim().slice(0, 500) || null,
    terms: input.terms?.trim().slice(0, 2000) || null,
    notes: input.notes?.trim().slice(0, 2000) || null,
  }

  if (input.id) {
    const { data: existing } = await admin.from('billing_documents').select('number').eq('id', input.id).maybeSingle()
    if (!existing) return { success: false, error: 'Document introuvable' }
    if ((existing as { number: string | null }).number) return { success: false, error: 'Document émis : il ne se modifie plus.' }
    const { error } = await db(admin).from('billing_documents').update(row).eq('id', input.id).is('number', null)
    if (error) return { success: false, error: error.message }
    revalidate(input.id)
    return { success: true, id: input.id }
  }

  const { data, error } = await db(admin)
    .from('billing_documents')
    .insert({ ...row, status: 'draft', created_by: user.id })
    .select('id')
    .single()
  if (error || !data) return { success: false, error: error?.message ?? 'Brouillon non créé' }
  revalidate()
  return { success: true, id: (data as { id: string }).id }
}

/** Destinataire pré-rempli depuis la société / le contact choisis. */
export async function prefillRecipient(companyId: string | null, clientId: string | null): Promise<Result<{ recipient: BillingRecipient }>> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  return { success: true, recipient: await recipientFrom(auth.admin, { companyId, clientId }) }
}

/** Émet un brouillon : numéro, date, figeage ; une facture reçoit son lien de paiement. */
export async function issueBillingDocument(id: string): Promise<Result<{ number: string }>> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const res = await issueDocument(auth.admin, id, auth.user.id)
  if (!res.success) return res
  revalidate(id)
  revalidatePath('/payments')
  return { success: true, number: res.number }
}

/** Crée la facture (brouillon) d'un devis : mêmes lignes, même destinataire. */
export async function convertQuoteToInvoice(quoteId: string): Promise<Result<{ id: string }>> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { admin, user } = auth

  const { data } = await admin.from('billing_documents').select('*').eq('id', quoteId).maybeSingle()
  const quote = data as BillingDocument | null
  if (!quote || quote.kind !== 'quote') return { success: false, error: 'Devis introuvable' }
  if (!quote.number) return { success: false, error: 'Émettez le devis avant de le facturer.' }

  const { data: created, error } = await db(admin)
    .from('billing_documents')
    .insert({
      kind: 'invoice',
      status: 'draft',
      title: quote.title,
      company_id: quote.company_id,
      client_id: quote.client_id,
      project_id: quote.project_id,
      recipient: quote.recipient,
      lines: quote.lines,
      total_ht_cents: quote.total_ht_cents,
      total_vat_cents: quote.total_vat_cents,
      total_ttc_cents: quote.total_ttc_cents,
      notes: `Selon devis ${quote.number}.`,
      quote_id: quote.id,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error || !created) return { success: false, error: error?.message ?? 'Facture non créée' }

  if (quote.status === 'sent') await db(admin).from('billing_documents').update({ status: 'accepted' }).eq('id', quote.id)
  revalidate(quote.id)
  return { success: true, id: (created as { id: string }).id }
}

/** Devis accepté / refusé, à la main (la signature en ligne viendra en phase 2). */
export async function setQuoteStatus(id: string, status: 'sent' | 'accepted' | 'refused'): Promise<Result> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { error } = await db(auth.admin)
    .from('billing_documents')
    .update({ status })
    .eq('id', id)
    .eq('kind', 'quote')
    .not('number', 'is', null)
  if (error) return { success: false, error: error.message }
  revalidate(id)
  return { success: true }
}

/** Ferme le lien de paiement ouvert d'une facture (virement reçu, ou annulation). */
async function closePaymentLink(admin: unknown, doc: BillingDocument) {
  if (!doc.payment_request_id) return
  await db(admin).from('payment_requests').update({ status: 'canceled' }).eq('id', doc.payment_request_id).eq('status', 'open')
}

/**
 * Envoi ou relance d'un document émis.
 *   - email : mail automatique (Resend), PDF joint ; adresse obligatoire ;
 *   - mail_app / link : Kylian envoie lui-même (sa messagerie, WhatsApp…) ;
 *     on garde seulement la trace, l'adresse peut manquer.
 */
export async function sendBillingDocument(input: {
  id: string
  kind: BillingSendKind
  channel: BillingSendChannel
  to: string
  subject: string
  message: string
}): Promise<Result> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { admin, user } = auth
  if (input.kind !== 'send' && input.kind !== 'reminder') return { success: false, error: 'Type d’envoi invalide' }
  if (!['email', 'mail_app', 'link'].includes(input.channel)) return { success: false, error: 'Canal invalide' }

  const { data } = await admin
    .from('billing_documents')
    .select('*, payment:payment_requests(pay_token, status)')
    .eq('id', input.id)
    .maybeSingle()
  const doc = data as (BillingDocument & { payment: { pay_token: string; status: string } | null }) | null
  if (!doc || !doc.number) return { success: false, error: 'Seul un document émis peut être envoyé.' }
  if (doc.status === 'canceled') return { success: false, error: 'Ce document est annulé.' }

  const to = (input.to ?? '').trim().slice(0, 200)
  const subject = (input.subject ?? '').trim().slice(0, 300)
  const message = (input.message ?? '').trim().slice(0, 5000)
  if (to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { success: false, error: 'Adresse mail invalide' }

  let providerId: string | null = null
  if (input.channel === 'email') {
    if (!billingEmailEnabled()) return { success: false, error: 'Envoi automatique non configuré : utilise « Ouvrir dans ma messagerie ».' }
    if (!to) return { success: false, error: 'Indique l’adresse mail du client.' }
    if (!subject || !message) return { success: false, error: 'Objet et message requis.' }
    const base = appUrl()
    const payUrl =
      doc.kind === 'invoice' && doc.status === 'issued' && doc.payment?.status === 'open' ? `${base}/pay/${doc.payment.pay_token}` : null
    const sent = await sendBillingEmail({ doc, to, subject, message, link: `${base}/d/${doc.access_token}`, payUrl })
    if (!sent.ok) return { success: false, error: sent.error }
    providerId = sent.id
  }

  const { error } = await db(admin).from('billing_sends').insert({
    document_id: doc.id,
    kind: input.kind,
    channel: input.channel,
    to_email: to || null,
    subject: subject || null,
    message: message || null,
    provider_id: providerId,
    sent_by: user.id,
  })
  if (error) return { success: false, error: input.channel === 'email' ? `Mail envoyé, mais non enregistré : ${error.message}` : error.message }
  revalidate(doc.id)
  return { success: true }
}

/** Facture réglée hors Stripe (virement) : payée, et son lien de paiement est fermé. */
export async function markInvoicePaid(id: string): Promise<Result> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { admin } = auth
  const { data } = await admin.from('billing_documents').select('*').eq('id', id).maybeSingle()
  const doc = data as BillingDocument | null
  if (!doc || doc.kind !== 'invoice' || doc.status !== 'issued') return { success: false, error: 'Seule une facture émise non payée peut être marquée payée.' }
  await closePaymentLink(admin, doc)
  const { error } = await db(admin).from('billing_documents').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', id)
  if (error) return { success: false, error: error.message }
  revalidate(id)
  return { success: true }
}

/** Annule une facture émise (le numéro reste utilisé ; son lien de paiement est fermé). */
export async function cancelInvoice(id: string): Promise<Result> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { admin } = auth
  const { data } = await admin.from('billing_documents').select('*').eq('id', id).maybeSingle()
  const doc = data as BillingDocument | null
  if (!doc || doc.kind !== 'invoice' || doc.status !== 'issued') return { success: false, error: 'Seule une facture émise non payée peut être annulée.' }
  await closePaymentLink(admin, doc)
  const { error } = await db(admin).from('billing_documents').update({ status: 'canceled' }).eq('id', id)
  if (error) return { success: false, error: error.message }
  revalidate(id)
  return { success: true }
}

/** Supprime un brouillon (un document émis ne se supprime pas). */
export async function deleteDraft(id: string): Promise<Result> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { error } = await auth.admin.from('billing_documents').delete().eq('id', id).is('number', null)
  if (error) return { success: false, error: error.message }
  revalidate()
  return { success: true }
}

const SETTINGS_TEXT = [
  'trade_name', 'owner_name', 'tagline', 'address', 'postal_code', 'city', 'country', 'email', 'phone',
  'siret', 'vat_number', 'iban', 'bic', 'vat_exemption_note', 'payment_terms', 'late_penalty_note',
  'quote_terms', 'invoice_terms', 'deposit_note',
] as const

/** Réglages de l'émetteur. Les compteurs ne peuvent qu'augmenter (pas de numéro réutilisé). */
export async function saveBillingSettings(input: Partial<BillingSettings>): Promise<Result> {
  const auth = await requireAdmin()
  if ('error' in auth) return { success: false, error: auth.error }
  const { admin } = auth

  const patch: Record<string, unknown> = {}
  for (const key of SETTINGS_TEXT) {
    if (input[key] === undefined) continue
    const v = typeof input[key] === 'string' ? (input[key] as string).trim() : ''
    patch[key] = ['trade_name', 'owner_name', 'vat_exemption_note', 'payment_terms', 'late_penalty_note', 'quote_terms', 'invoice_terms', 'country'].includes(key)
      ? v
      : v || null
  }
  if (patch.siret && !/^\d{14}$/.test(String(patch.siret).replace(/\s/g, ''))) return { success: false, error: 'Le SIRET doit faire 14 chiffres.' }
  if (patch.siret) patch.siret = String(patch.siret).replace(/\s/g, '')
  if (input.quote_validity_days !== undefined) {
    const d = Math.round(Number(input.quote_validity_days))
    if (!(d >= 1 && d <= 365)) return { success: false, error: 'Validité du devis : entre 1 et 365 jours.' }
    patch.quote_validity_days = d
  }

  const { data: current } = await admin.from('billing_settings').select('last_quote_number, last_invoice_number').eq('id', true).maybeSingle()
  const cur = current as { last_quote_number: number; last_invoice_number: number } | null
  for (const key of ['last_quote_number', 'last_invoice_number'] as const) {
    if (input[key] === undefined) continue
    const n = Math.round(Number(input[key]))
    if (!(n >= 0)) return { success: false, error: 'Compteur invalide.' }
    if (cur && n < cur[key]) return { success: false, error: 'Un compteur ne peut pas redescendre (un numéro ne se réutilise jamais).' }
    patch[key] = n
  }

  const { error } = await db(admin).from('billing_settings').update(patch).eq('id', true)
  if (error) return { success: false, error: error.message }
  revalidatePath('/billing/settings')
  return { success: true }
}
