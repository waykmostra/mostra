import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/lib/auth'
import AssignCompanyRow from './AssignCompanyRow'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Sans société — MOSTRA' }

/** Groupe « Sans société » : les contacts rattachés à aucune société, à retrier. */
export default async function WithoutCompanyPage() {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.is_admin) redirect('/client/dashboard')

  const supabase = createClient()
  const [{ data: rawContacts }, { data: rawCompanies }] = await Promise.all([
    supabase
      .from('clients')
      .select('id, contact_name, email, company_name')
      .is('company_id', null)
      .order('contact_name', { ascending: true }),
    supabase.from('companies').select('id, name').order('name', { ascending: true }),
  ])
  const contacts =
    (rawContacts as { id: string; contact_name: string; email: string | null; company_name: string | null }[] | null) ?? []
  const companies = (rawCompanies as { id: string; name: string }[] | null) ?? []

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/clients/companies" className="inline-flex items-center gap-1.5 text-sm text-faint transition-colors hover:text-ink">
        <ChevronLeft className="h-4 w-4" />
        Retour aux sociétés
      </Link>
      <div>
        <h1 className="text-2xl font-bold text-ink">Sans société</h1>
        <p className="mt-0.5 text-sm text-faint">
          {contacts.length} contact{contacts.length !== 1 ? 's' : ''} rattaché{contacts.length !== 1 ? 's' : ''} à aucune
          société. Choisissez une société pour chacun, ou laissez-le ici (particulier, freelance).
        </p>
      </div>

      {contacts.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-faint">
          Tous les contacts sont rattachés à une société.
        </div>
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-surface">
          {contacts.map((c) => (
            <AssignCompanyRow key={c.id} contact={c} companies={companies} />
          ))}
        </div>
      )}
    </div>
  )
}
