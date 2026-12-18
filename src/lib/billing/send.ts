import 'server-only'

import { renderBillingPdf } from './pdf'
import type { BillingDocument } from '@/lib/types'

/** L'envoi automatique n'existe que si Resend est configuré. */
export function billingEmailEnabled(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.RESEND_FROM_EMAIL
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Message texte → HTML sobre : paragraphes, liens cliquables, bouton vers le document. */
function emailHtml(message: string, link: string, cta: string, trade: string): string {
  const paragraphs = escapeHtml(message)
    .split(/\n{2,}/)
    .map((p) =>
      p
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0a0a0a;">$1</a>')
        .replace(/\n/g, '<br>'),
    )
    .map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#1a1a1a;">${p}</p>`)
    .join('')
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#f4f4f2;">
<div style="max-width:560px;margin:0 auto;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <div style="background:#ffffff;border:1px solid #e6e6e3;border-radius:14px;padding:32px;">
    <p style="margin:0 0 24px;font-size:15px;font-weight:700;letter-spacing:.5px;color:#0a0a0a;">${escapeHtml(trade)}<span style="color:#00D76B;">.</span></p>
    ${paragraphs}
    <p style="margin:24px 0 0;"><a href="${link}" style="display:inline-block;background:#0a0a0a;color:#ffffff;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;text-decoration:none;">${escapeHtml(cta)}</a></p>
  </div>
</div></body></html>`
}

/**
 * Envoie le document par Resend, PDF en pièce jointe. Réponse au mail = adresse
 * de l'émetteur (réglages), pour que le client réponde à Kylian.
 */
export async function sendBillingEmail(input: {
  doc: BillingDocument
  to: string
  subject: string
  message: string
  link: string
  payUrl: string | null
}): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.RESEND_FROM_EMAIL
  if (!apiKey || !from) return { ok: false, error: 'Envoi automatique non configuré (Resend)' }

  const { doc } = input
  const pdf = await renderBillingPdf(doc, { payUrl: input.payUrl })
  const label = doc.kind === 'quote' ? 'Devis' : 'Facture'
  const cta = doc.kind === 'quote' ? 'Voir le devis' : input.payUrl ? 'Voir et régler la facture' : 'Voir la facture'

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [input.to],
        reply_to: doc.issuer?.email || undefined,
        subject: input.subject,
        text: input.message,
        html: emailHtml(input.message, input.link, cta, doc.issuer?.trade_name ?? 'Mostra'),
        attachments: [{ filename: `${label}-${doc.number}.pdf`, content: Buffer.from(pdf).toString('base64') }],
      }),
    })
    const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null
    if (!res.ok) {
      console.error('[sendBillingEmail] Resend', res.status, body?.message)
      return { ok: false, error: `Le mail n’est pas parti (${body?.message ?? res.status})` }
    }
    return { ok: true, id: body?.id ?? null }
  } catch (err) {
    console.error('[sendBillingEmail]', err)
    return { ok: false, error: 'Le service d’envoi n’a pas répondu' }
  }
}
