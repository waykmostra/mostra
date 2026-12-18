import { NextResponse } from 'next/server'
import { getCurrentProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBillingSettings, issuerFrom } from '@/lib/billing/documents'
import { renderBillingPdf } from '@/lib/billing/pdf'
import { appUrl } from '@/lib/stripe'
import type { BillingDocument } from '@/lib/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const fetchCache = 'force-no-store'

/**
 * PDF d'un devis / d'une facture.
 *   - admin : tous les documents (brouillon = aperçu avec les réglages actuels) ;
 *   - client : ?t=<share_token> du projet ou ?k=<access_token> du document, émis uniquement.
 * ?download=1 force le téléchargement.
 */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/.test(params.id)) return new NextResponse('Introuvable', { status: 404 })
  const url = new URL(request.url)
  const admin = createAdminClient()

  const { data } = await admin
    .from('billing_documents')
    .select('*, project:projects(share_token), payment:payment_requests(pay_token, status)')
    .eq('id', params.id)
    .maybeSingle()
  const doc = data as
    | (BillingDocument & {
        project: { share_token: string | null } | null
        payment: { pay_token: string; status: string } | null
      })
    | null
  if (!doc) return new NextResponse('Introuvable', { status: 404 })

  const profile = await getCurrentProfile()
  const isAdmin = !!profile?.is_admin
  if (!isAdmin) {
    // ?t = jeton du portail projet ; ?k = lien client du document (/d/<jeton>).
    const token = url.searchParams.get('t')
    const key = url.searchParams.get('k')
    const allowed =
      !!doc.number &&
      ((!!token && !!doc.project?.share_token && doc.project.share_token === token) ||
        (!!key && key.length >= 32 && doc.access_token === key))
    if (!allowed) return new NextResponse('Introuvable', { status: 404 })
  }

  // Brouillon : aperçu avec l'émetteur tel qu'il est réglé aujourd'hui.
  if (!doc.issuer) {
    const settings = await getBillingSettings(admin)
    if (!settings) return new NextResponse('Réglages de facturation manquants', { status: 500 })
    doc.issuer = issuerFrom(settings)
  }

  const payUrl =
    doc.kind === 'invoice' && doc.status === 'issued' && doc.payment?.status === 'open'
      ? `${appUrl()}/pay/${doc.payment.pay_token}`
      : null

  const pdf = await renderBillingPdf(doc, { payUrl })
  const name = `${doc.kind === 'quote' ? 'Devis' : 'Facture'}-${doc.number ?? 'brouillon'}.pdf`
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${url.searchParams.get('download') ? 'attachment' : 'inline'}; filename="${name}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  })
}
