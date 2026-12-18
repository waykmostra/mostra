'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Eye, Loader2, Plus, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { computeTotals, formatCents, KIND_LABEL, lineHtCents } from '@/lib/billing/compute'
import { deleteDraft, issueBillingDocument, prefillRecipient, saveBillingDocument } from './actions'
import type { EditorOptions } from './options'
import type { BillingDocument, BillingKind, BillingLine, BillingRecipient } from '@/lib/types'

const input =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand/30 disabled:opacity-50'
const label = 'mb-1 block text-xs font-medium text-dim'

type LineDraft = { label: string; quantity: string; unit: string; vat_rate: number }

function toDraft(l: BillingLine): LineDraft {
  return {
    label: l.label,
    quantity: String(l.quantity).replace('.', ','),
    unit: (l.unit_price_cents / 100).toFixed(2).replace('.', ','),
    vat_rate: l.vat_rate,
  }
}

function num(v: string): number {
  const n = Number(v.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function toLine(d: LineDraft): BillingLine {
  return { label: d.label, quantity: num(d.quantity), unit_price_cents: Math.round(num(d.unit) * 100), vat_rate: d.vat_rate }
}

const EMPTY_LINE: LineDraft = { label: '', quantity: '1', unit: '', vat_rate: 0 }

/**
 * Éditeur d'un brouillon de devis / facture. Le destinataire se pré-remplit
 * depuis la société et le contact choisis (SIRET, adresse, TVA), et reste
 * modifiable. « Émettre » attribue le numéro et fige le document.
 */
export default function DocumentEditor({
  kind,
  doc,
  options,
  defaults,
}: {
  kind: BillingKind
  doc: BillingDocument | null
  options: EditorOptions
  defaults: { paymentTerms: string; projectId?: string; companyId?: string; clientId?: string }
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [id, setId] = useState(doc?.id ?? null)
  const [title, setTitle] = useState(doc?.title ?? '')
  const [companyId, setCompanyId] = useState(doc?.company_id ?? defaults.companyId ?? '')
  const [clientId, setClientId] = useState(doc?.client_id ?? defaults.clientId ?? '')
  const [projectId, setProjectId] = useState(doc?.project_id ?? defaults.projectId ?? '')
  const [recipient, setRecipient] = useState<BillingRecipient>(doc?.recipient ?? { name: '', country: 'France' })
  const [lines, setLines] = useState<LineDraft[]>(doc?.lines?.length ? doc.lines.map(toDraft) : [{ ...EMPTY_LINE }])
  const [serviceDate, setServiceDate] = useState(doc?.service_date ?? '')
  const [paymentTerms, setPaymentTerms] = useState(doc?.payment_terms ?? '')
  const [notes, setNotes] = useState(doc?.notes ?? '')
  const [confirmIssue, setConfirmIssue] = useState(false)

  const kindLabel = KIND_LABEL[kind]
  const totals = useMemo(() => computeTotals(lines.map(toLine)), [lines])
  const contacts = companyId ? options.clients.filter((c) => c.company_id === companyId) : options.clients

  async function refill(next: { companyId: string; clientId: string }) {
    if (!next.companyId && !next.clientId) return
    const res = await prefillRecipient(next.companyId || null, next.clientId || null).catch(() => null)
    if (res?.success) setRecipient(res.recipient)
  }

  function onCompany(value: string) {
    setCompanyId(value)
    const keepClient = options.clients.find((c) => c.id === clientId)?.company_id === value ? clientId : ''
    setClientId(keepClient)
    void refill({ companyId: value, clientId: keepClient })
  }

  function onClient(value: string) {
    setClientId(value)
    const c = options.clients.find((x) => x.id === value)
    const company = companyId || c?.company_id || ''
    if (!companyId && c?.company_id) setCompanyId(c.company_id)
    void refill({ companyId: company, clientId: value })
  }

  function onProject(value: string) {
    setProjectId(value)
    const p = options.projects.find((x) => x.id === value)
    if (p?.client_id && !clientId) onClient(p.client_id)
  }

  function setLine(i: number, patch: Partial<LineDraft>) {
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  }

  const setR = (key: keyof BillingRecipient) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setRecipient((r) => ({ ...r, [key]: e.target.value }))

  async function save(): Promise<string | null> {
    const res = await saveBillingDocument({
      id: id ?? undefined,
      kind,
      title,
      company_id: companyId || null,
      client_id: clientId || null,
      project_id: projectId || null,
      recipient,
      lines: lines.map(toLine),
      service_date: serviceDate || null,
      payment_terms: paymentTerms || null,
      terms: null,
      notes: notes || null,
    }).catch(() => ({ success: false as const, error: 'Le serveur n’a pas répondu' }))
    if (!res.success) {
      toast.error(res.error)
      return null
    }
    if (!id) {
      setId(res.id)
      router.replace(`/billing/${res.id}`)
    }
    return res.id
  }

  function onSave() {
    startTransition(async () => {
      if (await save()) toast.success('Brouillon enregistré')
    })
  }

  function onPreview() {
    startTransition(async () => {
      const saved = await save()
      if (saved) window.open(`/api/billing/${saved}/pdf`, '_blank', 'noopener')
    })
  }

  function onIssue() {
    startTransition(async () => {
      const saved = await save()
      if (!saved) return
      const res = await issueBillingDocument(saved).catch(() => ({ success: false as const, error: 'Le serveur n’a pas répondu' }))
      if (!res.success) {
        toast.error(res.error)
        setConfirmIssue(false)
        return
      }
      toast.success(`${kindLabel} ${res.number} émis${kind === 'invoice' ? 'e' : ''}`)
      router.refresh()
    })
  }

  function onDelete() {
    if (!id) return router.push('/billing')
    startTransition(async () => {
      const res = await deleteDraft(id)
      if (!res.success) {
        toast.error(res.error)
        return
      }
      router.push('/billing')
    })
  }

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <Link href={`/billing?kind=${kind}`} className="mb-3 inline-flex items-center gap-1.5 text-sm text-faint hover:text-ink">
          <ChevronLeft className="h-4 w-4" /> Devis & factures
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="mono-label text-faint">{kindLabel} · brouillon</p>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'quote' ? 'Objet du devis (ex. Vidéo de lancement)' : 'Objet de la facture'}
              className="mt-1 w-full min-w-[280px] bg-transparent text-2xl font-semibold text-ink outline-none placeholder:text-faint"
            />
          </div>
          <p className="text-xs text-faint">Le numéro est attribué à l’émission.</p>
        </div>
      </div>

      {/* Destinataire */}
      <section className="surface space-y-3 p-5">
        <h2 className="text-sm font-semibold text-ink">Destinataire</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label}>Société</label>
            <select value={companyId} onChange={(e) => onCompany(e.target.value)} className={input}>
              <option value="">Aucune</option>
              {options.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Contact</label>
            <select value={clientId} onChange={(e) => onClient(e.target.value)} className={input}>
              <option value="">Aucun</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Projet</label>
            <select value={projectId} onChange={(e) => onProject(e.target.value)} className={input}>
              <option value="">Aucun</option>
              {options.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-2 rounded-lg bg-surface-2 p-3 sm:grid-cols-2">
          <input value={recipient.name ?? ''} onChange={setR('name')} placeholder="Nom / raison sociale *" className={input} />
          <input value={recipient.contact_name ?? ''} onChange={setR('contact_name')} placeholder="À l’attention de" className={input} />
          <input value={recipient.address ?? ''} onChange={setR('address')} placeholder="Adresse" className={`${input} sm:col-span-2`} />
          <input value={recipient.postal_code ?? ''} onChange={setR('postal_code')} placeholder="Code postal" className={input} />
          <input value={recipient.city ?? ''} onChange={setR('city')} placeholder="Ville" className={input} />
          <input value={recipient.siret ?? ''} onChange={setR('siret')} placeholder="SIRET" className={`${input} font-mono`} />
          <input value={recipient.vat_number ?? ''} onChange={setR('vat_number')} placeholder="N° TVA intra" className={`${input} font-mono`} />
        </div>
        <p className="text-xs text-faint">
          Rempli depuis la fiche société (complétez son SIRET pour tout récupérer). Modifiable ici, figé à l’émission.
        </p>
      </section>

      {/* Lignes */}
      <section className="surface p-5">
        <h2 className="mb-3 text-sm font-semibold text-ink">Prestations</h2>
        <div className="hidden grid-cols-[1fr_70px_110px_80px_100px_32px] gap-2 px-1 pb-1 text-xs text-faint sm:grid">
          <span>Libellé</span>
          <span className="text-right">Qté</span>
          <span className="text-right">Prix unit. HT</span>
          <span className="text-right">TVA</span>
          <span className="text-right">Total HT</span>
          <span />
        </div>
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1fr_70px_110px_80px_100px_32px] sm:border-0 sm:p-0">
              <input value={l.label} onChange={(e) => setLine(i, { label: e.target.value })} placeholder="Prestation" className={`${input} col-span-2 sm:col-span-1`} />
              <input value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} inputMode="decimal" className={`${input} text-right`} />
              <input value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} inputMode="decimal" placeholder="0,00" className={`${input} text-right`} />
              <select value={l.vat_rate} onChange={(e) => setLine(i, { vat_rate: Number(e.target.value) })} className={`${input} text-right`}>
                {[0, 5.5, 10, 20].map((r) => (
                  <option key={r} value={r}>
                    {String(r).replace('.', ',')} %
                  </option>
                ))}
              </select>
              <p className="tnum self-center text-right text-sm text-ink">{formatCents(lineHtCents(toLine(l)))}</p>
              <button
                type="button"
                onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, k) => k !== i) : [{ ...EMPTY_LINE }]))}
                aria-label="Retirer la ligne"
                className="justify-self-end text-faint hover:text-late"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setLines((ls) => [...ls, { ...EMPTY_LINE }])} className="btn-ghost mt-2 min-h-[32px] text-[12.5px]">
          <Plus className="h-3.5 w-3.5" /> Ligne
        </button>

        <div className="mt-4 ml-auto w-full max-w-[260px] space-y-1 text-sm">
          <div className="flex justify-between text-dim">
            <span>Total HT</span>
            <span className="tnum">{formatCents(totals.ht)}</span>
          </div>
          <div className="flex justify-between text-dim">
            <span>TVA</span>
            <span className="tnum">{formatCents(totals.vat)}</span>
          </div>
          <div className="flex justify-between border-t border-line pt-1.5 font-semibold text-ink">
            <span>{kind === 'quote' ? 'Total TTC' : 'Net à payer'}</span>
            <span className="tnum text-brand-text">{formatCents(totals.ttc)}</span>
          </div>
        </div>
      </section>

      {/* Conditions */}
      <section className="surface grid gap-3 p-5 sm:grid-cols-2">
        {kind === 'invoice' && (
          <div>
            <label className={label}>Date ou période de la prestation</label>
            <input value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} placeholder="ex. Décembre 2026" className={input} />
          </div>
        )}
        <div className={kind === 'invoice' ? '' : 'sm:col-span-2'}>
          <label className={label}>Échéance de paiement</label>
          <input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder={defaults.paymentTerms} className={input} />
        </div>
        <div className="sm:col-span-2">
          <label className={label}>Note (facultatif)</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${input} resize-none`} />
        </div>
        <p className="text-xs text-faint sm:col-span-2">
          Mentions légales ajoutées automatiquement depuis les réglages (TVA non applicable, pénalités de retard, IBAN…).
        </p>
      </section>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onSave} disabled={isPending} className="btn-secondary">
          {isPending && <Loader2 className="h-4 w-4 animate-spin" />} Enregistrer le brouillon
        </button>
        <button type="button" onClick={onPreview} disabled={isPending} className="btn-ghost">
          <Eye className="h-4 w-4" /> Aperçu PDF
        </button>
        <span className="flex-1" />
        <button type="button" onClick={onDelete} disabled={isPending} className="btn-ghost hover:!text-late">
          <Trash2 className="h-4 w-4" /> Supprimer
        </button>
        {confirmIssue ? (
          <span className="flex items-center gap-2">
            <span className="text-xs text-dim">
              {kind === 'invoice' ? 'Une facture émise ne se modifie plus.' : 'Le devis reçoit son numéro.'}
            </span>
            <button type="button" onClick={onIssue} disabled={isPending} className="btn-brand">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Confirmer
            </button>
            <button type="button" onClick={() => setConfirmIssue(false)} className="btn-ghost">
              Annuler
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmIssue(true)} disabled={isPending} className="btn-brand">
            <Send className="h-4 w-4" /> Émettre {kind === 'quote' ? 'le devis' : 'la facture'}
          </button>
        )}
      </div>
    </div>
  )
}
