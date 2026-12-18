'use client'

import { useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { setClientCompany } from '../actions'

/** Un contact sans société, avec le choix de sa société. */
export default function AssignCompanyRow({
  contact,
  companies,
}: {
  contact: { id: string; contact_name: string; email: string | null; company_name: string | null }
  companies: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  // Ancien champ texte : une société au même nom existe peut-être déjà.
  const suggested = contact.company_name
    ? companies.find((c) => c.name.trim().toLowerCase() === contact.company_name!.trim().toLowerCase())
    : undefined

  function assign(companyId: string) {
    if (!companyId) return
    startTransition(async () => {
      const res = await setClientCompany(contact.id, companyId)
      if (!res.success) {
        toast.error(res.error)
        return
      }
      toast.success('Contact rattaché')
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <Link href={`/clients/${contact.id}`} className="text-sm font-medium text-ink hover:text-brand">
          {contact.contact_name}
        </Link>
        {contact.email && <p className="truncate text-xs text-faint">{contact.email}</p>}
      </div>
      {suggested && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => assign(suggested.id)}
          className="rounded-md bg-brand/10 px-2.5 py-1.5 text-xs text-brand-text transition-colors hover:bg-brand/15"
        >
          → {suggested.name}
        </button>
      )}
      <div className="flex items-center gap-2">
        {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin text-faint" />}
        <select
          defaultValue=""
          disabled={isPending}
          onChange={(e) => assign(e.target.value)}
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand"
        >
          <option value="" disabled>
            Rattacher à…
          </option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
