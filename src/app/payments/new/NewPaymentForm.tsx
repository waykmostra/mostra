'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, ChevronLeft, Copy, ExternalLink, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { createFreePaymentRequest } from '@/app/projects/payment-actions'
import AttachFields from '../AttachFields'
import type { ClientChoice, ProjectChoice } from '../options'

const inputClass =
  'w-full px-3 py-2.5 rounded-lg text-sm bg-surface border border-line text-ink placeholder:text-faint outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand/30 disabled:opacity-50'

/**
 * Nouveau paiement : un lien à envoyer, réglable sans compte. Projet et client
 * sont facultatifs — on peut les rattacher après le paiement, depuis Paiements.
 */
export default function NewPaymentForm({
  projects,
  clients,
  initialProjectId,
  initialClientId,
}: {
  projects: ProjectChoice[]
  clients: ClientChoice[]
  initialProjectId: string
  initialClientId: string
}) {
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [attach, setAttach] = useState({ projectId: initialProjectId, clientId: initialClientId })
  const [pending, setPending] = useState(false)
  const [created, setCreated] = useState<{ link: string } | null>(null)
  const [copied, setCopied] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const value = Number(amount.replace(/\s/g, '').replace(',', '.'))
    setPending(true)
    const res = await createFreePaymentRequest({
      label,
      amountEur: value,
      projectId: attach.projectId || null,
      clientId: attach.clientId || null,
    }).catch(() => ({ success: false as const, error: 'Le serveur n’a pas répondu' }))
    setPending(false)
    if (!res.success) {
      toast.error(res.error)
      return
    }
    setCreated({ link: `${window.location.origin}/pay/${res.payToken}` })
  }

  async function copy() {
    if (!created) return
    try {
      await navigator.clipboard.writeText(created.link)
      setCopied(true)
      toast.success('Lien copié')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Impossible de copier')
    }
  }

  return (
    <div className="max-w-xl">
      <div className="mb-8">
        <Link
          href="/payments"
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-faint transition-colors hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" />
          Paiements
        </Link>
        <h1 className="text-xl font-semibold text-ink">Nouveau paiement</h1>
        <p className="mt-0.5 text-sm text-faint">
          Un lien de paiement Stripe, réglable sans compte. Rattachez-le maintenant ou après le paiement.
        </p>
      </div>

      {created ? (
        <div className="surface space-y-4 p-5">
          <div className="flex items-center gap-2 text-[14px] font-medium text-ink">
            <Check className="h-4 w-4 text-brand-text" /> Lien de paiement prêt
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2.5">
            <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-dim">{created.link}</span>
            <button type="button" onClick={copy} className="btn-primary min-h-[34px] px-3 text-[12.5px]">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copié' : 'Copier'}
            </button>
          </div>
          <p className="text-[12.5px] text-faint">
            Envoyez-le par WhatsApp ou par mail. Une fois payé, vous serez notifié et le paiement apparaîtra dans
            Paiements, prêt à être rattaché.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/payments" className="btn-secondary">
              Voir les paiements
            </Link>
            <a href={created.link} target="_blank" rel="noopener noreferrer" className="btn-ghost">
              <ExternalLink className="h-4 w-4" /> Ouvrir le lien
            </a>
            <button
              type="button"
              onClick={() => {
                setCreated(null)
                setLabel('')
                setAmount('')
              }}
              className="btn-ghost"
            >
              Créer un autre paiement
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="surface space-y-5 p-5">
          <div>
            <label htmlFor="label" className="mb-1.5 block text-sm font-medium text-dim">
              Libellé <span className="text-[#EF4444]">*</span>
            </label>
            <input
              id="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={120}
              placeholder="ex. Acompte 50 % — vidéo de lancement"
              className={inputClass}
            />
            <p className="mt-1.5 text-xs text-faint">C’est ce que la personne voit sur la page de paiement.</p>
          </div>

          <div>
            <label htmlFor="amount" className="mb-1.5 block text-sm font-medium text-dim">
              Montant <span className="text-[#EF4444]">*</span>
            </label>
            <div className="relative">
              <input
                id="amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                placeholder="1500"
                className={`${inputClass} pr-8`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-faint">€</span>
            </div>
            <p className="mt-1.5 text-xs text-faint">Montant TTC encaissé par Stripe, tel que saisi.</p>
          </div>

          <div className="space-y-2 border-t border-line pt-5">
            <p className="text-sm font-medium text-ink">Rattachement (facultatif)</p>
            <AttachFields
              projects={projects}
              clients={clients}
              projectId={attach.projectId}
              clientId={attach.clientId}
              onChange={setAttach}
              disabled={pending}
            />
          </div>

          <button type="submit" disabled={pending || !label.trim() || !amount.trim()} className="btn-brand w-full">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Créer le lien de paiement
          </button>
        </form>
      )}
    </div>
  )
}
