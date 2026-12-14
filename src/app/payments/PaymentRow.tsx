'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Link2, Loader2, Paperclip, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { attachPaymentRequest, cancelPaymentRequest, deletePaymentRequest } from '@/app/projects/payment-actions'
import PaymentStatusPill from '@/components/payments/PaymentStatusPill'
import AttachFields from './AttachFields'
import type { ClientChoice, ProjectChoice } from './options'
import type { PaymentRequest } from '@/lib/types'

export type PaymentRowData = Pick<
  PaymentRequest,
  | 'id'
  | 'label'
  | 'amount_cents'
  | 'status'
  | 'pay_token'
  | 'paid_at'
  | 'created_at'
  | 'payer_name'
  | 'payer_email'
  | 'project_id'
  | 'client_id'
> & {
  project: { id: string; name: string } | null
  client: { id: string; contact_name: string; company_name: string | null } | null
}

function eur(cents: number) {
  return (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
}

function date(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Une ligne de paiement : montant, payeur, rattachement, actions. */
export default function PaymentRow({
  payment,
  projects,
  clients,
}: {
  payment: PaymentRowData
  projects: ProjectChoice[]
  clients: ClientChoice[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [editing, setEditing] = useState(false)
  const [attach, setAttach] = useState({ projectId: payment.project_id ?? '', clientId: payment.client_id ?? '' })

  const payer = payment.payer_name || payment.payer_email
  // Un client dont l'email correspond au payeur : suggestion de rattachement.
  const suggested =
    !payment.client_id && payment.payer_email
      ? clients.find((c) => c.email && c.email.toLowerCase() === payment.payer_email!.toLowerCase())
      : undefined

  function run(action: () => Promise<{ success: boolean; error?: string }>, ok?: string) {
    startTransition(async () => {
      const res = await action().catch(() => ({ success: false, error: 'Le serveur n’a pas répondu' }))
      if (!res?.success) {
        toast.error(res?.error ?? 'Erreur')
        return
      }
      if (ok) toast.success(ok)
      setEditing(false)
      router.refresh()
    })
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/pay/${payment.pay_token}`)
      toast.success('Lien de paiement copié')
    } catch {
      toast.error('Impossible de copier')
    }
  }

  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className={`text-[14px] font-medium ${payment.status === 'canceled' ? 'text-faint line-through' : 'text-ink'}`}>
            {payment.label}
          </p>
          <p className="mt-0.5 text-[12.5px] text-faint">
            {payment.paid_at ? `Réglé le ${date(payment.paid_at)}` : `Créé le ${date(payment.created_at)}`}
            {payer && ` · par ${payer}`}
            {payment.payer_name && payment.payer_email && ` (${payment.payer_email})`}
          </p>
          <p className="mt-1 flex flex-wrap gap-1.5 text-[12px]">
            {payment.project ? (
              <Link href={`/projects/${payment.project.id}`} className="rounded bg-surface-2 px-1.5 py-0.5 text-dim hover:text-ink">
                {payment.project.name}
              </Link>
            ) : null}
            {payment.client ? (
              <Link href={`/clients/${payment.client.id}`} className="rounded bg-surface-2 px-1.5 py-0.5 text-dim hover:text-ink">
                {payment.client.contact_name}
                {payment.client.company_name && ` · ${payment.client.company_name}`}
              </Link>
            ) : null}
            {!payment.project && !payment.client && <span className="text-soon">Non rattaché</span>}
          </p>
        </div>

        <p className="font-display tnum text-[1.25rem] text-ink">{eur(payment.amount_cents)}</p>
        <PaymentStatusPill status={payment.status} />

        <div className="flex items-center gap-1">
          {payment.status !== 'canceled' && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              title="Rattacher à un client ou un projet"
              className="btn-ghost min-h-[32px] px-2 text-[12.5px]"
            >
              <Paperclip className="h-3.5 w-3.5" /> Rattacher
            </button>
          )}
          {payment.status === 'open' && (
            <>
              <button type="button" onClick={copyLink} title="Copier le lien de paiement" className="btn-ghost min-h-[32px] px-2">
                <Link2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => cancelPaymentRequest(payment.id), 'Paiement annulé')}
                title="Annuler la demande"
                className="btn-ghost min-h-[32px] px-2"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {payment.status === 'canceled' && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => run(() => deletePaymentRequest(payment.id))}
              title="Supprimer"
              className="btn-ghost min-h-[32px] px-2 hover:!text-late"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {suggested && !editing && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => run(() => attachPaymentRequest(payment.id, { projectId: payment.project_id, clientId: suggested.id }), 'Paiement rattaché')}
          className="mt-2 rounded-md bg-brand/10 px-2.5 py-1.5 text-[12.5px] text-brand-text transition-colors hover:bg-brand/15"
        >
          Rattacher à {suggested.label} (même email)
        </button>
      )}

      {editing && (
        <div className="mt-3 space-y-3 rounded-lg bg-surface-2 p-3">
          <AttachFields
            projects={projects}
            clients={clients}
            projectId={attach.projectId}
            clientId={attach.clientId}
            onChange={setAttach}
            disabled={isPending}
          />
          <p className="text-[12px] text-faint">
            Rattaché à un projet, le paiement compte dans son statut de paiement et dans Finance (sans double comptage).
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                run(
                  () =>
                    attachPaymentRequest(payment.id, {
                      projectId: attach.projectId || null,
                      clientId: attach.clientId || null,
                    }),
                  'Rattachement enregistré',
                )
              }
              className="btn-primary min-h-[34px] px-3 text-[12.5px]"
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Enregistrer
            </button>
            <button type="button" onClick={() => setEditing(false)} className="btn-ghost min-h-[34px] px-3 text-[12.5px]">
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
