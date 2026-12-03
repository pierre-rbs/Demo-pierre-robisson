import { createServerClient } from '@supabase/ssr'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { type Database } from '@/types/supabase'

export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  )
}

/**
 * L'utilisateur de la requête en cours, mémoïsé par `cache()` de React.
 *
 * `auth.getUser()` n'est pas une lecture locale du cookie : le SDK appelle
 * l'API auth Supabase pour valider le JWT, soit un aller-retour réseau à
 * chaque appel. Le layout du dashboard en enchaînait huit par chargement —
 * sync admin, réclamation d'invite, transfert de fonds, pizzeria active,
 * switcher, statut admin (deux fois), puis la page elle-même — pour la même
 * réponse à la même question.
 *
 * `cache()` mémoïse à l'échelle d'UNE requête : le premier appelant paie
 * l'aller-retour, les suivants lisent le résultat en mémoire. Rien n'est
 * partagé entre deux visiteurs ni entre deux requêtes, donc une révocation de
 * session est vue dès la requête suivante — et le middleware, qui rafraîchit
 * la session dans son propre contexte, garde son appel à lui.
 */
export const getSessionUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
})
