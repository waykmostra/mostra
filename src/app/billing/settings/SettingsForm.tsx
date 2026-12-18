'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, ChevronLeft, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { saveBillingSettings } from '../actions'
import type { BillingSettings } from '@/lib/types'

const input =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand/30'
const label = 'mb-1 block text-xs font-medium text-dim'

/** Réglages de l'émetteur : identité légale, coordonnées bancaires, mentions, numérotation. */
export default function SettingsForm({ settings }: { settings: BillingSettings }) {
  const router = useRouter()
  const [form, setForm] = useState(settings)
  const [isPending, startTransition] = useTransition()

  const set = (key: keyof BillingSettings) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  function save() {
    startTransition(async () => {
      const res = await saveBillingSettings(form).catch(() => ({ success: false as const, error: 'Le serveur n’a pas répondu' }))
      if (!res.success) {
        toast.error(res.error)
        return
      }
      toast.success('Réglages enregistrés')
      router.refresh()
    })
  }

  const field = (key: keyof BillingSettings, text: string, placeholder = '', cls = '') => (
    <div className={cls}>
      <label className={label}>{text}</label>
      <input value={(form[key] as string | number | null) ?? ''} onChange={set(key)} placeholder={placeholder} className={input} />
    </div>
  )
  const area = (key: keyof BillingSettings, text: string) => (
    <div className="sm:col-span-2">
      <label className={label}>{text}</label>
      <textarea value={(form[key] as string | null) ?? ''} onChange={set(key)} rows={2} className={`${input} resize-none`} />
    </div>
  )

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/billing" className="inline-flex items-center gap-1.5 text-sm text-faint hover:text-ink">
        <ChevronLeft className="h-4 w-4" /> Devis & factures
      </Link>
      <div>
        <h1 className="text-[1.75rem] leading-tight text-ink">Réglages de facturation</h1>
        <p className="mt-1 text-sm text-dim">
          Ce qui figure sur chaque devis et facture. Stocké en base (jamais dans le code). Une fois émis, un document garde
          les réglages du jour de son émission.
        </p>
      </div>

      <section className="surface grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-sm font-semibold text-ink sm:col-span-2">Émetteur</h2>
        {field('trade_name', 'Nom commercial *', 'Mostra Agency')}
        {field('owner_name', 'Entrepreneur (EI) *', 'Prénom Nom EI')}
        {field('tagline', 'Activité (sous le nom)', 'Vidéo motion design stratégique', 'sm:col-span-2')}
        {field('address', 'Adresse *', '', 'sm:col-span-2')}
        {field('postal_code', 'Code postal *')}
        {field('city', 'Ville *')}
        {field('email', 'Email')}
        {field('phone', 'Téléphone')}
        {field('siret', 'SIRET *')}
        {field('vat_number', 'N° TVA intracommunautaire')}
      </section>

      <section className="surface grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-sm font-semibold text-ink sm:col-span-2">Règlement par virement</h2>
        {field('iban', 'IBAN')}
        {field('bic', 'BIC')}
      </section>

      <section className="surface grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-sm font-semibold text-ink sm:col-span-2">Mentions</h2>
        {area('vat_exemption_note', 'TVA (franchise en base)')}
        {area('payment_terms', 'Échéance de paiement par défaut')}
        {area('late_penalty_note', 'Pénalités de retard (obligatoire entre professionnels)')}
        {area('quote_terms', 'Conditions des devis')}
        {area('deposit_note', 'Acompte (devis)')}
        {area('invoice_terms', 'Conditions des factures')}
        {field('quote_validity_days', 'Validité d’un devis (jours)')}
      </section>

      <section className="surface grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-sm font-semibold text-ink sm:col-span-2">Numérotation</h2>
        <p className="text-xs text-faint sm:col-span-2">
          Dernier numéro attribué (compteur continu). Le prochain devis prendra {Number(form.last_quote_number) + 1}, la prochaine
          facture {Number(form.last_invoice_number) + 1}. Un compteur ne peut que monter.
        </p>
        {field('last_quote_number', 'Dernier devis (N)')}
        {field('last_invoice_number', 'Dernière facture (N)')}
      </section>

      <button type="button" onClick={save} disabled={isPending} className="btn-brand">
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Enregistrer
      </button>
    </div>
  )
}
