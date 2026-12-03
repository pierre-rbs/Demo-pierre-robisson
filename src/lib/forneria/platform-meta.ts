import "server-only";
/**
 * Forneria — le compte Meta de la PLATEFORME : la Page Facebook de Forneria et
 * le compte Instagram qui lui est rattaché, sous une seule autorisation.
 *
 * Pourquoi une table à part de pizzeria_secrets : les secrets d'une pizzeria
 * sont indexés par pizzeria_id, et la plateforme n'est pas une pizzeria.
 * platform_meta tient une seule ligne (id = 1), sans policy RLS — service role
 * derrière isPlatformAdminEmail, comme platform_note.
 *
 * Deux jetons, deux rôles. Le jeton de PAGE publie (sur les deux réseaux) et ne
 * se périme pas tant que le jeton UTILISATEUR long-lived dont il dérive reste
 * valide. Ce dernier vit 60 jours et se rafraîchit dès J-7 à l'occasion d'un
 * passage du cron — même posture que les tokens Instagram des tenants.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { decryptSecret, encryptSecret } from "./crypto";
import { exchangeForLongLivedUserToken, listMetaPages } from "./integrations/meta-login";

/** Marge avant expiration, identique à celle des tenants. */
const SKEW_MS = 7 * 24 * 3600 * 1000;

export type PlatformMetaAccount = {
  pageId: string;
  pageName: string;
  igUserId: string | null;
  igUsername: string;
  userTokenExpiresAt: string | null;
  connectedAt: string;
};

/** Ce qu'il faut pour publier. `igUserId` null = la Page n'a pas d'Instagram. */
export type PlatformMetaTokens = {
  pageToken: string;
  pageId: string;
  igUserId: string | null;
};

/** Le compte lié, pour l'affichage. Ne déchiffre rien. */
export async function getPlatformMeta(): Promise<PlatformMetaAccount | null> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("platform_meta")
    .select("page_id, page_name, ig_user_id, username, user_token_expires_at, connected_at")
    .eq("id", 1)
    .maybeSingle();
  if (!data?.page_id) return null;
  return {
    pageId: data.page_id,
    pageName: data.page_name,
    igUserId: data.ig_user_id,
    igUsername: data.username,
    userTokenExpiresAt: data.user_token_expires_at,
    connectedAt: data.connected_at,
  };
}

/**
 * Les jetons de publication, ou null si non relié / révoqué. Rafraîchit le
 * jeton utilisateur quand l'expiration approche, et redérive le jeton de Page
 * dans la foulée — c'est le seul moment où il peut avoir changé.
 */
export async function getPlatformMetaTokens(): Promise<PlatformMetaTokens | null> {
  const svc = createServiceClient();
  const { data } = await svc
    .from("platform_meta")
    .select("page_id, ig_user_id, page_token_enc, user_token_enc, user_token_expires_at")
    .eq("id", 1)
    .maybeSingle();
  if (!data?.page_id || !data.page_token_enc || !data.user_token_enc) return null;

  let pageToken: string;
  let userToken: string;
  try {
    pageToken = decryptSecret(data.page_token_enc);
    userToken = decryptSecret(data.user_token_enc);
  } catch {
    return null;
  }

  const expiresAt = data.user_token_expires_at ? new Date(data.user_token_expires_at).getTime() : 0;
  if (expiresAt - SKEW_MS > Date.now()) {
    return { pageToken, pageId: data.page_id, igUserId: data.ig_user_id };
  }

  const refreshed = await exchangeForLongLivedUserToken(userToken);
  if (!refreshed.ok) {
    // Révoqué (mot de passe changé, autorisation retirée, Page transférée) :
    // on délie, sinon chaque passage du cron retenterait un jeton mort.
    if (refreshed.revoked) await disconnectPlatformMeta();
    return null;
  }

  const pages = await listMetaPages(refreshed.accessToken);
  const page = pages.ok ? pages.pages.find((p) => p.pageId === data.page_id) : null;
  if (!page) {
    // Le jeton est bon mais la Page n'est plus administrée : mieux vaut le dire
    // que publier dans le vide.
    if (pages.ok) await disconnectPlatformMeta();
    return null;
  }

  await svc
    .from("platform_meta")
    .update({
      user_token_enc: encryptSecret(refreshed.accessToken),
      user_token_expires_at: new Date(Date.now() + refreshed.expiresInSec * 1000).toISOString(),
      page_token_enc: encryptSecret(page.pageToken),
      ig_user_id: page.igUserId,
      username: page.igUsername,
      last_refresh_at: new Date().toISOString(),
    })
    .eq("id", 1);

  return { pageToken: page.pageToken, pageId: page.pageId, igUserId: page.igUserId };
}

/** Enregistre (ou remplace) le compte lié au retour du callback OAuth. */
export async function savePlatformMeta(input: {
  pageId: string;
  pageName: string;
  pageToken: string;
  igUserId: string | null;
  igUsername: string;
  userToken: string;
  userTokenExpiresInSec: number;
}): Promise<void> {
  const svc = createServiceClient();
  await svc.from("platform_meta").upsert({
    id: 1,
    page_id: input.pageId,
    page_name: input.pageName,
    page_token_enc: encryptSecret(input.pageToken),
    ig_user_id: input.igUserId,
    username: input.igUsername,
    user_token_enc: encryptSecret(input.userToken),
    user_token_expires_at: new Date(Date.now() + input.userTokenExpiresInSec * 1000).toISOString(),
    connected_at: new Date().toISOString(),
    last_refresh_at: null,
  });
}

export async function disconnectPlatformMeta(): Promise<void> {
  const svc = createServiceClient();
  await svc.from("platform_meta").delete().eq("id", 1);
}
