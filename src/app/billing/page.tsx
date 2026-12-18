import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AlertCircle, Plus, Settings } from 'lucide-react'
import { getCurrentProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBillingSettings, missingIssuerFields } from '@/lib/billing/documents'
import { formatCents, formatDateFr, STATUS_LABEL, STATUS_TONE } from '@/lib/billing/compute'
import type { BillingDocument } from '@/lib/types'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Devis & factures — MOSTRA' }

type Row = Pick<
  BillingDocument,
  'id' | 'kind' | 'number' | 'status' | 'title' | 'issue_date' | 'total_ttc_cents' | 'recipient' | 'created_at'
>

export default async function BillingPage({ searchParams }: { searchParams?: { kind?: string } }) {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.is_admin) redirect('/client/dashboard')

  const kind = searchParams?.kind === 'invoice' ? 'invoice' : 'quote'
  const [{ data }, settings] = await Promise.all([
    createClient()
      .from('billing_documents')
      .select('id, kind, number, status, title, issue_date, total_ttc_cents, recipient, created_at')
      .eq('kind', kind)
      .order('created_at', { ascending: false }),
    getBillingSettings(createAdminClient()),
  ])
  const rows = (data as Row[] | null) ?? []
  const missing = missingIssuerFields(settings)

  const due = rows.filter((r) => r.status === 'issued').reduce((s, r) => s + r.total_ttc_cents, 0)
  const tab = (k: 'quote' | 'invoice', label: string) => (
    <Link
      href={`/billing?kind=${k}`}
      className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${kind === k ? 'bg-ink text-surface' : 'text-dim hover:bg-surface-2 hover:text-ink'}`}
    >
      {label}
    </Link>
  )

  return (
    <div className="max-w-[1000px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.75rem] leading-tight text-ink">Devis & factures</h1>
          {kind === 'invoice' && due > 0 && <p className="mt-1.5 text-[14px] text-dim">À encaisser : {formatCents(due)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/billing/settings" className="btn-ghost">
            <Settings className="h-4 w-4" /> Réglages
          </Link>
          <Link href="/billing/new?kind=invoice" className="btn-secondary">
            <Plus className="h-4 w-4" /> Nouvelle facture
          </Link>
          <Link href="/billing/new?kind=quote" className="btn-brand">
            <Plus className="h-4 w-4" /> Nouveau devis
          </Link>
        </div>
      </div>

      {missing.length > 0 && (
        <Link href="/billing/settings" className="flex items-start gap-3 rounded-xl border border-soon/30 bg-soon/10 px-4 py-3 text-sm text-ink">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-soon" />
          <span>
            Avant d’émettre, complétez les réglages de facturation : {missing.join(', ')}.{' '}
            <span className="underline">Ouvrir les réglages</span>
          </span>
        </Link>
      )}

      <div className="flex gap-1">
        {tab('quote', 'Devis')}
        {tab('invoice', 'Factures')}
      </div>

      {rows.length === 0 ? (
        <div className="surface px-5 py-10 text-center text-sm text-faint">
          Aucun {kind === 'quote' ? 'devis' : 'facture'} pour l’instant.
        </div>
      ) : (
        <div className="surface divide-y divide-line">
          {rows.map((r) => (
            <Link key={r.id} href={`/billing/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors hover:bg-surface-2">
              <span className="w-32 font-mono text-[13px] text-ink">{r.number ?? 'Brouillon'}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] text-ink">{r.recipient?.name || '—'}</span>
                <span className="block truncate text-[12.5px] text-faint">{r.title || 'Sans objet'}</span>
              </span>
              <span className="text-[12.5px] text-faint">{r.issue_date ? formatDateFr(r.issue_date) : ''}</span>
              <span className="tnum w-28 text-right text-[14px] text-ink">{formatCents(r.total_ttc_cents)}</span>
              <span className={`mono-label inline-flex w-24 justify-center rounded-full px-2 py-1 ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
