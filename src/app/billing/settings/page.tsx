import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getCurrentProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getBillingSettings } from '@/lib/billing/documents'
import SettingsForm from './SettingsForm'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Réglages de facturation — MOSTRA' }

export default async function BillingSettingsPage() {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.is_admin) redirect('/client/dashboard')

  const settings = await getBillingSettings(createAdminClient())
  if (!settings) {
    return <p className="text-sm text-late">Table billing_settings absente : exécutez la migration 042.</p>
  }
  return <SettingsForm settings={settings} />
}
