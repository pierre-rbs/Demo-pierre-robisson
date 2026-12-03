import "server-only";
/**
 * Forneria — résolution de la pizzeria « active » du compte connecté.
 * Un compte normal possède une seule pizzeria ; l'admin plateforme peut en
 * posséder plusieurs (sites de démo) et bascule via un cookie httpOnly. Depuis
 * les comptes collaborateurs, un compte peut aussi être rattaché à un ou
 * plusieurs établissements sans les posséder (table pizzeria_member).
 * Point unique consommé par getOwnedPizzeria() et getOwnerContext() pour que
 * dashboard et server actions voient toujours la même pizzeria — et les mêmes
 * droits dessus.
 */
import { cookies } from "next/headers";
import { createClient, getSessionUser } from "@/lib/supabase/server";
import { isPlatformAdminEmail } from "@/lib/forneria/platform-admin";
import { getMembership, listMemberPizzeriaIds, type Membership } from "@/lib/forneria/staff";
import type { Database } from "@/types/supabase";

export const ACTIVE_PIZZERIA_COOKIE = "forneria_active_pizzeria";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pose le cookie de pizzeria active — à appeler depuis une server action uniquement. */
export async function setActivePizzeriaCookie(pizzeriaId: string): Promise<void> {
  (await cookies()).set(ACTIVE_PIZZERIA_COOKIE, pizzeriaId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

type PizzeriaRow = Database["public"]["Tables"]["pizzeria"]["Row"];

export type ActivePizzeria = { userId: string; row: PizzeriaRow; membership: Membership };

/**
 * Pizzeria active du user connecté : honore le cookie si la pizzeria désignée
 * lui est encore accessible (cookie d'un autre compte, pizzeria transférée ou
 * collaborateur retiré → fallback), sinon sa pizzeria, sinon le premier
 * établissement où il est salarié. L'admin plateforme peut activer N'IMPORTE
 * QUEL site (démo ou client, dépannage) — RLS le lui montre via platform_admin.
 * Pas de suppression du cookie périmé ici — cookies() est en lecture seule
 * dans un Server Component.
 */
export async function getActivePizzeriaRow(): Promise<ActivePizzeria | null> {
  const supabase = await createClient();
  const user = await getSessionUser();
  if (!user) return null;
  const admin = isPlatformAdminEmail(user.email);

  const resolve = async (row: PizzeriaRow): Promise<ActivePizzeria | null> => {
    const membership = await getMembership(row.id, row.owner_id);
    return membership ? { userId: user.id, row, membership } : null;
  };

  const cookieId = (await cookies()).get(ACTIVE_PIZZERIA_COOKIE)?.value;
  if (cookieId && UUID_RE.test(cookieId)) {
    const { data } = await supabase.from("pizzeria").select("*").eq("id", cookieId).maybeSingle();
    // La policy select expose toutes les vitrines publiées : c'est ici, et pas
    // dans la requête, qu'on refuse un cookie forgé vers le site d'un autre.
    // L'admin, lui, a le droit d'activer n'importe quel site (dépannage).
    if (data && (admin || data.owner_id === user.id || (await listMemberPizzeriaIds()).includes(data.id))) {
      const active = await resolve(data);
      if (active) return active;
    }
  }

  const { data } = await supabase
    .from("pizzeria")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (data) {
    const active = await resolve(data);
    if (active) return active;
  }

  // Collaborateur : aucun site à lui, mais un ou plusieurs où il travaille.
  const memberIds = await listMemberPizzeriaIds();
  if (memberIds.length > 0) {
    const { data: member } = await supabase
      .from("pizzeria")
      .select("*")
      .in("id", memberIds)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (member) {
      const active = await resolve(member);
      if (active) return active;
    }
  }

  // Admin frais sans site à lui (env local surtout : les démos seedées sont
  // orphelines) : première démo publiée plutôt qu'un redirect /onboarding.
  if (admin) {
    const { data: demo } = await supabase
      .from("pizzeria")
      .select("*")
      .eq("is_demo", true)
      .eq("published", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (demo) {
      const active = await resolve(demo);
      if (active) return active;
    }
  }
  return null;
}
