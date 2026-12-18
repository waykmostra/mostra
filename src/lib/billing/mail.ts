// Textes d'envoi et de relance des devis / factures. Pur (pas de serveur) :
// l'écran d'envoi s'en sert pour pré-remplir l'objet et le message.

import { formatCents, formatDateFr } from './compute'
import type { BillingDocument, BillingSendKind } from '@/lib/types'

type MailDoc = Pick<
  BillingDocument,
  'kind' | 'number' | 'title' | 'total_ttc_cents' | 'issue_date' | 'valid_until' | 'recipient' | 'issuer' | 'status'
>

/** « Kylian Mansa Barré EI » → « Kylian Mansa Barré » pour signer un mail. */
function signature(doc: MailDoc): string {
  const owner = (doc.issuer?.owner_name ?? '').replace(/\s+EI$/i, '').trim()
  const trade = doc.issuer?.trade_name ?? ''
  return [owner, trade].filter(Boolean).join('\n')
}

function hello(doc: MailDoc): string {
  const first = (doc.recipient?.contact_name ?? '').trim().split(/\s+/)[0]
  return first ? `Bonjour ${first.charAt(0).toUpperCase()}${first.slice(1)},` : 'Bonjour,'
}

export function defaultSubject(doc: MailDoc, kind: BillingSendKind): string {
  const label = doc.kind === 'quote' ? 'Devis' : 'Facture'
  const trade = doc.issuer?.trade_name ?? 'Mostra'
  const what = `${label} ${doc.number}${doc.title ? ` · ${doc.title}` : ''}`
  return kind === 'reminder' ? `Relance : ${what}` : `${what} · ${trade}`
}

/** Message complet, lien compris : il sert tel quel dans un mail ou sa messagerie. */
export function defaultMessage(doc: MailDoc, kind: BillingSendKind, link: string): string {
  const amount = formatCents(doc.total_ttc_cents)
  const issued = formatDateFr(doc.issue_date)
  const isQuote = doc.kind === 'quote'
  let body: string

  if (isQuote && kind === 'send') {
    body =
      `Vous trouverez ci-dessous le devis ${doc.number}${doc.title ? ` (${doc.title})` : ''}, d’un montant de ${amount}` +
      `${doc.valid_until ? `, valable jusqu’au ${formatDateFr(doc.valid_until)}` : ''}.\n\n` +
      `Vous pouvez le consulter et le télécharger ici :\n${link}\n\n` +
      `Je reste disponible si vous avez la moindre question.`
  } else if (isQuote) {
    body =
      `Je me permets de revenir vers vous au sujet du devis ${doc.number} (${amount}), envoyé le ${issued}` +
      `${doc.valid_until ? ` et valable jusqu’au ${formatDateFr(doc.valid_until)}` : ''}. Avez-vous pu en prendre connaissance ?\n\n` +
      `Le devis est toujours disponible ici :\n${link}\n\n` +
      `N’hésitez pas à me dire s’il faut l’ajuster.`
  } else if (kind === 'send') {
    body =
      `Vous trouverez ci-dessous la facture ${doc.number}${doc.title ? ` (${doc.title})` : ''}, d’un montant de ${amount}.\n\n` +
      `Vous pouvez la consulter, la télécharger et la régler en ligne ici :\n${link}\n\n` +
      `Merci pour votre confiance.`
  } else {
    body =
      `Sauf erreur de ma part, la facture ${doc.number} de ${amount}, émise le ${issued}, reste à régler.\n\n` +
      `Vous pouvez la consulter et la régler en ligne ici :\n${link}\n\n` +
      `Si le règlement est déjà parti, merci de ne pas tenir compte de ce message.`
  }

  return `${hello(doc)}\n\n${body}\n\nBien à vous,\n${signature(doc)}`
}

/** Lien mailto: (messagerie de Kylian). Le destinataire peut rester vide. */
export function mailtoHref(to: string, subject: string, message: string): string {
  return `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`
}

/** Nouveau message Gmail (web) pré-rempli : marche sans appli mail sur le PC. */
export function gmailComposeHref(to: string, subject: string, message: string): string {
  const e = encodeURIComponent
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${e(to.trim())}&su=${e(subject)}&body=${e(message)}`
}

export const SEND_KIND_LABEL: Record<BillingSendKind, string> = { send: 'Envoi', reminder: 'Relance' }
export const SEND_CHANNEL_LABEL = { email: 'mail automatique', mail_app: 'ma messagerie', link: 'lien copié' } as const
