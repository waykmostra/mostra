import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getCurrentProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { loadAttachOptions } from '../options'
import NewPaymentForm from './NewPaymentForm'

export const metadata: Metadata = { title: 'Nouveau paiement — MOSTRA' }

export default async function NewPaymentPage({
  searchParams,
}: {
  searchParams?: { projectId?: string; clientId?: string }
}) {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.is_admin) redirect('/client/dashboard')

  const { projects, clients } = await loadAttachOptions(createClient())

  return (
    <NewPaymentForm
      projects={projects}
      clients={clients}
      initialProjectId={searchParams?.projectId ?? ''}
      initialClientId={searchParams?.clientId ?? ''}
    />
  )
}
