import "server-only";
/**
 * Forneria — la liaison du compte Meta de la PLATEFORME : Facebook Login for
 * Business, qui rend la Page Facebook et, à travers elle, le compte Instagram
 * professionnel qui y est rattaché.
 *
 * À ne pas confondre avec integrations/instagram.ts, qui relie le compte
 * Instagram d'une PIZZERIA en lecture seule via instagram.com/oauth. Ce
 * jeton-là ne voit que le compte Instagram : aucune route vers une Page. C'est
 * pourquoi la plateforme, qui publie sur les deux réseaux, passe par ici.
 *
 * Chaîne de jetons : code → jeton utilisateur court (~1 h) → jeton utilisateur
 * long-lived (~60 j) → jeton de PAGE. Le jeton de Page ne se périme pas tant
 * que le jeton utilisateur reste valide, mais on garde les deux : c'est le
 * jeton utilisateur qui permet de redériver la Page si besoin.
 *
 * Les identifiants sont ceux de l'app FACEBOOK (FACEBOOK_APP_ID /
 * FACEBOOK_APP_SECRET), pas ceux de l'app Instagram — les deux couples
 * coexistent dans le dashboard Meta et ne sont pas interchangeables.
 */
const GRAPH = "https://graph.facebook.com/v23.0";
const DIALOG = "https://www.facebook.com/v23.0/dialog/oauth";

/**
 * Publier sur la Page, publier sur l'Instagram rattaché, et pouvoir lire la
 * liste des Pages pour retrouver laquelle. Rien de plus : chaque permission en
 * trop est une permission à justifier le jour d'un contrôle app.
 *
 * `instagram_manage_contents` est celle du RETRAIT (`DELETE /{ig-media-id}`),
 * qui sert à reprogrammer un post déjà publié. Publier ne suffit pas : sans
 * elle Meta répond « (#10) Insufficient permissions ». Côté Facebook,
 * `pages_manage_posts` couvre déjà les deux sens.
 *
 * PIÈGE, constaté le 22/09/2026 : la fenêtre de connexion refuse EN BLOC
 * (« Invalid Scopes », affiché au développeur seulement) dès qu'une
 * permission demandée n'a pas été AJOUTÉE au cas d'utilisation de l'app dans
 * le tableau de bord Meta (Cas d'utilisation → Personnaliser → Autorisations
 * et fonctionnalités → « Ajouter »). Une permission qui existe mais n'y figure
 * pas bloque toute reconnexion — c'est ce qui est arrivé avec
 * `instagram_manage_contents` du 03/09 au 22/09. Ajouter ici = ajouter là-bas.
 *
 * ATTENTION : cette liste n'est utilisée QUE sans `FACEBOOK_LOGIN_CONFIG_ID`.
 * Avec une configuration de connexion professionnelle, les permissions sont
 * celles cochées dans le tableau de bord Meta et cette constante ne sert à
 * rien — c'est là-bas qu'il faut les ajouter.
 */
const BASE_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_contents",
];

/**
 * La messagerie : LIRE les conversations Instagram du compte pour savoir
 * qu'une pizzeria démarchée a répondu (instagram-dm.ts). On n'envoie rien par
 * l'API — elle ne le permet pas en premier contact, et ce n'est pas le but.
 * pages_manage_metadata accompagne instagram_manage_messages dans la doc Meta
 * de la Conversations API.
 *
 * Ajoutées le 22/09/2026 : un compte relié avant doit être RECONNECTÉ pour
 * que le jeton les porte, et elles doivent figurer dans le cas d'utilisation
 * de l'app (voir le piège ci-dessus). D'où l'option `messaging: false` :
 * relier la Page sans la messagerie, pour ne jamais laisser la publication à
 * l'arrêt à cause d'un réglage Meta.
 */
const MESSAGING_SCOPES = ["instagram_manage_messages", "pages_manage_metadata"];

type Ok<T> = ({ ok: true } & T) | { ok: false; error: string; revoked?: boolean };

export type MetaPage = {
  pageId: string;
  pageName: string;
  pageToken: string;
  igUserId: string | null;
  igUsername: string;
};

function appId(): string {
  const v = process.env.FACEBOOK_APP_ID;
  if (!v) throw new Error("FACEBOOK_APP_ID manquant.");
  return v;
}
function appSecret(): string {
  const v = process.env.FACEBOOK_APP_SECRET;
  if (!v) throw new Error("FACEBOOK_APP_SECRET manquant.");
  return v;
}

/** True si l'app Facebook est configurée (sinon le bandeau reste inerte). */
export function metaConfigured(): boolean {
  return !!process.env.FACEBOOK_APP_ID && !!process.env.FACEBOOK_APP_SECRET;
}

function isAuthStatus(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

/**
 * URL d'autorisation. `config_id` l'emporte quand une configuration de
 * connexion professionnelle existe dans le dashboard (c'est la forme que Meta
 * pousse) ; sinon on demande les permissions à l'ancienne, ce qui évite une
 * variable d'environnement de plus pour démarrer.
 */
export function buildMetaAuthorizeUrl(redirectUri: string, state: string, options: { messaging?: boolean } = {}): string {
  const configId = process.env.FACEBOOK_LOGIN_CONFIG_ID;
  const p = new URLSearchParams({
    client_id: appId(),
    redirect_uri: redirectUri,
    response_type: "code",
    state,
  });
  const scopes = options.messaging === false ? BASE_SCOPES : [...BASE_SCOPES, ...MESSAGING_SCOPES];
  if (configId) p.set("config_id", configId);
  else p.set("scope", scopes.join(","));
  return `${DIALOG}?${p.toString()}`;
}

/** Code d'autorisation → jeton utilisateur court. */
export async function exchangeMetaCode(code: string, redirectUri: string): Promise<Ok<{ accessToken: string }>> {
  try {
    const res = await fetch(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        client_id: appId(),
        client_secret: appSecret(),
        redirect_uri: redirectUri,
        code,
      })}`,
    );
    const j = (await res.json().catch(() => null)) as { access_token?: string; error?: { message?: string } } | null;
    if (!res.ok || !j?.access_token) {
      return { ok: false, error: `Facebook a refusé l'échange : ${j?.error?.message || `HTTP ${res.status}`}` };
    }
    return { ok: true, accessToken: j.access_token };
  } catch {
    return { ok: false, error: "Facebook injoignable (échange du code)." };
  }
}

/** Jeton court → jeton utilisateur long-lived (~60 jours). */
export async function exchangeForLongLivedUserToken(
  shortToken: string,
): Promise<Ok<{ accessToken: string; expiresInSec: number }>> {
  try {
    const res = await fetch(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: appId(),
        client_secret: appSecret(),
        fb_exchange_token: shortToken,
      })}`,
    );
    const j = (await res.json().catch(() => null)) as
      | { access_token?: string; expires_in?: number; error?: { message?: string } }
      | null;
    if (!res.ok || !j?.access_token) {
      return {
        ok: false,
        error: `Facebook a refusé le jeton long : ${j?.error?.message || `HTTP ${res.status}`}`,
        revoked: isAuthStatus(res.status),
      };
    }
    // Un jeton déjà long-lived réechangé ne renvoie pas toujours expires_in :
    // 60 jours est la durée nominale, et le cron rafraîchit bien avant.
    return { ok: true, accessToken: j.access_token, expiresInSec: j.expires_in || 60 * 24 * 3600 };
  } catch {
    return { ok: false, error: "Facebook injoignable (jeton long)." };
  }
}

/** Ce qu'on demande d'une Page, ici comme dans le repli ci-dessous. */
const PAGE_FIELDS = "id,name,access_token,instagram_business_account{id,username}";

type PageDto = {
  id: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: { id?: string; username?: string };
};

function toMetaPage(p: PageDto): MetaPage {
  return {
    pageId: p.id,
    pageName: p.name || "",
    pageToken: p.access_token as string,
    igUserId: p.instagram_business_account?.id ?? null,
    igUsername: p.instagram_business_account?.username || "",
  };
}

/**
 * La Page de repli, quand le Business Login ne la fait pas remonter (voir
 * listMetaPages). C'est de la CONFIGURATION, pas une donnée : elle vit à côté
 * de l'App ID, dans l'environnement, et pas en base.
 */
function pinnedPageId(): string | null {
  return process.env.FACEBOOK_PAGE_ID?.trim() || null;
}

/**
 * Les Pages administrées, avec leur jeton et le compte Instagram rattaché.
 *
 * PIÈGE, découvert en production : /me/accounts peut rendre une liste VIDE
 * alors que la Page vient d'être explicitement cochée dans l'écran de
 * consentement. C'est le propre du parcours « Login for Business » — les
 * actifs sont attachés à l'autorisation, pas listés comme des Pages
 * administrées — et ça produit un « aucune Page autorisée » incompréhensible
 * pour qui vient d'en autoriser une.
 *
 * D'où le repli : si FACEBOOK_PAGE_ID est renseigné, on demande la Page
 * directement par son id. Elle répond, jeton compris, là où la liste se
 * taisait. La liste reste le chemin nominal : le repli ne sert que quand elle
 * ne rend rien, et une variable absente laisse le comportement d'avant.
 */
export async function listMetaPages(userToken: string): Promise<Ok<{ pages: MetaPage[] }>> {
  try {
    const res = await fetch(
      `${GRAPH}/me/accounts?${new URLSearchParams({
        fields: PAGE_FIELDS,
        limit: "100",
        access_token: userToken,
      })}`,
    );
    const j = (await res.json().catch(() => null)) as
      | { data?: PageDto[]; error?: { message?: string } }
      | null;
    if (!res.ok || !j?.data) {
      return {
        ok: false,
        error: `Facebook n'a pas rendu les Pages : ${j?.error?.message || `HTTP ${res.status}`}`,
        revoked: isAuthStatus(res.status),
      };
    }
    const pages = j.data.filter((p) => p.access_token).map(toMetaPage);
    if (pages.length) return { ok: true, pages };

    const pinned = pinnedPageId();
    if (!pinned) return { ok: true, pages: [] };
    return fetchMetaPage(pinned, userToken);
  } catch {
    return { ok: false, error: "Facebook injoignable (liste des Pages)." };
  }
}

/**
 * Une Page précise, par son id. Le repli de listMetaPages : même forme de
 * retour, pour que l'appelant n'ait pas à savoir par où la Page est arrivée.
 */
export async function fetchMetaPage(pageId: string, userToken: string): Promise<Ok<{ pages: MetaPage[] }>> {
  try {
    const res = await fetch(
      `${GRAPH}/${pageId}?${new URLSearchParams({ fields: PAGE_FIELDS, access_token: userToken })}`,
    );
    const j = (await res.json().catch(() => null)) as (PageDto & { error?: { message?: string } }) | null;
    if (!res.ok || !j?.id) {
      return {
        ok: false,
        error: `Facebook n'a pas rendu la Page ${pageId} : ${j?.error?.message || `HTTP ${res.status}`}`,
        revoked: isAuthStatus(res.status),
      };
    }
    // Sans jeton de Page, rien ne pourra publier : mieux vaut le dire que
    // rendre une Page inutilisable.
    if (!j.access_token) {
      return { ok: false, error: `La Page ${pageId} est visible mais ne rend aucun jeton de publication.` };
    }
    return { ok: true, pages: [toMetaPage(j)] };
  } catch {
    return { ok: false, error: "Facebook injoignable (Page par id)." };
  }
}
