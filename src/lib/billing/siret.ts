import 'server-only'

/**
 * Recherche d'une entreprise par SIRET (ou SIREN) dans l'Annuaire des
 * entreprises de l'État (recherche-entreprises.api.gouv.fr, données INSEE).
 * Gratuit, sans clé. Le n° de TVA intracommunautaire est calculé à partir du
 * SIREN (clé = (12 + 3 × (SIREN mod 97)) mod 97), sauf pour les associations
 * et organismes non assujettis.
 */

export interface CompanyLookup {
  siret: string
  siren: string
  legal_name: string
  legal_form: string | null
  naf_code: string | null
  vat_number: string | null
  address: string | null
  postal_code: string | null
  city: string | null
  country: string
  active: boolean
  /** Entreprise en diffusion restreinte : nom et adresse à saisir à la main. */
  restricted: boolean
}

// Formes juridiques courantes (nomenclature INSEE « catégories juridiques »).
const LEGAL_FORMS: Record<string, string> = {
  '1000': 'Entrepreneur individuel',
  '5202': 'SNC',
  '5410': 'SARL',
  '5498': 'EURL',
  '5499': 'SARL',
  '5505': 'SA',
  '5599': 'SA',
  '5710': 'SAS',
  '5720': 'SASU',
  '6540': 'SCI',
  '9220': 'Association déclarée',
}

export function normalizeSiret(raw: string): string {
  return raw.replace(/\s|\./g, '')
}

/** Contrôle de Luhn (SIRET 14 chiffres, SIREN 9 chiffres). La Poste fait exception. */
export function isValidSiretOrSiren(value: string): boolean {
  if (!/^(\d{9}|\d{14})$/.test(value)) return false
  if (value.startsWith('356000000')) return true
  let sum = 0
  for (let i = 0; i < value.length; i++) {
    let d = Number(value[value.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

export function vatNumberFromSiren(siren: string): string {
  const key = (12 + 3 * (Number(siren) % 97)) % 97
  return `FR${String(key).padStart(2, '0')}${siren}`
}

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase())
    .replace(/\b(De|Du|Des|La|Le|Les|Et|Sur|Sous|En|Aux?)\b/g, (w) => w.toLowerCase())
}

interface ApiEtablissement {
  siret?: string
  adresse?: string | null
  numero_voie?: string | null
  indice_repetition?: string | null
  type_voie?: string | null
  libelle_voie?: string | null
  complement_adresse?: string | null
  code_postal?: string | null
  libelle_commune?: string | null
  etat_administratif?: string
}

export async function lookupCompany(query: string): Promise<CompanyLookup | { error: string }> {
  const id = normalizeSiret(query)
  if (!isValidSiretOrSiren(id)) return { error: 'SIRET invalide (14 chiffres) ou SIREN invalide (9 chiffres).' }

  let data: { results?: Array<Record<string, unknown>> }
  try {
    const res = await fetch(
      `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(id)}&per_page=1`,
      { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(10_000) },
    )
    if (res.status === 429) return { error: 'Annuaire saturé, réessayez dans quelques secondes.' }
    if (!res.ok) return { error: `Annuaire indisponible (${res.status}).` }
    data = await res.json()
  } catch {
    return { error: 'Annuaire injoignable. Réessayez plus tard.' }
  }

  const r = data.results?.[0]
  if (!r || (r.siren as string) !== id.slice(0, 9)) return { error: 'Aucune entreprise trouvée pour ce numéro.' }

  const siege = (r.siege ?? {}) as ApiEtablissement
  const matching = ((r.matching_etablissements ?? []) as ApiEtablissement[]).find((e) => e.siret === id)
  // SIRET donné → cet établissement ; SIREN seul → le siège.
  const etab = id.length === 14 ? matching ?? (siege.siret === id ? siege : null) : siege
  if (!etab) return { error: 'Établissement introuvable pour ce SIRET.' }

  const legalCode = (r.nature_juridique as string | undefined) ?? null
  const hidden = (v: unknown) => typeof v === 'string' && v.includes('NON-DIFFUSIBLE')
  const street = [etab.numero_voie, etab.indice_repetition, etab.type_voie, etab.libelle_voie]
    .filter((v) => v && !hidden(v))
    .join(' ')
  let address = [street ? titleCase(street) : null, etab.complement_adresse && !hidden(etab.complement_adresse) ? titleCase(etab.complement_adresse) : null]
    .filter(Boolean)
    .join(', ')
  // Établissement trouvé par SIRET : l'annuaire donne l'adresse d'un bloc
  // (« 24 QUAI DE RIVE NEUVE 13007 MARSEILLE ») ; on retire code postal et ville.
  if (!address && etab.adresse && !hidden(etab.adresse)) {
    let a = etab.adresse
    if (etab.code_postal) a = a.split(` ${etab.code_postal} `)[0]
    address = titleCase(a.trim())
  }
  const restricted = hidden(r.nom_raison_sociale) || hidden(r.nom_complet) || hidden(etab.code_postal)

  const siren = r.siren as string
  // Associations et organismes publics (catégories 7xxx, 9xxx) : en général pas de TVA.
  const vatApplicable = !legalCode || !/^[79]/.test(legalCode)

  return {
    siret: etab.siret ?? id,
    siren,
    legal_name: restricted ? '' : ((r.nom_raison_sociale as string | null) || (r.nom_complet as string)).trim(),
    legal_form: legalCode ? LEGAL_FORMS[legalCode] ?? `Catégorie ${legalCode}` : null,
    naf_code: (r.activite_principale as string | null) ?? null,
    vat_number: vatApplicable ? vatNumberFromSiren(siren) : null,
    address: address || null,
    postal_code: etab.code_postal && !hidden(etab.code_postal) ? etab.code_postal : null,
    city: etab.libelle_commune ? titleCase(etab.libelle_commune) : null,
    country: 'France',
    active: (etab.etat_administratif ?? r.etat_administratif) === 'A',
    restricted,
  }
}
