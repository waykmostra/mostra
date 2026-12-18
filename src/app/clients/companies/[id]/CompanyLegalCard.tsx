'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Landmark, Loader2, Pencil, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { lookupCompanyBySiret, updateCompany } from '../actions'
import type { Company } from '@/lib/types'

type Legal = {
  siret: string
  legal_name: string
  legal_form: string
  naf_code: string
  vat_number: string
  address: string
  postal_code: string
  city: string
  country: string
}

function fromCompany(c: Company): Legal {
  return {
    siret: c.siret ?? '',
    legal_name: c.legal_name ?? '',
    legal_form: c.legal_form ?? '',
    naf_code: c.naf_code ?? '',
    vat_number: c.vat_number ?? '',
    address: c.address ?? '',
    postal_code: c.postal_code ?? '',
    city: c.city ?? '',
    country: c.country ?? 'France',
  }
}

const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand/30'

/**
 * Identité légale d'une société (devis et factures) : on saisit le SIRET,
 * l'annuaire officiel remplit le reste, on vérifie puis on enregistre.
 */
export default function CompanyLegalCard({ company }: { company: Company }) {
  const router = useRouter()
  const [editing, setEditing] = useState(!company.siret && !company.address)
  const [form, setForm] = useState<Legal>(fromCompany(company))
  const [looking, setLooking] = useState(false)
  const [isPending, startTransition] = useTransition()

  const set = (key: keyof Legal) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  async function lookup() {
    if (!form.siret.trim()) return toast.error('Saisissez un SIRET.')
    setLooking(true)
    const res = await lookupCompanyBySiret(form.siret).catch(() => ({ success: false as const, error: 'Le serveur n’a pas répondu' }))
    setLooking(false)
    if (!res.success) return toast.error(res.error)
    const c = res.company
    setForm({
      siret: c.siret,
      legal_name: c.legal_name || form.legal_name,
      legal_form: c.legal_form ?? '',
      naf_code: c.naf_code ?? '',
      vat_number: c.vat_number ?? '',
      address: c.address ?? '',
      postal_code: c.postal_code ?? '',
      city: c.city ?? '',
      country: c.country,
    })
    if (c.restricted) toast.warning('Entreprise en diffusion restreinte : complétez le nom et l’adresse à la main.')
    else toast.success(c.active ? 'Informations récupérées — vérifiez puis enregistrez' : 'Attention : cet établissement est fermé')
  }

  function save() {
    startTransition(async () => {
      const res = await updateCompany(company.id, form)
      if (!res.success) {
        toast.error(res.error)
        return
      }
      toast.success('Informations légales enregistrées')
      setEditing(false)
      router.refresh()
    })
  }

  const hasData = company.siret || company.address || company.legal_name

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Landmark className="h-4 w-4 text-faint" /> Informations légales
        </h2>
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs text-dim transition-colors hover:border-line-strong hover:text-ink"
          >
            <Pencil className="h-3.5 w-3.5" /> Modifier
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              value={form.siret}
              onChange={set('siret')}
              onKeyDown={(e) => e.key === 'Enter' && void lookup()}
              inputMode="numeric"
              placeholder="SIRET (14 chiffres)"
              className={`${inputClass} font-mono`}
            />
            <button type="button" onClick={() => void lookup()} disabled={looking} className="btn-primary min-h-[38px] whitespace-nowrap px-3 text-[12.5px]">
              {looking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              Remplir depuis l’annuaire
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={form.legal_name} onChange={set('legal_name')} placeholder="Raison sociale" className={inputClass} />
            <input value={form.legal_form} onChange={set('legal_form')} placeholder="Forme juridique" className={inputClass} />
            <input value={form.address} onChange={set('address')} placeholder="Adresse" className={`${inputClass} sm:col-span-2`} />
            <input value={form.postal_code} onChange={set('postal_code')} placeholder="Code postal" className={inputClass} />
            <input value={form.city} onChange={set('city')} placeholder="Ville" className={inputClass} />
            <input value={form.vat_number} onChange={set('vat_number')} placeholder="N° TVA intracommunautaire" className={`${inputClass} font-mono`} />
            <input value={form.naf_code} onChange={set('naf_code')} placeholder="Code NAF" className={`${inputClass} font-mono`} />
          </div>
          <p className="text-xs text-faint">
            Source : Annuaire des entreprises (État). Le n° de TVA est calculé à partir du SIREN ; videz-le si la
            société n’est pas assujettie.
          </p>
          <div className="flex justify-end gap-2">
            {hasData && (
              <button
                type="button"
                onClick={() => {
                  setForm(fromCompany(company))
                  setEditing(false)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-dim hover:bg-surface-2 hover:text-ink"
              >
                <X className="h-3.5 w-3.5" /> Annuler
              </button>
            )}
            <button type="button" onClick={save} disabled={isPending} className="btn-brand min-h-[34px] px-3 text-[12.5px]">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Enregistrer
            </button>
          </div>
        </div>
      ) : (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Row label="Raison sociale" value={company.legal_name} />
          <Row label="Forme juridique" value={company.legal_form} />
          <Row label="SIRET" value={company.siret} mono />
          <Row label="TVA intra" value={company.vat_number} mono />
          <Row
            label="Adresse"
            value={[company.address, [company.postal_code, company.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null}
            wide
          />
        </dl>
      )}
    </section>
  )
}

function Row({ label, value, mono, wide }: { label: string; value: string | null; mono?: boolean; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs text-faint">{label}</dt>
      <dd className={`text-ink ${mono ? 'font-mono text-[13px]' : ''}`}>{value || '—'}</dd>
    </div>
  )
}
