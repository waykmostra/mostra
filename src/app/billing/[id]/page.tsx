import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getCurrentProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBillingSettings } from '@/lib/billing/documents'
import { loadEditorOptions } from '../options'
import DocumentEditor from '../DocumentEditor'
import DocumentView from './DocumentView'
import { billingEmailEnabled } from '@/lib/billing/send'
import { appUrl } from '@/lib/stripe'
import type { BillingDocument, BillingSend } from '@/lib/types'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Devis & factures — MOSTRA' }

export default async function BillingDocumentPage({ params }: { params: { id: string } }) {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.is_admin) redirect('/client/dashboard')

  const supabase = createClient()
  const { data } = await supabase
    .from('billing_documents')
    .select('*, payment:payment_requests(pay_token, status), project:projects(id, name)')
    .eq('id', params.id)
    .maybeSingle()
  const doc = data as
    | (BillingDocument & {
        payment: { pay_token: string; status: string } | null
        project: { id: string; name: string } | null
      })
    | null
  if (!doc) notFound()

  // Brouillon : éditeur. Émis : vue figée + actions.
  if (!doc.number) {
    const [options, settings] = await Promise.all([loadEditorOptions(supabase), getBillingSettings(createAdminClient())])
    return <DocumentEditor kind={doc.kind} doc={doc} options={options} defaults={{ paymentTerms: settings?.payment_terms ?? '' }} />
  }

  // Facture tirée de ce devis, s'il y en a une.
  let invoiceFromQuote: { id: string; number: string | null } | null = null
  if (doc.kind === 'quote') {
    const { data: inv } = await supabase.from('billing_documents').select('id, number').eq('quote_id', doc.id).limit(1).maybeSingle()
    invoiceFromQuote = (inv as { id: string; number: string | null } | null) ?? null
  }

  // Envois passés et adresse suggérée : celle du document, sinon du contact, sinon du dernier envoi.
  const [{ data: rawSends }, { data: rawClient }] = await Promise.all([
    supabase.from('billing_sends').select('*').eq('document_id', doc.id).order('sent_at', { ascending: false }),
    doc.client_id ? supabase.from('clients').select('email').eq('id', doc.client_id).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const sends = (rawSends as BillingSend[] | null) ?? []
  const suggestedEmail =
    doc.recipient?.email || (rawClient as { email: string | null } | null)?.email || sends.find((s) => s.to_email)?.to_email || ''

  return (
    <DocumentView
      doc={doc}
      invoiceFromQuote={invoiceFromQuote}
      send={{ link: `${appUrl()}/d/${doc.access_token}`, suggestedEmail, sends, emailEnabled: billingEmailEnabled() }}
    />
  )
}
