import 'server-only'
import type { createClient } from '@/lib/supabase/server'
import { getAllClients } from '@/lib/supabase/queries'

type Sb = ReturnType<typeof createClient>

export interface ProjectChoice {
  id: string
  name: string
  client_id: string | null
}

export interface ClientChoice {
  id: string
  label: string
  email: string | null
}

/** Projets (hors archivés) et clients proposés pour rattacher un paiement. */
export async function loadAttachOptions(supabase: Sb): Promise<{ projects: ProjectChoice[]; clients: ClientChoice[] }> {
  const [{ data: rawProjects }, clients] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, client_id')
      .neq('status', 'archived')
      .order('updated_at', { ascending: false }),
    getAllClients(supabase),
  ])
  return {
    projects: (rawProjects as ProjectChoice[] | null) ?? [],
    clients: clients.map((c) => ({
      id: c.id,
      label: c.companyName ? `${c.contactName} · ${c.companyName}` : c.contactName,
      email: c.email,
    })),
  }
}
