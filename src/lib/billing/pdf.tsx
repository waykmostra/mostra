import 'server-only'
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import React from 'react'
import { Document, Link, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { formatCents, formatDateFr, lineHtCents } from './compute'
import type { BillingDocument, BillingIssuer, BillingRecipient } from '@/lib/types'

/**
 * PDF des devis et factures — DA Mostra, sobre : noir et blanc, un seul
 * accent vert (numéro, total), hiérarchie nette. Helvetica intégrée : rien à
 * télécharger au rendu.
 */

const INK = '#111312'
const DIM = '#5B605D'
const FAINT = '#8D928F'
const LINE = '#E3E5E1'
const SOFT = '#F5F6F4'
const GREEN = '#00B85C'

const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 30, paddingHorizontal: 44, fontFamily: 'Helvetica', fontSize: 9.5, color: INK, lineHeight: 1.45 },
  row: { flexDirection: 'row' },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  brand: { fontFamily: 'Helvetica-Bold', fontSize: 13, letterSpacing: 0.2, lineHeight: 1.3, marginBottom: 2 },
  brandDot: { color: GREEN },
  muted: { color: DIM },
  faint: { color: FAINT },
  small: { fontSize: 8 },
  label: { fontSize: 7.5, color: FAINT, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 3 },
  bold: { fontFamily: 'Helvetica-Bold' },
  recipientBox: { width: 230, padding: 12, backgroundColor: SOFT, borderRadius: 6 },
  titleBlock: { marginTop: 34, marginBottom: 18, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: LINE },
  docType: { fontSize: 9, color: FAINT, textTransform: 'uppercase', letterSpacing: 1.2 },
  docNumber: { fontFamily: 'Helvetica-Bold', fontSize: 22, color: INK, marginTop: 2, lineHeight: 1.2 },
  docTitle: { fontSize: 11, color: DIM, marginTop: 4, lineHeight: 1.35 },
  metaCell: { marginLeft: 22, alignItems: 'flex-end' },
  metaValue: { fontFamily: 'Helvetica-Bold', fontSize: 10 },
  tableHead: { flexDirection: 'row', backgroundColor: INK, color: '#FFFFFF', borderRadius: 4, paddingVertical: 7, paddingHorizontal: 10 },
  th: { fontFamily: 'Helvetica-Bold', fontSize: 8, color: '#FFFFFF', textTransform: 'uppercase', letterSpacing: 0.6 },
  tr: { flexDirection: 'row', paddingVertical: 9, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: LINE },
  cLabel: { flex: 1, paddingRight: 10 },
  cQty: { width: 50, textAlign: 'right' },
  cPrice: { width: 86, textAlign: 'right' },
  cVat: { width: 46, textAlign: 'right' },
  cTotal: { width: 86, textAlign: 'right' },
  totals: { width: 220 },
  totalLine: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  grand: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, paddingTop: 8, paddingHorizontal: 10, paddingBottom: 8, backgroundColor: SOFT, borderRadius: 6 },
  grandLabel: { fontFamily: 'Helvetica-Bold', fontSize: 11, lineHeight: 1.3 },
  grandValue: { fontFamily: 'Helvetica-Bold', fontSize: 13, color: GREEN, lineHeight: 1.3 },
  box: { borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 12 },
  payBox: { borderWidth: 1, borderColor: GREEN, borderRadius: 6, padding: 12, marginTop: 18 },
  terms: { marginTop: 22, fontSize: 7.5, color: FAINT, lineHeight: 1.5 },
  footer: { marginTop: 'auto', paddingTop: 10, borderTopWidth: 1, borderTopColor: LINE, fontSize: 7.5, color: FAINT },
})

function Lines({ text }: { text: (string | null | undefined)[] }) {
  return (
    <>
      {text.filter(Boolean).map((t, i) => (
        <Text key={i}>{t}</Text>
      ))}
    </>
  )
}

function cityLine(postal?: string | null, city?: string | null, country?: string | null) {
  const pc = [postal, city].filter(Boolean).join(' ')
  return [pc, country && country !== 'France' ? country : pc ? 'France' : null].filter(Boolean).join(', ')
}

function Issuer({ i }: { i: BillingIssuer }) {
  return (
    <View style={{ maxWidth: 250 }}>
      <Text style={s.brand}>
        {i.trade_name}
        <Text style={s.brandDot}>.</Text>
      </Text>
      {i.tagline && <Text style={[s.muted, { marginBottom: 6 }]}>{i.tagline}</Text>}
      <View style={[s.muted, { marginTop: i.tagline ? 0 : 6 }]}>
        <Lines text={[i.address, cityLine(i.postal_code, i.city, i.country)]} />
        <Lines text={[i.email, i.phone]} />
        {i.vat_number && <Text>TVA intra. {i.vat_number}</Text>}
      </View>
    </View>
  )
}

function Recipient({ r }: { r: BillingRecipient }) {
  const ids = [r.siret ? `SIRET ${r.siret}` : null, r.vat_number ? `TVA intra. ${r.vat_number}` : null].filter(Boolean)
  return (
    <View style={s.recipientBox}>
      <Text style={s.label}>Destinataire</Text>
      <Text style={[s.bold, { fontSize: 11 }]}>{r.name}</Text>
      {r.contact_name && <Text style={s.muted}>À l’attention de {r.contact_name}</Text>}
      <View style={[s.muted, { marginTop: 4 }]}>
        <Lines text={[r.address, cityLine(r.postal_code, r.city, r.country)]} />
      </View>
      {ids.length > 0 && (
        <View style={{ marginTop: 5 }}>
          <Lines text={ids} />
        </View>
      )}
    </View>
  )
}

export interface PdfOptions {
  /** Lien de paiement en ligne (facture non réglée). */
  payUrl?: string | null
}

function BillingPdf({ doc, opts }: { doc: BillingDocument; opts: PdfOptions }) {
  const i = doc.issuer!
  const isQuote = doc.kind === 'quote'
  const typeLabel = isQuote ? 'Devis' : 'Facture'
  const number = doc.number ?? 'Brouillon'
  const showVat = doc.lines.some((l) => l.vat_rate > 0)
  const terms = [
    isQuote ? i.quote_terms : i.invoice_terms,
    doc.total_vat_cents === 0 ? i.vat_exemption_note : null,
    isQuote ? i.deposit_note : null,
    doc.terms,
    i.late_penalty_note,
  ].filter(Boolean) as string[]

  return (
    <Document title={`${typeLabel} ${number}`} author={i.trade_name} creator="Mostra App" producer="Mostra App">
      <Page size="A4" style={s.page}>
        {/* En-tête : qui facture, à qui */}
        <View style={s.between}>
          <Issuer i={i} />
          <Recipient r={doc.recipient} />
        </View>

        {/* Numéro, objet, dates */}
        <View style={[s.titleBlock, s.between, { alignItems: 'flex-end' }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.docType}>{typeLabel}</Text>
            <Text style={s.docNumber}>{number}</Text>
            {doc.title ? <Text style={s.docTitle}>{doc.title}</Text> : null}
          </View>
          <View style={s.row}>
            <View style={s.metaCell}>
              <Text style={s.label}>{isQuote ? 'Émis le' : 'Émise le'}</Text>
              <Text style={s.metaValue}>{formatDateFr(doc.issue_date)}</Text>
            </View>
            {isQuote ? (
              <View style={s.metaCell}>
                <Text style={s.label}>Valide jusqu’au</Text>
                <Text style={s.metaValue}>{formatDateFr(doc.valid_until)}</Text>
              </View>
            ) : doc.service_date ? (
              <View style={s.metaCell}>
                <Text style={s.label}>Prestation</Text>
                <Text style={s.metaValue}>{doc.service_date}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Lignes */}
        <View style={s.tableHead} fixed>
          <Text style={[s.th, s.cLabel]}>Libellé</Text>
          <Text style={[s.th, s.cQty]}>Qté</Text>
          <Text style={[s.th, s.cPrice]}>Prix unit. HT</Text>
          {showVat && <Text style={[s.th, s.cVat]}>TVA</Text>}
          <Text style={[s.th, s.cTotal]}>Total HT</Text>
        </View>
        {doc.lines.map((l, idx) => (
          <View key={idx} style={s.tr} wrap={false}>
            <Text style={s.cLabel}>{l.label}</Text>
            <Text style={s.cQty}>{String(l.quantity).replace('.', ',')}</Text>
            <Text style={s.cPrice}>{formatCents(l.unit_price_cents)}</Text>
            {showVat && <Text style={s.cVat}>{String(l.vat_rate).replace('.', ',')} %</Text>}
            <Text style={s.cTotal}>{formatCents(lineHtCents(l))}</Text>
          </View>
        ))}

        {/* Échéance + totaux */}
        <View style={[s.between, { marginTop: 16 }]} wrap={false}>
          <View style={{ width: 240 }}>
            <Text style={s.label}>Échéance de paiement</Text>
            <Text style={s.muted}>{doc.payment_terms || i.payment_terms}</Text>
          </View>
          <View style={s.totals}>
            <View style={s.totalLine}>
              <Text style={s.muted}>Total HT</Text>
              <Text>{formatCents(doc.total_ht_cents)}</Text>
            </View>
            <View style={s.totalLine}>
              <Text style={s.muted}>TVA</Text>
              <Text>{formatCents(doc.total_vat_cents)}</Text>
            </View>
            <View style={s.grand}>
              <Text style={s.grandLabel}>{isQuote ? 'Total TTC' : 'Net à payer'}</Text>
              <Text style={s.grandValue}>{formatCents(doc.total_ttc_cents)}</Text>
            </View>
          </View>
        </View>

        {/* Facture : paiement en ligne */}
        {!isQuote && opts.payUrl && (
          <View style={s.payBox} wrap={false}>
            <Text style={[s.bold, { fontSize: 10 }]}>Payer en ligne par carte</Text>
            <Link src={opts.payUrl} style={{ color: GREEN, marginTop: 2, textDecoration: 'none' }}>
              {opts.payUrl.replace(/^https?:\/\//, '')}
            </Link>
          </View>
        )}

        {/* Devis : bon pour accord */}
        {isQuote && (
          <View style={[s.row, { justifyContent: 'flex-end', marginTop: 22 }]} wrap={false}>
            <View style={[s.box, { width: 240, height: 92 }]}>
              <Text style={s.bold}>Bon pour accord</Text>
              <Text style={[s.muted, s.small]}>Date, nom et signature du client</Text>
            </View>
          </View>
        )}

        {/* Mentions */}
        <View style={s.terms} wrap={false}>
          <Text style={[s.bold, { color: DIM, marginBottom: 2 }]}>Conditions</Text>
          {terms.map((t, k) => (
            <Text key={k}>{t}</Text>
          ))}
          {doc.notes ? <Text style={{ marginTop: 4 }}>{doc.notes}</Text> : null}
        </View>

        {/* Pied : identité légale + règlement */}
        <View style={[s.footer, s.between]} wrap={false}>
          <View>
            <Text style={[s.bold, { color: DIM }]}>{i.trade_name}</Text>
            <Text>{i.owner_name}</Text>
            {i.siret && <Text>SIRET {i.siret}</Text>}
          </View>
          {(i.iban || i.bic) && (
            <View>
              <Text style={[s.bold, { color: DIM }]}>Règlement par virement</Text>
              {i.iban && <Text>IBAN {i.iban}</Text>}
              {i.bic && <Text>BIC {i.bic}</Text>}
            </View>
          )}
          <View style={{ alignItems: 'flex-end', justifyContent: 'flex-end' }}>
            <Text style={[s.bold, { color: INK }]}>
              {typeLabel} {number}
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  )
}

export async function renderBillingPdf(doc: BillingDocument, opts: PdfOptions = {}): Promise<Buffer> {
  return renderToBuffer(<BillingPdf doc={doc} opts={opts} />)
}
