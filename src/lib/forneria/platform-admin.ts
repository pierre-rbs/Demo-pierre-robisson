import "server-only";
/**
 * Forneria — admin plateforme (fondateur). Désigné par PLATFORM_ADMIN_EMAILS
 * (emails séparés par des virgules). Le flag lève la limite « 1 pizzeria par
 * compte » (sites de démo), affiche le switcher et autorise le transfert à un
 * client. L'accès aux données passe par RLS : la table platform_admin (miroir
 * en base de l'env var, synchronisée ci-dessous) donne à chaque admin lecture
 * et écriture sur TOUTES les pizzerias — démos comme clientes.
 *
 * VUE PIZZAIOLO — l'admin peut se déguiser en tenant le temps d'une capture
 * d'écran (cookie ci-dessous). Le déguisement est PUREMENT COSMÉTIQUE : il
 * n'agit que sur isPlatformAdmin(), la version async consommée par les pages
 * RSC. isPlatformAdminEmail() continue de dire vrai, sans quoi
 * getActivePizzeriaRow() filtrerait sur owner_id et une démo orpheline
 * (bella-napoli, owner NULL) deviendrait introuvable → /onboarding. Les droits
 * réels (RLS via platform_admin, gates des server actions) sont inchangés.
 */
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { CONTACT_EMAIL } from "./marketing";

/** Vue « en tant que pizzaiolo » : "1" = déguisement actif. */
export const VIEW_AS_OWNER_COOKIE = "forneria_view_as_owner";

function adminEmails(): Set<string> {
  return new Set(
    (process.env.PLATFORM_ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isPlatformAdminEmail(email: string | null | undefined): boolean {
  return !!email && adminEmails().has(email.trim().toLowerCase());
}

/**
 * Destinataire des emails INTERNES (demande de site sur-mesure) : le premier
 * admin plateforme déclaré. Repli sur l'adresse de contact de la landing — une
 * notification interne qui ne part pas parce que l'env var manque est une
 * notification perdue en silence.
 */
export function platformInbox(): string {
  const first = (process.env.PLATFORM_ADMIN_EMAILS || "").split(",")[0]?.trim();
  return first || CONTACT_EMAIL;
}

/**
 * Cookie de déguisement posé (sans vérifier que le compte est admin — un
 * cookie chez un tenant ne lui retire rien : isPlatformAdmin() teste d'abord
 * l'email, et un non-admin est déjà à false).
 */
export async function isViewingAsOwner(): Promise<boolean> {
  return (await cookies()).get(VIEW_AS_OWNER_COOKIE)?.value === "1";
}

/**
 * Statut admin RÉEL, que la vue pizzaiolo n'abaisse pas. À réserver aux
 * garde-fous qui doivent rester visibles même déguisé — aujourd'hui le seul
 * est le bandeau « tu es sur le site d'un client » du dashboard.
 */
export async function isPlatformAdminIgnoringView(): Promise<boolean> {
  const user = await getSessionUser();
  return isPlatformAdminEmail(user?.email);
}

/**
 * Statut admin tel que l'INTERFACE doit le voir : faux pendant une vue
 * pizzaiolo. Seul point de bascule du déguisement — les 9 pages RSC et
 * actions/google-photos.ts passent toutes par ici, et rien d'autre.
 */
export async function isPlatformAdmin(): Promise<boolean> {
  if (!(await isPlatformAdminIgnoringView())) return false;
  return !(await isViewingAsOwner());
}

/**
 * Synchronise platform_admin (le miroir en base de PLATFORM_ADMIN_EMAILS) à
 * l'ouverture du dashboard, AVANT toute lecture : les policies RLS admin
 * (owns_pizzeria, pizzeria_select/update) lisent cette table. Réconciliation
 * complète à chaque passage d'un admin : upsert de sa propre ligne + purge des
 * lignes dont l'email n'est plus dans l'env (révocation effective dès la
 * visite suivante de n'importe quel admin). Un compte retiré de l'env perd
 * aussi sa ligne à sa propre visite.
 */
export async function syncPlatformAdminAccess(): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;
  try {
    const service = createServiceClient();
    if (!isPlatformAdminEmail(user.email)) {
      await service.from("platform_admin").delete().eq("user_id", user.id);
      return;
    }
    const { error } = await service.from("platform_admin").upsert({ user_id: user.id });
    if (error) {
      console.warn(`[platform-admin] sync de l'accès admin impossible : ${error.message}`);
      return;
    }
    // Purge des admins révoqués (la table fait 1-2 lignes, tout se lit d'un coup).
    const { data: rows } = await service.from("platform_admin").select("user_id");
    const ids = (rows ?? []).map((r) => r.user_id).filter((id) => id !== user.id);
    if (ids.length === 0) return;
    const { data: profiles } = await service.from("profiles").select("id, email").in("id", ids);
    const revoked = (profiles ?? []).filter((p) => !isPlatformAdminEmail(p.email)).map((p) => p.id);
    if (revoked.length > 0) await service.from("platform_admin").delete().in("user_id", revoked);
  } catch (e) {
    // Best-effort : la sync ne doit jamais casser le dashboard.
    console.warn("[platform-admin] sync de l'accès admin échouée", e);
  }
}
