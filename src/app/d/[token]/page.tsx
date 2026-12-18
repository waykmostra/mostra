import { notFound } from 'next/navigation'
import { CheckCircle2, Download, Lock, XCircle } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatCents, formatDateFr, KIND_LABEL } from '@/lib/billing/compute'
import Logo from '@/components/shared/Logo'
import PayButton from '@/components/payments/PayButton'
import type { BillingDocument } from '@/lib/types'

export const dynamic = 'force-dynamic'

/**
 * Lien client d'un devis / d'une facture (/d/<jeton>), envoyé par mail ou
 * message. Le jeton est l'accès : pas de compte requis, et la page ne montre
 * que ce document, une fois émis.
 */
export default async function DocumentLinkPage({ params }: { params: { token: string } }) {
  if (!/^[0-9a-f]{64}$/.test(params.token)) notFound()

  const { data } = await createAdminClient()
    .from('billing_documents')
    .select('*, payment:payment_requests(pay_token, status)')
    .eq('access_token', params.token)
    .maybeSingle()
  const doc = data as (BillingDocument & { payment: { pay_token: string; status: string } | null }) | null
  if (!doc || !doc.number) notFound()

  const isQuote = doc.kind === 'quote'
  const pdf = `/api/billing/${doc.id}/pdf?k=${params.token}`
  const canceled = doc.status === 'canceled'
  const paid = doc.status === 'paid'
  const payable = !isQuote && doc.status === 'issued' && doc.payment?.status === 'open'

  return (
    <main className="w-full max-w-[880px] space-y-5">
      <div className="flex justify-center">
        <Logo variant="full" color="theme" className="h-[22px]" />
      </div>

      <div className="surface overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-4 px-6 py-6">
          <div className="min-w-0">
            <p className="mono-label text-faint">
              {KIND_LABEL[doc.kind]} · {doc.issuer?.trade_name ?? 'Mostra'}
            </p>
            <h1 className="mt-2 text-[1.375rem] leading-tight text-ink">{doc.number}</h1>
            <p className="mt-1 text-sm text-dim">
              {doc.title || (isQuote ? 'Devis' : 'Facture')} · {doc.recipient?.name}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display tnum text-[2rem] leading-none text-ink">{formatCents(doc.total_ttc_cents)}</p>
            <p className="mt-1 text-xs text-faint">
              {isQuote
                ? `Émis le ${formatDateFr(doc.issue_date)}${doc.valid_until ? ` · valable jusqu’au ${formatDateFr(doc.valid_until)}` : ''}`
                : `Émise le ${formatDateFr(doc.issue_date)}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-surface-2/60 px-6 py-4">
          {canceled ? (
            <p className="flex items-center gap-2 text-[14px] text-dim">
              <XCircle className="h-5 w-5 text-faint" /> Ce document a été annulé.
            </p>
          ) : paid ? (
            <p className="flex items-center gap-2 text-[14px] text-ink">
              <CheckCircle2 className="h-5 w-5 text-brand-text" /> Facture réglée{doc.paid_at && ` le ${formatDateFr(doc.paid_at)}`}. Merci !
            </p>
          ) : payable && doc.payment ? (
            <PayButton payToken={doc.payment.pay_token} returnTo="link" label={`Régler ${formatCents(doc.total_ttc_cents)} par carte`} />
          ) : null}
          <a href={`${pdf}&download=1`} className="btn-secondary">
            <Download className="h-4 w-4" /> Télécharger le PDF
          </a>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <iframe title={`${KIND_LABEL[doc.kind]} ${doc.number}`} src={pdf} className="h-[80vh] w-full" />
      </div>

      {payable && (
        <p className="flex items-center justify-center gap-1.5 text-[12px] text-faint">
          <Lock className="h-3 w-3" /> Paiement sécurisé par Stripe. Mostra ne voit jamais vos données bancaires.
        </p>
      )}
    </main>
  )
}
