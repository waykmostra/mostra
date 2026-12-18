import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/types/database'

// Service role — contourne le RLS
// N'utiliser que dans les Server Actions / Route Handlers côté serveur
export function createAdminClient() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY manquante')
  }

  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      // Jamais de cache de données Next sur le service role : sinon une route
      // peut resservir une ligne lue avant une migration ou un changement.
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }),
      },
    }
  )
}
