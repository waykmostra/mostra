import 'server-only'
import type { createClient } from '@/lib/supabase/server'

type Sb = ReturnType<typeof createClient>

export interface EditorOptions {
  companies: { id: string; name: string }[]
  clients: { id: string; name: string; company_id: string | null }[]
  projects: { id: string; name: string; client_id: string | null }[]
}

/** Sociétés, contacts et projets proposés dans l'éditeur de devis / factures. */
export async function loadEditorOptions(supabase: Sb): Promise<EditorOptions> {
  const [{ data: companies }, { data: clients }, { data: projects }] = await Promise.all([
    supabase.from('companies').select('id, name').order('name', { ascending: true }),
    supabase.from('clients').select('id, contact_name, company_id').order('contact_name', { ascending: true }),
    supabase.from('projects').select('id, name, client_id').neq('status', 'archived').order('updated_at', { ascending: false }),
  ])
  return {
    companies: (companies as EditorOptions['companies'] | null) ?? [],
    clients: ((clients as { id: string; contact_name: string; company_id: string | null }[] | null) ?? []).map((c) => ({
      id: c.id,
      name: c.contact_name,
      company_id: c.company_id,
    })),
    projects: (projects as EditorOptions['projects'] | null) ?? [],
  }
}
