'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, Loader2, Mail, Send, X } from 'lucide-react'
import { toast } from 'sonner'
import { defaultMessage, defaultSubject, gmailComposeHref, mailtoHref, SEND_CHANNEL_LABEL, SEND_KIND_LABEL } from '@/lib/billing/mail'
import { sendBillingDocument } from '../actions'
import type { BillingDocument, BillingSend, BillingSendChannel, BillingSendKind } from '@/lib/types'

/**
 * Envoyer / relancer un document émis. Trois façons, l'adresse n'est
 * obligatoire que pour le mail automatique :
 *   - mail automatique (si Resend est configuré), PDF joint ;
 *   - ouvrir sa propre messagerie, tout pré-rempli ;
 *   - copier le lien client, à coller où on veut (WhatsApp, Slack…).
 */
export default function SendPanel({
  doc,
  link,
  suggestedEmail,
  sends,
  emailEnabled,
}: {
  doc: BillingDocument
  link: string
  suggestedEmail: string
  sends: BillingSend[]
  emailEnabled: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const alreadySent = sends.length > 0
  const [open, setOpen] = useState<BillingSendKind | null>(null)
  const [to, setTo] = useState(suggestedEmail)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')

  const canRemind = doc.kind === 'quote' ? doc.status === 'sent' : doc.status === 'issued'
  const canSend = doc.status !== 'canceled'

  function start(kind: BillingSendKind) {
    setOpen(kind)
    setSubject(defaultSubject(doc, kind))
    setMessage(defaultMessage(doc, kind, link))
  }

  function record(channel: BillingSendChannel, okMsg: string) {
    if (!open) return
    const kind = open
    startTransition(async () => {
      const res = await sendBillingDocument({ id: doc.id, kind, channel, to, subject, message }).catch(() => ({
        success: false as const,
        error: 'Le serveur n’a pas répondu',
      }))
      if (!res.success) {
        toast.error(res.error)
        return
      }
      toast.success(okMsg)
      setOpen(null)
      router.refresh()
    })
  }

  function openGmail() {
    // Ouvert dans le clic même, sinon le navigateur bloque la fenêtre.
    window.open(gmailComposeHref(to, subject, message), '_blank', 'noopener')
    record('mail_app', 'Gmail ouvert, envoi noté dans l’historique')
  }

  function openMailApp() {
    window.location.href = mailtoHref(to, subject, message)
    record('mail_app', 'Envoi noté dans l’historique')
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Lien copié')
    } catch {
      toast.error('Impossible de copier')
    }
  }

  return (
    <section className="surface space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink">Envoi au client</h2>
          <p className="mt-0.5 text-xs text-faint">
            {alreadySent
              ? `Dernier ${SEND_KIND_LABEL[sends[0].kind].toLowerCase()} le ${new Date(sends[0].sent_at).toLocaleDateString('fr-FR')}`
              : 'Pas encore envoyé'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copyLink} className="btn-ghost">
            <Copy className="h-4 w-4" /> Copier le lien client
          </button>
          {canSend && (
            <button type="button" onClick={() => start('send')} className={alreadySent ? 'btn-secondary' : 'btn-brand'}>
              <Send className="h-4 w-4" /> {alreadySent ? 'Renvoyer' : 'Envoyer'}
            </button>
          )}
          {alreadySent && canRemind && (
            <button type="button" onClick={() => start('reminder')} className="btn-brand">
              <Mail className="h-4 w-4" /> Relancer
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <p className="mono-label text-faint">{open === 'send' ? (alreadySent ? 'Renvoyer' : 'Envoyer') : 'Relancer'}</p>
            <button type="button" onClick={() => setOpen(null)} className="text-faint hover:text-ink" aria-label="Fermer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <label className="block">
            <span className="text-xs text-dim">À (facultatif hors mail automatique)</span>
            <input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@exemple.fr" className="field mt-1 w-full" />
          </label>
          <label className="block">
            <span className="text-xs text-dim">Objet</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className="field mt-1 w-full" />
          </label>
          <label className="block">
            <span className="text-xs text-dim">Message</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={10} className="field mt-1 w-full leading-relaxed" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {emailEnabled && (
              <button type="button" disabled={isPending || !to.trim()} onClick={() => record('email', 'Mail envoyé, PDF en pièce jointe')} className="btn-brand">
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Envoyer le mail
              </button>
            )}
            <button type="button" disabled={isPending} onClick={openGmail} className={emailEnabled ? 'btn-secondary' : 'btn-brand'}>
              <Mail className="h-4 w-4" /> Ouvrir dans Gmail
            </button>
            <button type="button" disabled={isPending} onClick={openMailApp} className="btn-ghost">
              <Mail className="h-4 w-4" /> Appli mail du PC
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={async () => {
                await copyLink()
                record('link', 'Envoi par lien noté dans l’historique')
              }}
              className="btn-ghost"
            >
              <Copy className="h-4 w-4" /> Copier le lien et noter l’envoi
            </button>
          </div>
          {!emailEnabled && (
            <p className="text-xs text-faint">
              Le mail automatique (PDF joint, envoyé depuis l’app) s’activera une fois Resend configuré. En attendant, Gmail s’ouvre avec tout pré-rempli : il ne reste qu’à cliquer sur Envoyer.
            </p>
          )}
        </div>
      )}

      {alreadySent && (
        <ul className="divide-y divide-line border-t border-line text-[13px]">
          {sends.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <span className="text-ink">
                {SEND_KIND_LABEL[s.kind]} <span className="text-faint">· {SEND_CHANNEL_LABEL[s.channel]}</span>
              </span>
              <span className="text-dim">
                {s.to_email ?? 'sans adresse'} ·{' '}
                {new Date(s.sent_at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
