/**
 * Forneria — emails de prospection prérédigés (CRM).
 *
 * Trois angles d'attaque, un par mail : « chiffres » (la vente additionnelle
 * que le téléphone laisse filer), « site » (votre site est déjà construit,
 * dites-moi si je continue) et « plateformes » (ce que la commission des
 * plateformes de livraison coûte vraiment). L'offre est celle du lien
 * d'invitation, réglée sur la carte CRM (PROSPECT_OFFER_MONTHS par défaut) :
 * le mail annonce ce que le bandeau et l'essai donneront. Le texte est copié depuis
 * la carte prospect puis envoyé par Pierre depuis sa propre boîte mail —
 * Forneria n'envoie rien ; seul le lien de désinscription en pied de mail
 * revient vers la plateforme (/api/prospect/unsubscribe).
 *
 * Les templates sont rédigés avec des marqueurs **gras** ; on en dérive un
 * corps texte brut (marqueurs retirés, pour le textarea et le mailto) et un
 * corps HTML (<strong>, <br>, lien cliquable) que le popup place dans le
 * presse-papier en text/html : le gras survit au collage dans Gmail.
 */
import { vocab } from "./cuisines";
import { fmtEuros, fmtInt, letterMath, type LetterMetricsInput } from "./prospect-letter";
import { PROSPECT_OFFER_MONTHS, TRIAL_DAYS } from "./subscription";

export type ProspectEmailVariant = "chiffres" | "site" | "plateformes";

export type ProspectEmailInput = {
  /** Nom de la pizzeria tel que saisi sur la carte prospect. */
  name: string;
  /** URL absolue du site démo (publicBaseUrl) — le cœur des trois pitchs. */
  siteUrl: string;
  /** Lien de désinscription du prospect (platformBaseUrl + token). */
  unsubscribeUrl: string;
  /** URL du simulateur — l'angle « chiffres » invite à refaire le calcul. */
  simulatorUrl: string;
  /** Chiffres du calcul saisis sur la carte CRM (moyennes du secteur à défaut). */
  letter?: LetterMetricsInput;
  /** Type de resto du prospect (vocabulaire du mail). */
  cuisine?: string | null;
  /** Offre gratuite du lien d'invitation, en mois (0,5 = 14 jours) — l'essai standard à défaut. */
  trialMonths?: number;
};

export type ProspectEmail = {
  subject: string;
  /** Corps texte brut, marqueurs de gras retirés (textarea, mailto). */
  body: string;
  /** Corps HTML (gras, sauts de ligne, lien) pour la copie riche. */
  bodyHtml: string;
};

/** « Les 14 premiers jours sont gratuits », « Le premier mois est gratuit », « La première année est gratuite ». */
export function offerSentence(trialMonths: number = PROSPECT_OFFER_MONTHS): string {
  if (trialMonths === 0.5) return `Les ${TRIAL_DAYS} premiers jours sont gratuits`;
  if (trialMonths === 1) return "Le premier mois est gratuit";
  if (trialMonths === 12) return "La première année est gratuite";
  return `Les ${trialMonths} premiers mois sont gratuits`;
}

/** Offre du lien + signature + pied de désinscription, communs aux 3 angles. */
const closing = (unsubscribeUrl: string, trialMonths?: number) => `**${offerSentence(trialMonths)}**, sans engagement.

**Pierre Robisson**
Forneria — Magalas (34)
**06 98 76 54 32**

—
Vous ne souhaitez plus recevoir de message de ma part : ${unsubscribeUrl}`;

/** Retire les marqueurs **gras** pour obtenir le texte brut. */
function stripBold(text: string): string {
  return text.replaceAll("**", "");
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Marqueurs → <strong>, URLs → liens, retours ligne → <br>. */
function toHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/https?:\/\/\S+/g, (url) => `<a href="${url}">${url}</a>`)
    .replaceAll("\n", "<br>");
}

/** Offre + signature + désinscription en HTML — préremplissage du composeur
 * CRM en mode « email vierge » (les 3 angles l'embarquent déjà via closing). */
export function closingHtml(unsubscribeUrl: string, trialMonths?: number): string {
  return toHtml(closing(unsubscribeUrl, trialMonths));
}

export function prospectEmail(variant: ProspectEmailVariant, input: ProspectEmailInput): ProspectEmail {
  const { name, siteUrl, unsubscribeUrl, trialMonths } = input;
  const v = vocab(input.cuisine);

  let subject: string;
  let raw: string;

  if (variant === "chiffres") {
    const m = letterMath(input.letter);
    subject = "Les desserts que vos clients ne commandent pas";
    raw = `Bonjour,

Au téléphone, personne ne propose de dessert. On note la commande, on raccroche, on retourne ${v.atStation}. C'est normal, il y a du monde.

En ligne, le dessert et les boissons sont proposés à chaque commande, sans que personne ait à y penser. Ce que ça donne chez vous :

- ${m.ordersPerNight} commandes par soir × ${m.nightsPerMonth} soirs = ${fmtInt(m.ordersPerMonth)} commandes par mois
- 1 client sur ${m.onlineRatio} commande en ligne = ${fmtInt(m.onlineOrders)} commandes
- +${fmtEuros(m.basketUplift)} € de panier moyen (desserts, boissons, suppléments)

**≈ ${fmtInt(m.annualExtra)} € de chiffre d'affaires en plus par an, sans rien changer** — sur des produits que vous avez déjà en stock. C'est une estimation sur des moyennes du secteur : faites le calcul avec vos chiffres sur ${input.simulatorUrl}

Je m'appelle Pierre, je suis de Magalas. Pour vous montrer concrètement de quoi je parle, j'ai construit le site de ${name} avec votre carte et vos prix :

${siteUrl}

Commande et paiement en ligne, **aucune commission** sur vos ventes. J'ai fait les photos de trois ${v.items}, le reste attend votre accord.

Dites-moi juste si les prix sont corrects, et si vous voulez que je termine la carte.

${closing(unsubscribeUrl, trialMonths)}`;
  } else if (variant === "site") {
    subject = `J'ai fait le site de ${name}`;
    raw = `Bonjour,

Je m'appelle Pierre, je développe des sites de commande en ligne pour les restaurateurs indépendants.

J'ai vu votre carte sur [Facebook / Google], et j'ai construit le site de ${name}. Il est en ligne, avec vos ${v.items} et vos prix :

${siteUrl}

Vos clients peuvent commander et payer dessus. Vous recevez la commande directement, **sans commission** sur le montant.

J'ai généré les photos de trois ${v.items} pour vous montrer le rendu. Les autres attendent votre feu vert.

Deux questions, si vous avez trente secondes :
Est-ce que les prix sont bons ?
Est-ce que je continue et je fais le reste de la carte ?

Répondez-moi simplement oui ou non, ça me suffit.

${closing(unsubscribeUrl, trialMonths)}`;
  } else {
    subject = "Ce que les plateformes prennent sur vos commandes";
    raw = `Bonjour,

Sur une commande de 30 €, une plateforme de livraison prend **jusqu'à 9 €**. Vous faites le travail, la livraison part de chez vous — et près d'un tiers du ticket part chez eux.

Beaucoup de ${v.places} les gardent uniquement pour la visibilité. Je comprends le calcul, mais il existe un complément : **votre propre site de commande**, où chaque vente vous revient en entier.

Je m'appelle Pierre, je suis de Magalas. Pour vous montrer, j'ai construit le site de ${name} avec votre carte et vos prix :

${siteUrl}

Commande et paiement en ligne, **aucune commission** — les clients qui vous connaissent déjà commandent en direct, les plateformes restent pour les nouveaux si vous y tenez.

J'ai fait les photos de trois ${v.items}, le reste attend votre accord. Dites-moi si les prix sont corrects, et si je termine la carte.

${closing(unsubscribeUrl, trialMonths)}`;
  }

  return { subject, body: stripBold(raw), bodyHtml: toHtml(raw) };
}
