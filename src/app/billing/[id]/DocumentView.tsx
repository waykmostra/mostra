'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Ban, Check, ChevronLeft, Download, FileText, Link2, Loader2, ThumbsDown, ThumbsUp } from 'lucide-react'
import { toast } from 'sonner'
import { formatCents, formatDateFr, KIND_LABEL, STATUS_LABEL, STATUS_TONE } from '@/lib/billing/compute'
import { cancelInvoice, convertQuoteToInvoice, markInvoicePaid, setQuoteStatus } from '../actions'
import SendPanel from './SendPanel'
import type { BillingDocument, BillingSend } from '@/lib/types'

type Doc = BillingDocument & {
  payment: { pay_token: string; status: string } | null
  project: { id: string; name: string } | null
}

/** Un devis / une facture émis : aperçu PDF figé et actions selon le statut. */
export default function DocumentView({
  doc,
  invoiceFromQuote,
  send,
}: {
  doc: Doc
  invoiceFromQuote: { id: string; number: string | null } | null
  send: { link: string; suggestedEmail: string; sends: BillingSend[]; emailEnabled: boolean }
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [confirm, setConfirm] = useState<null | 'paid' | 'cancel'>(null)
  const isQuote = doc.kind === 'quote'
  const pdfUrl = `/api/billing/${doc.id}/pdf`

  function run(action: () => Promise<{ success: boolean; error?: string }>, ok: string, after?: () => void) {
    startTransition(async () => {
      const res = await action().catch(() => ({ success: false, error: 'Le serveur n’a pas répondu' }))
      if (!res.success) {
        toast.error(res.error ?? 'Erreur')
        return
      }
      toast.success(ok)
      setConfirm(null)
      after?.()
      router.refresh()
    })
  }

  async function copyPayLink() {
    if (!doc.payment) return
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/pay/${doc.payment.pay_token}`)
      toast.success('Lien de paiement copié')
    } catch {
      toast.error('Impossible de copier')
    }
  }

  return (
    <div className="max-w-5xl space-y-5">
      <Link href={`/billing?kind=${doc.kind}`} className="inline-flex items-center gap-1.5 text-sm text-faint hover:text-ink">
        <ChevronLeft className="h-4 w-4" /> Devis & factures
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="mono-label text-faint">{KIND_LABEL[doc.kind]}</p>
          <h1 className="mt-1 text-2xl font-semibold text-ink">{doc.number}</h1>
          <p className="mt-1 text-sm text-dim">
            {doc.title || 'Sans objet'} · {doc.recipient?.name}
            {doc.project && (
              <>
                {' · '}
                <Link href={`/projects/${doc.project.id}`} className="hover:text-ink">
                  {doc.project.name}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="text-right">
          <span className={`mono-label inline-flex rounded-full px-2.5 py-1 ${STATUS_TONE[doc.status]}`}>{STATUS_LABEL[doc.status]}</span>
          <p className="font-display tnum mt-2 text-[1.75rem] leading-none text-ink">{formatCents(doc.total_ttc_cents)}</p>
          <p className="mt-1 text-xs text-faint">
            {isQuote ? `Émis le ${formatDateFr(doc.issue_date)} · valide jusqu’au ${formatDateFr(doc.valid_until)}` : `Émise le ${formatDateFr(doc.issue_date)}`}
            {doc.paid_at && ` · payée le ${formatDateFr(doc.paid_at)}`}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <a href={`${pdfUrl}?download=1`} className="btn-secondary">
          <Download className="h-4 w-4" /> Télécharger le PDF
        </a>

        {isQuote && (
          <>
            {invoiceFromQuote ? (
              <Link href={`/billing/${invoiceFromQuote.id}`} className="btn-secondary">
                <FileText className="h-4 w-4" /> Voir la facture {invoiceFromQuote.number ?? '(brouillon)'}
              </Link>
            ) : (
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => convertQuoteToInvoice(doc.id), 'Facture créée (brouillon)', undefined)}
                className="btn-brand"
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Facturer ce devis
              </button>
            )}
            {doc.status !== 'accepted' && (
              <button type="button" disabled={isPending} onClick={() => run(() => setQuoteStatus(doc.id, 'accepted'), 'Devis marqué accepté')} className="btn-ghost">
                <ThumbsUp className="h-4 w-4" /> Accepté
              </button>
            )}
            {doc.status !== 'refused' && (
              <button type="button" disabled={isPending} onClick={() => run(() => setQuoteStatus(doc.id, 'refused'), 'Devis marqué refusé')} className="btn-ghost">
                <ThumbsDown className="h-4 w-4" /> Refusé
              </button>
            )}
          </>
        )}

        {!isQuote && doc.status === 'issued' && (
          <>
            {doc.payment?.status === 'open' && (
              <button type="button" onClick={copyPayLink} className="btn-secondary">
                <Link2 className="h-4 w-4" /> Copier le lien de paiement
              </button>
            )}
            {confirm === 'paid' ? (
              <span className="flex items-center gap-2 text-xs text-dim">
                Réglée par virement ?
                <button type="button" disabled={isPending} onClick={() => run(() => markInvoicePaid(doc.id), 'Facture marquée payée')} className="btn-brand min-h-[34px]">
                  Confirmer
                </button>
                <button type="button" onClick={() => setConfirm(null)} className="btn-ghost min-h-[34px]">
                  Non
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirm('paid')} className="btn-ghost">
                <Check className="h-4 w-4" /> Marquer payée
              </button>
            )}
            {confirm === 'cancel' ? (
              <span className="flex items-center gap-2 text-xs text-dim">
                Annuler cette facture ? Le numéro reste utilisé.
                <button type="button" disabled={isPending} onClick={() => run(() => cancelInvoice(doc.id), 'Facture annulée')} className="btn-ghost min-h-[34px] !text-late">
                  Annuler la facture
                </button>
                <button type="button" onClick={() => setConfirm(null)} className="btn-ghost min-h-[34px]">
                  Non
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirm('cancel')} className="btn-ghost hover:!text-late">
                <Ban className="h-4 w-4" /> Annuler
              </button>
            )}
          </>
        )}
      </div>

      <SendPanel doc={doc} {...send} />

      {/* Aperçu figé */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <iframe title={`${KIND_LABEL[doc.kind]} ${doc.number}`} src={pdfUrl} className="h-[78vh] w-full" />
      </div>
    </div>
  )
}
