"use server";
/**
 * Forneria — actions plateforme : bascule de pizzeria active (multi-pizzerias
 * de l'admin), vue « en tant que pizzaiolo », transfert d'une pizzeria de démo
 * au compte du client et suppression définitive d'une pizzeria.
 */
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { ACTIVE_PIZZERIA_COOKIE, getActivePizzeriaRow, setActivePizzeriaCookie } from "../active-pizzeria";
import { isPlatformAdminEmail, VIEW_AS_OWNER_COOKIE } from "../platform-admin";
import { markProspectWon, pendingInviteTrialMonths } from "../crm-won";
import { getOrCreateInvite } from "../prospect-invite";
import { sendEmail, prospectSignupEmail, prospectTransferredEmail } from "../integrations/email";
import { platformBaseUrl, publicBaseUrl } from "../public-url";
import { trialOfferFree } from "../subscription";
import { startTour } from "../onboarding-tour-server";
import { publicUrlToStoragePath } from "../integrations/menu-import";
import { PUBLIC_BUCKET, PRIVATE_BUCKET } from "../integrations/ai-image-generate";

export type PlatformActionResult = { ok: true } | { ok: false; error: string };

/**
 * Bascule la pizzeria active (cookie httpOnly). Pas de gate admin : la
 * vérification d'ownership suffit — un compte normal n'a qu'une pizzeria.
 * L'admin plateforme bascule vers n'importe quel site (démo ou client) :
 * RLS ne lui montre la ligne que s'il est bien dans platform_admin.
 */
export async function switchPizzeria(pizzeriaId: string): Promise<PlatformActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Non connecté." };
  const admin = isPlatformAdminEmail(user.email);

  let query = supabase.from("pizzeria").select("id").eq("id", pizzeriaId);
  if (!admin) query = query.eq("owner_id", user.id);
  const { data } = await query.maybeSingle();
  if (!data) return { ok: false, error: admin ? "Site introuvable." : "Cette pizzeria ne t'appartient pas." };

  await setActivePizzeriaCookie(pizzeriaId);
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

/**
 * Vue « en tant que pizzaiolo » : masque toute l'interface admin (onglets
 * réservés, badges violets, zones et bandeaux) le temps d'une capture d'écran.
 * Le déguisement est cosmétique — les droits RLS et les gates des server
 * actions ne bougent pas, l'admin reste lui-même.
 *
 * 8 h de durée de vie : une session de travail. Passé ce délai le mode retombe
 * seul, personne ne se retrouve déguisé des semaines plus tard sans le savoir.
 * Le cookie s'efface aussi à la déconnexion (DashShell), pour qu'il ne colle
 * pas au compte suivant sur la même machine.
 *
 * RÉSERVÉ AUX SITES DÉMO. Sur le site d'un client, le bandeau « toute
 * modification est réelle » ne doit jamais pouvoir s'éteindre — et de toute
 * façon les captures se font sur une démo. Une fois le mode actif, changer de
 * site est impossible (le switcher est vide et /dashboard/sites redirige) :
 * il faut d'abord revenir en admin, donc on ne peut pas entrer déguisé chez un
 * client par la bande.
 */
export async function setViewAsOwner(on: boolean): Promise<PlatformActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Non connecté." };

  const jar = await cookies();
  // La SORTIE n'exige rien : effacer un cookie cosmétique est sans effet de
  // bord, et personne ne doit pouvoir rester coincé dans la vue.
  if (!on) {
    jar.delete(VIEW_AS_OWNER_COOKIE);
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  }
  // Gate admin : sans effet chez un tenant (isPlatformAdmin teste l'email
  // d'abord), mais autant ne pas semer de cookie inutile.
  if (!isPlatformAdminEmail(user.email)) return { ok: false, error: "Non autorisé." };
  const active = await getActivePizzeriaRow();
  if (!active?.row.is_demo) return { ok: false, error: "Disponible seulement sur un site de démo." };
  jar.set(VIEW_AS_OWNER_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

const EMAIL_RE = /^\S+@\S+\.\S+$/;

export type TransferPizzeriaResult = { ok: true; mode: "transferred" | "invited" } | { ok: false; error: string };

/**
 * Transfère une pizzeria (démo) au compte d'un client, par email. Réservé à
 * l'admin plateforme. Le changement d'owner_id passe par le service role : la
 * policy pizzeria_update (WITH CHECK owner_id = auth.uid()) interdit au
 * propriétaire de donner sa ligne à un autre compte, et profiles n'est lisible
 * que par son propre user.
 *
 * Client déjà inscrit → transfert immédiat + email « ton site est à toi ».
 * Pas encore de compte → même chemin que le bandeau de la vitrine : l'email
 * est posé sur l'invitation pending (prospect_invite.prospect_email) et le
 * client reçoit l'email d'inscription ; le site lui revient à sa première
 * connexion (claimPendingInvitesByEmail, dashboard et /onboarding).
 */
export async function transferPizzeria(pizzeriaId: string, clientEmail: string): Promise<TransferPizzeriaResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isPlatformAdminEmail(user.email)) return { ok: false, error: "Non autorisé." };

  // Seuls les sites démo se transfèrent — jamais le site d'un client par
  // mégarde (l'admin voit désormais toutes les pizzerias, l'ownership ne
  // protège plus).
  const { data: site } = await supabase
    .from("pizzeria")
    .select("id, is_demo, name, slug, logo_url, custom_domain, domain_status")
    .eq("id", pizzeriaId)
    .maybeSingle();
  if (!site) return { ok: false, error: "Site introuvable." };
  if (!site.is_demo) return { ok: false, error: "Seuls les sites démo se transfèrent — marque-le démo d'abord." };

  const email = clientEmail.trim().toLowerCase();
  if (!email) return { ok: false, error: "Saisis l'email du client." };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Email invalide." };

  const service = createServiceClient();
  // profiles.email est posé à l'inscription (trigger handle_new_user) ; ilike
  // sans joker = égalité insensible à la casse.
  const { data: target } = await service.from("profiles").select("id").ilike("email", email).maybeSingle();

  if (!target) {
    // L'invitation garde l'offre réglée sur la carte CRM (ou en crée une).
    const invite = await getOrCreateInvite(pizzeriaId);
    if (!invite) return { ok: false, error: "L'invitation a échoué, réessaie." };
    const { error } = await service
      .from("prospect_invite")
      .update({ prospect_email: email, email_submitted_at: new Date().toISOString() })
      .eq("id", invite.id);
    if (error) return { ok: false, error: "L'invitation a échoué, réessaie." };
    await sendEmail({
      to: email,
      ...prospectSignupEmail({ pizzeriaName: site.name, logoUrl: site.logo_url, signupUrl: `${platformBaseUrl()}/signup`, offer: trialOfferFree(invite.trialMonths) }),
    });
    revalidatePath("/dashboard/reglages");
    return { ok: true, mode: "invited" };
  }

  if (target.id === user.id) return { ok: false, error: "Cette pizzeria t'appartient déjà." };

  const { count } = await service
    .from("pizzeria")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", target.id);
  if ((count ?? 0) > 0) return { ok: false, error: "Ce compte possède déjà une pizzeria." };

  // published: true — un site fermé (prospect perdu) transféré à un client
  // doit repasser en ligne. is_demo: false — il devient un vrai site client.
  const { error } = await service
    .from("pizzeria")
    .update({ owner_id: target.id, published: true, is_demo: false })
    .eq("id", pizzeriaId);
  if (error) return { ok: false, error: "Le transfert a échoué, réessaie." };

  // La démo vient d'être vendue : carte CRM en « gagné » + essai démarré,
  // pour l'offre réglée sur sa carte (best-effort, markProspectWon ne jette
  // jamais). La même offre part dans l'email du client.
  const trialMonths = await pendingInviteTrialMonths(service, pizzeriaId);
  await markProspectWon(service, pizzeriaId, undefined, trialMonths);
  // Le client découvre son dashboard : tuto « Bien démarrer » au premier login.
  await startTour(service, pizzeriaId, "manual_transfer", target.id);
  await sendEmail({
    to: email,
    ...prospectTransferredEmail({
      pizzeriaName: site.name,
      logoUrl: site.logo_url,
      loginUrl: `${platformBaseUrl()}/login`,
      siteUrl: publicBaseUrl(site),
      offer: trialOfferFree(trialMonths),
    }),
  });

  (await cookies()).delete(ACTIVE_PIZZERIA_COOKIE);
  revalidatePath("/dashboard", "layout");
  return { ok: true, mode: "transferred" };
}

/** Fichiers d'un dossier storage plat (nos dossiers par pizzeria n'ont qu'un niveau). */
async function listFolderPaths(
  service: ReturnType<typeof createServiceClient>,
  bucket: string,
  folder: string,
): Promise<string[]> {
  const paths: string[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await service.storage.from(bucket).list(folder, { limit: pageSize, offset });
    if (error || !data?.length) break;
    // id null = sous-dossier (aucun attendu), on ne garde que les fichiers.
    for (const f of data) if (f.id) paths.push(`${folder}/${f.name}`);
    if (data.length < pageSize) break;
  }
  return paths;
}

/**
 * Supprime définitivement une pizzeria : la ligne `pizzeria` (toutes les tables
 * tenant cascadent dessus — carte, commandes, avis, secrets, photos Google…)
 * puis ses fichiers storage. Réservé à l'admin plateforme : démos et sites
 * qu'il possède — impossible de supprimer le site d'un client.
 */
export async function deletePizzeria(pizzeriaId: string): Promise<PlatformActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isPlatformAdminEmail(user.email)) return { ok: false, error: "Non autorisé." };

  const { data: owned } = await supabase
    .from("pizzeria")
    .select("id, logo_url, photos, is_demo, owner_id")
    .eq("id", pizzeriaId)
    .maybeSingle();
  if (!owned) return { ok: false, error: "Site introuvable." };
  if (!owned.is_demo && owned.owner_id !== user.id) return { ok: false, error: "Ce site appartient à un client." };

  const service = createServiceClient();

  // Collecte des chemins storage AVANT le delete : le CASCADE efface les lignes
  // qui les portent. Deux sources — les colonnes d'images (chemins non préfixés
  // type menu/uploads/, menu/ai/) et les dossiers préfixés par pizzeriaId.
  const publicPaths: string[] = [];
  const privatePaths: string[] = [];

  const logoPath = publicUrlToStoragePath(owned.logo_url);
  if (logoPath) publicPaths.push(logoPath);
  for (const url of Object.values((owned.photos ?? {}) as Record<string, string>)) {
    const p = publicUrlToStoragePath(url);
    // platform/presets/ = fichiers du catalogue plateforme, partagés entre
    // tenants (un jsonb photos peut pointer dessus) : jamais purgés.
    if (p && !p.startsWith("platform/")) publicPaths.push(p);
  }

  const { data: items } = await service
    .from("menu_item")
    .select("image_url, uploaded_image_url, source_image_path, menu_item_ai_image(url, source_image_path)")
    .eq("pizzeria_id", pizzeriaId);
  for (const item of items ?? []) {
    for (const url of [item.image_url, item.uploaded_image_url]) {
      const p = publicUrlToStoragePath(url);
      if (p) publicPaths.push(p);
    }
    if (item.source_image_path) privatePaths.push(item.source_image_path);
    for (const v of item.menu_item_ai_image ?? []) {
      const p = publicUrlToStoragePath(v.url);
      if (p) publicPaths.push(p);
      if (v.source_image_path) privatePaths.push(v.source_image_path);
    }
  }

  const folders: [string, string[], string[]][] = [
    [PUBLIC_BUCKET, [`menu/google/${pizzeriaId}`, `instagram/${pizzeriaId}`], publicPaths],
    [PRIVATE_BUCKET, [`originals/${pizzeriaId}`, `menu-imports/${pizzeriaId}`], privatePaths],
  ];
  for (const [bucket, prefixes, sink] of folders) {
    for (const prefix of prefixes) sink.push(...(await listFolderPaths(service, bucket, prefix)));
  }

  const { error } = await service.from("pizzeria").delete().eq("id", pizzeriaId);
  if (error) return { ok: false, error: "La suppression a échoué, réessaie." };

  // Purge best-effort par lots : un orphelin storage est acceptable, une
  // suppression signalée en échec après le delete DB non (cf. menu-import).
  try {
    // Défense en profondeur : aucun chemin du catalogue plateforme ne doit
    // atteindre la purge, quelles que soient les sources collectées plus haut.
    const buckets: [string, string[]][] = [
      [PUBLIC_BUCKET, [...new Set(publicPaths)].filter((p) => !p.startsWith("platform/"))],
      [PRIVATE_BUCKET, [...new Set(privatePaths)]],
    ];
    for (const [bucket, paths] of buckets) {
      for (let i = 0; i < paths.length; i += 100) {
        const { error: rmErr } = await service.storage.from(bucket).remove(paths.slice(i, i + 100));
        if (rmErr) console.warn(`[delete-pizzeria] purge ${bucket} incomplète : ${rmErr.message}`);
      }
    }
  } catch (e) {
    console.warn(`[delete-pizzeria] purge storage échouée`, e);
  }

  (await cookies()).delete(ACTIVE_PIZZERIA_COOKIE);
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
