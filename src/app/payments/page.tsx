import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Plus } from 'lucide-react'
import { getCurrentProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { loadAttachOptions } from './options'
import PaymentRow, { type PaymentRowData } from './PaymentRow'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Paiements — MOSTRA' }

/**
 * Tous les paiements Stripe : ceux des projets et les paiements libres.
 * Un paiement réglé sans projet ni client remonte en tête, à rattacher.
 */
export default async function PaymentsPage() {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.is_admin) redirect('/client/dashboard')

  const supabase = createClient()
  const [{ data: rawRequests }, options] = await Promise.all([
    supabase
      .from('payment_requests')
      .select(
        'id, label, amount_cents, status, pay_token, paid_at, created_at, payer_name, payer_email, project_id, client_id, project:projects(id, name), client:clients(id, contact_name, company_name)',
      )
      .order('created_at', { ascending: false }),
    loadAttachOptions(supabase),
  ])
  const requests = (rawRequests as unknown as PaymentRowData[] | null) ?? []

  // À rattacher : réglés (ou en attente) sans projet ni client.
  const toAttach = requests.filter((r) => r.status !== 'canceled' && !r.project_id && !r.client_id)
  const others = requests.filter((r) => !toAttach.includes(r))

  const eur = (c: number) => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
  const received = requests.filter((r) => r.status === 'paid').reduce((s, r) => s + r.amount_cents, 0)
  const waiting = requests.filter((r) => r.status === 'open').reduce((s, r) => s + r.amount_cents, 0)

  return (
    <div className="max-w-[1000px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.75rem] leading-tight text-ink">Paiements</h1>
          <p className="mt-1.5 text-[14px] text-dim">
            Encaissé {eur(received)}
            {waiting > 0 && ` · en attente ${eur(waiting)}`}
          </p>
        </div>
        <Link href="/payments/new" className="btn-brand">
          <Plus className="h-4 w-4" /> Nouveau paiement
        </Link>
      </div>

      {toAttach.length > 0 && (
        <section>
          <h2 className="mono-label mb-3 text-soon">À rattacher · {toAttach.length}</h2>
          <div className="surface divide-y divide-line ring-1 ring-soon/30">
            {toAttach.map((r) => (
              <PaymentRow key={r.id} payment={r} projects={options.projects} clients={options.clients} />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mono-label mb-3 text-faint">Tous les paiements</h2>
        {others.length === 0 ? (
          <div className="surface px-5 py-10 text-center text-[13.5px] text-faint">
            Aucun paiement pour l’instant.
          </div>
        ) : (
          <div className="surface divide-y divide-line">
            {others.map((r) => (
              <PaymentRow key={r.id} payment={r} projects={options.projects} clients={options.clients} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
