import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import Breadcrumb from '@/components/shared/Breadcrumb'
import ProjectDocuments from '@/components/project/ProjectDocuments'
import { Download, FileText } from 'lucide-react'
import PayButton from '@/components/payments/PayButton'
import { formatCents, formatDateFr, STATUS_LABEL, STATUS_TONE } from '@/lib/billing/compute'
import type { BillingDocument, Project } from '@/lib/types'

type PortalDoc = Pick<BillingDocument, 'id' | 'kind' | 'number' | 'status' | 'title' | 'issue_date' | 'total_ttc_cents'> & {
  payment: { pay_token: string; status: string } | null
}

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Vos documents — MOSTRA' }

export default async function ClientDocumentsPage({ params }: { params: { token: string } }) {
  const admin = createAdminClient()

  const { data: rawProject } = await admin
    .from('projects')
    .select('id, name')
    .eq('share_token', params.token)
    .maybeSingle()

  const project = rawProject as Pick<Project, 'id' | 'name'> | null
  if (!project) notFound()

  // Devis et factures émis du projet (jamais les brouillons ni les annulés).
  const { data: rawDocs } = await admin
    .from('billing_documents')
    .select('id, kind, number, status, title, issue_date, total_ttc_cents, payment:payment_requests(pay_token, status)')
    .eq('project_id', project.id)
    .not('number', 'is', null)
    .neq('status', 'canceled')
    .order('issue_date', { ascending: false })
  const docs = (rawDocs as unknown as PortalDoc[] | null) ?? []

  return (
    <div className="max-w-[1000px] space-y-6">
      <div>
        <Breadcrumb
          items={[
            { label: project.name, href: `/client/${params.token}` },
            { label: 'Vos documents' },
          ]}
        />
        <h1 className="mt-3 text-[1.75rem] leading-tight text-ink">Vos documents</h1>
        <p className="mt-1.5 max-w-[64ch] text-[14px] leading-relaxed text-dim">
          Le devis et les factures du projet. Les livrables se trouvent dans chaque étape.
        </p>
      </div>

      {docs.length > 0 && (
        <section>
          <h2 className="mono-label mb-3 text-faint">Devis et factures</h2>
          <div className="surface divide-y divide-line">
            {docs.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <FileText className="h-[18px] w-[18px] flex-shrink-0 text-faint" strokeWidth={1.75} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-ink">
                    {d.kind === 'quote' ? 'Devis' : 'Facture'} {d.number}
                  </p>
                  <p className="text-[12.5px] text-faint">
                    {[d.title, formatDateFr(d.issue_date)].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <p className="tnum text-[14px] text-ink">{formatCents(d.total_ttc_cents)}</p>
                <span className={`mono-label inline-flex rounded-full px-2.5 py-1 ${STATUS_TONE[d.status]}`}>
                  {STATUS_LABEL[d.status]}
                </span>
                <a
                  href={`/api/billing/${d.id}/pdf?t=${encodeURIComponent(params.token)}&download=1`}
                  className="btn-ghost min-h-[34px] px-2.5 text-[12.5px]"
                >
                  <Download className="h-4 w-4" /> PDF
                </a>
                {d.kind === 'invoice' && d.status === 'issued' && d.payment?.status === 'open' && (
                  <PayButton payToken={d.payment.pay_token} returnTo="portal" label="Payer" className="btn-brand min-h-[34px]" />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <ProjectDocuments projectId={project.id} billingOnly />
    </div>
  )
}
