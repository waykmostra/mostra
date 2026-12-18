import type { BillingKind, BillingLine, BillingStatus } from '@/lib/types'

/**
 * Calculs des devis et factures, partagés par l'éditeur (navigateur) et le
 * serveur (enregistrement, PDF). Tout est en centimes pour éviter les
 * arrondis flottants ; la TVA est arrondie ligne par ligne.
 */

export function lineHtCents(line: BillingLine): number {
  return Math.round((Number(line.quantity) || 0) * (Number(line.unit_price_cents) || 0))
}

export function lineVatCents(line: BillingLine): number {
  return Math.round((lineHtCents(line) * (Number(line.vat_rate) || 0)) / 100)
}

export function computeTotals(lines: BillingLine[]): { ht: number; vat: number; ttc: number } {
  const ht = lines.reduce((s, l) => s + lineHtCents(l), 0)
  const vat = lines.reduce((s, l) => s + lineVatCents(l), 0)
  return { ht, vat, ttc: ht + vat }
}

/** « 1 800,00 € » (espace fine insécable remplacée par un espace simple pour le PDF). */
export function formatCents(cents: number): string {
  return (cents / 100)
    .toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
    .replace(/[  ]/g, ' ')
}

export function formatDateFr(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/** Date du jour à Paris, au format AAAA-MM-JJ. */
export function todayParis(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const KIND_LABEL: Record<BillingKind, string> = { quote: 'Devis', invoice: 'Facture' }

export const STATUS_LABEL: Record<BillingStatus, string> = {
  draft: 'Brouillon',
  sent: 'Envoyé',
  accepted: 'Accepté',
  refused: 'Refusé',
  issued: 'Émise',
  paid: 'Payée',
  canceled: 'Annulée',
}

export const STATUS_TONE: Record<BillingStatus, string> = {
  draft: 'bg-surface-3 text-dim',
  sent: 'bg-soon/15 text-soon',
  accepted: 'bg-brand/15 text-brand-text',
  refused: 'bg-late/15 text-late',
  issued: 'bg-soon/15 text-soon',
  paid: 'bg-brand/15 text-brand-text',
  canceled: 'bg-surface-3 text-faint',
}
