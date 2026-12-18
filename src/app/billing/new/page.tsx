import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getCurrentProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBillingSettings } from '@/lib/billing/documents'
import { loadEditorOptions } from '../options'
import DocumentEditor from '../DocumentEditor'

export const metadata: Metadata = { title: 'Nouveau document — MOSTRA' }

export default async function NewBillingDocumentPage({
  searchParams,
}: {
  searchParams?: { kind?: string; projectId?: string; companyId?: string; clientId?: string }
}) {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.is_admin) redirect('/client/dashboard')

  const kind = searchParams?.kind === 'invoice' ? 'invoice' : 'quote'
  const [options, settings] = await Promise.all([
    loadEditorOptions(createClient()),
    getBillingSettings(createAdminClient()),
  ])

  return (
    <DocumentEditor
      kind={kind}
      doc={null}
      options={options}
      defaults={{
        paymentTerms: settings?.payment_terms ?? '',
        projectId: searchParams?.projectId,
        companyId: searchParams?.companyId,
        clientId: searchParams?.clientId,
      }}
    />
  )
}
