import { describe, expect, it } from "vitest";
import {
  DM_PRESENTED_RE,
  dayLabel,
  dmCandidate,
  dmDue,
  dmReplyIssues,
  dmStage,
  dmStateLine,
  dmTextIssues,
  ingredientsNamed,
  instagramHandle,
  normalizeDmBody,
  promisesSite,
  siteDeliveryDay,
  siteReminderAt,
  unreadIngredients,
} from "./crm-dm";
import type { ProspectLeadRow } from "./crm-leads";

const NOW = new Date("2026-09-22T14:30:00+02:00");
const ago = (days: number, hours = 0) => new Date(NOW.getTime() - days * 86_400_000 - hours * 3_600_000).toISOString();
const ahead = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();

const lead = (patch: Partial<ProspectLeadRow>): ProspectLeadRow =>
  ({
    instagramUrl: "https://www.instagram.com/le_napoli_albi/",
    igFollowedAt: ago(5),
    dismissedAt: null,
    dmCommentedAt: null,
    dmSentAt: null,
    dmVariant: null,
    dmRelance1At: null,
    dmRelance2At: null,
    dmRepliedAt: null,
    dmPausedUntil: null,
    dmCycle: 0,
    dmIgsid: null,
    dmNote: null,
    dmStoppedAt: null,
    ...patch,
  }) as ProspectLeadRow;

describe("dmCandidate", () => {
  it("prend une maison suivie sur Instagram, jamais approchée", () => {
    expect(dmCandidate(lead({}), NOW)).toBe(true);
  });
  it("écarte sans compte, sans abonnement, écartée, ou déjà en séquence", () => {
    expect(dmCandidate(lead({ instagramUrl: null }), NOW)).toBe(false);
    expect(dmCandidate(lead({ igFollowedAt: null }), NOW)).toBe(false);
    expect(dmCandidate(lead({ dismissedAt: ago(1) }), NOW)).toBe(false);
    expect(dmCandidate(lead({ dmCommentedAt: ago(0, 2) }), NOW)).toBe(false);
    expect(dmCandidate(lead({ dmSentAt: ago(1) }), NOW)).toBe(false);
  });
  it("revient en file quand la pause est passée, pas avant", () => {
    const paused = lead({ dmSentAt: ago(70), dmRelance1At: ago(67), dmRelance2At: ago(62), dmPausedUntil: ahead(5) });
    expect(dmCandidate(paused, NOW)).toBe(false);
    expect(dmCandidate({ ...paused, dmPausedUntil: ago(1) }, NOW)).toBe(true);
  });
});

describe("dmDue", () => {
  it("attend 18 h après le commentaire avant de demander le DM", () => {
    expect(dmDue(lead({ dmCommentedAt: ago(0, 2) }), NOW)).toBeNull();
    expect(dmDue(lead({ dmCommentedAt: ago(1) }), NOW)).toBe("dm");
  });
  it("demande la relance 1 à J+3, la 2 à J+8, la pause à J+10", () => {
    expect(dmDue(lead({ dmSentAt: ago(2) }), NOW)).toBeNull();
    expect(dmDue(lead({ dmSentAt: ago(3) }), NOW)).toBe("relance1");
    expect(dmDue(lead({ dmSentAt: ago(5), dmRelance1At: ago(2) }), NOW)).toBeNull();
    expect(dmDue(lead({ dmSentAt: ago(8), dmRelance1At: ago(5) }), NOW)).toBe("relance2");
    expect(dmDue(lead({ dmSentAt: ago(9), dmRelance1At: ago(6), dmRelance2At: ago(1) }), NOW)).toBeNull();
    expect(dmDue(lead({ dmSentAt: ago(10), dmRelance1At: ago(7), dmRelance2At: ago(2) }), NOW)).toBe("pause");
  });
  it("se tait dès qu'on a une réponse ou pendant la pause", () => {
    expect(dmDue(lead({ dmSentAt: ago(4), dmRepliedAt: ago(3) }), NOW)).toBeNull();
    expect(dmDue(lead({ dmSentAt: ago(20), dmRelance1At: ago(17), dmRelance2At: ago(12), dmPausedUntil: ahead(40) }), NOW)).toBeNull();
  });
  it("une pause finie ne ressort pas l'ancien commentaire", () => {
    expect(dmDue(lead({ dmCommentedAt: ago(80), dmSentAt: null, dmPausedUntil: ago(1) }), NOW)).toBeNull();
  });
});

describe("séquence coupée à la main", () => {
  // Le 25/09/2026 : un pizzaiolo rappelle Pierre après le premier DM, pas forcément intéressé.
  const called = lead({ dmSentAt: ago(9), dmRelance1At: ago(6), dmStoppedAt: ago(1) });

  it("ne demande plus aucun message, même une relance en retard", () => {
    expect(dmDue({ ...called, dmStoppedAt: null }, NOW)).toBe("relance2");
    expect(dmDue(called, NOW)).toBeNull();
    expect(dmDue(lead({ dmCommentedAt: ago(1), dmStoppedAt: ago(0, 1) }), NOW)).toBeNull();
  });
  it("ne revient pas en file, ni jamais approchée ni après la pause", () => {
    expect(dmCandidate(lead({ dmStoppedAt: ago(1) }), NOW)).toBe(false);
    expect(dmCandidate(lead({ dmSentAt: ago(80), dmPausedUntil: ago(1), dmStoppedAt: ago(30) }), NOW)).toBe(false);
  });
  it("prime sur les autres états, et se dit", () => {
    expect(dmStage(called, NOW)).toBe("coupe");
    expect(dmStage(lead({ dmSentAt: ago(4), dmRepliedAt: ago(1), dmStoppedAt: ago(0, 1) }), NOW)).toBe("coupe");
    expect(dmStage(lead({ dmSentAt: ago(20), dmPausedUntil: ahead(40), dmStoppedAt: ago(0, 1) }), NOW)).toBe("coupe");
    expect(dmStateLine(lead({ dmSentAt: "2026-09-16T12:00:00Z", dmStoppedAt: "2026-09-25T09:00:00Z" }), NOW)).toBe(
      "séquence coupée à la main le 2026-09-25 : aucun message automatique (DM du 2026-09-16)",
    );
  });
});

describe("dmStage / dmStateLine", () => {
  it("nomme l'étape atteinte", () => {
    expect(dmStage(lead({}), NOW)).toBe("jamais");
    expect(dmStage(lead({ dmCommentedAt: ago(1) }), NOW)).toBe("commente");
    expect(dmStage(lead({ dmSentAt: ago(1) }), NOW)).toBe("ecrit");
    expect(dmStage(lead({ dmSentAt: ago(4), dmRelance1At: ago(1) }), NOW)).toBe("relance1");
    expect(dmStage(lead({ dmSentAt: ago(4), dmRepliedAt: ago(1) }), NOW)).toBe("repondu");
    expect(dmStage(lead({ dmSentAt: ago(20), dmPausedUntil: ahead(40) }), NOW)).toBe("pause");
    expect(dmStage(lead({ dmSentAt: ago(80), dmPausedUntil: ago(1), dmCycle: 1 }), NOW)).toBe("jamais");
  });
  it("dit la variante et le cycle", () => {
    expect(dmStateLine(lead({ dmSentAt: "2026-09-18T12:00:00Z", dmVariant: "B", dmCycle: 1 }), NOW)).toBe(
      "DM envoyé le 2026-09-18 (variante B), sans réponse · 1 séquence(s) déjà menée(s) sans réponse",
    );
  });
});

describe("dmTextIssues", () => {
  const good =
    "Bonjour, 16 ans de camion cette année, bravo. Je vois dans votre bio que vous prenez les commandes toute la journée : ça passe tout par téléphone ? Je suis Pierre, je développe à Magalas, à côté de chez vous, un site de commande pour les pizzerias. Il est tout neuf, je cherche 2 maisons pour le tester, gratuit 1 an, j'installe tout. Ça vous dit que je vous montre ?";
  const question =
    "Bonjour, je vous ai laissé un mot hier sous votre post. Premier été à Argelès derrière vous, bravo. Je suis Pierre, je fais des sites de commande pour les pizzerias. Petite question : vos commandes à emporter, c'est tout par téléphone aujourd'hui ?";

  it("laisse passer un bon premier DM", () => {
    expect(dmTextIssues("dm", good, "A")).toEqual([]);
    expect(dmTextIssues("dm", question, "B")).toEqual([]);
  });
  it("la question (C) : le fil de la veille, puis la question, rien d'autre", () => {
    expect(
      dmTextIssues("dm", "Bonjour, je vous ai laissé un mot hier sous votre post sur la pizza du mois. Actuellement, vous prenez toutes les commandes au téléphone ?", "C"),
    ).toEqual([]);
    expect(
      dmTextIssues("dm", "Bonjour Pierre ! Je vous ai laissé un mot hier sous votre calzone. Petite question : vous prenez toutes vos commandes au téléphone ?", "C"),
    ).toEqual([]);
  });
  it("la question (C) refuse un DM envoyé le 08/10 : détail redit, présentation, question tordue", () => {
    const vigan =
      "Bonjour, je vous ai laissé un mot hier sous votre post. Ouvert tous les jours sauf le mardi, ça fait de belles semaines derrière le four. Je suis Pierre, je fais des sites de commande pour les pizzerias, à Magalas, à côté de chez vous. Avec le numéro dans votre bio, les commandes à emporter, c'est tout par téléphone aujourd'hui ?";
    const issues = dmTextIssues("dm", vigan, "C");
    expect(issues.some((i) => i.startsWith("Trop long") && i.includes("200 au plus pour la question"))).toBe(true);
    expect(issues.some((i) => i.startsWith("4 phrases"))).toBe(true);
    expect(issues.some((i) => i.includes("personne ne se présente"))).toBe(true);
    expect(issues.some((i) => i.startsWith("La question se comprend du premier coup"))).toBe(true);
    // L'ancienne forme de C (« Je suis Pierre… ») n'a plus cours non plus.
    expect(dmTextIssues("dm", question, "C").some((i) => i.includes("« Pierre » : personne ne se présente"))).toBe(true);
  });
  it("la question (C) : une seule question, sur les commandes au téléphone", () => {
    expect(
      dmTextIssues("dm", "Bonjour, je vous ai laissé un mot hier sous votre post. Four à bois ? Vous prenez les commandes au téléphone ?", "C").some((i) =>
        i.startsWith("Une seule question"),
      ),
    ).toBe(true);
    expect(
      dmTextIssues("dm", "Bonjour, je vous ai laissé un mot hier sous votre post. Vous êtes ouverts le lundi ?", "C").some((i) =>
        i.startsWith("La question se comprend"),
      ),
    ).toBe(true);
  });
  it("refuse la longueur, le lien, le prix et l'absence de question", () => {
    expect(dmTextIssues("dm", `${"x".repeat(380)} ?`).some((i) => i.startsWith("Trop long"))).toBe(true);
    expect(dmTextIssues("dm", "Regardez forneria.fr, ça vous dit ?").some((i) => i.includes("Aucun lien"))).toBe(true);
    expect(dmTextIssues("dm", "C'est 79 € par mois, ça vous dit ?").some((i) => i.includes("Pas de prix"))).toBe(true);
    expect(dmTextIssues("dm", "Bonjour, je développe un site de commande.").some((i) => i.startsWith("Le premier DM finit sur une question"))).toBe(true);
    expect(dmTextIssues("dm", "Vous êtes par téléphone ? Ça vous dit que je vous montre ?")).toEqual([]);
    expect(dmTextIssues("dm", "Four à bois ? Par téléphone ? Ça vous dit que je vous montre ?").some((i) => i.startsWith("Deux questions au plus"))).toBe(true);
  });
  it("repère le vocabulaire de vendeur", () => {
    const issues = dmTextIssues("dm", "Je vous propose une démo de notre plateforme, ça vous dit ?");
    expect(issues.some((i) => i.includes("« démo »"))).toBe(true);
    expect(issues.some((i) => i.includes("« plateforme »"))).toBe(true);
  });
  it("le commentaire parle du post, pas de Forneria", () => {
    expect(dmTextIssues("commentaire", "Une part de celle-là, tout de suite.")).toEqual([]);
    expect(dmTextIssues("commentaire", "Elle sort d'un four à bois ?")).toEqual([]);
    expect(dmTextIssues("commentaire", "Passez commande sur Forneria.").length).toBeGreaterThan(0);
  });
  it("le commentaire ne note pas leur travail, ne salue pas, n'a ni emoji ni hashtag", () => {
    expect(dmTextIssues("commentaire", "Cette cuisson, on voit que le four est bien mené.").some((i) => i.includes("« bien mené »"))).toBe(true);
    expect(dmTextIssues("commentaire", "Un sandwich du midi, c'est une bonne idée pour Lavit !").some((i) => i.includes("« bonne idée »"))).toBe(true);
    expect(dmTextIssues("commentaire", "Le dressage est propre.").some((i) => i.includes("« propre »"))).toBe(true);
    expect(dmTextIssues("commentaire", "Une part de celle-là 🔥")).toContain("Pas d'emoji dans un commentaire Forneria : les mots suffisent.");
    expect(dmTextIssues("commentaire", "Une part de celle-là #pizza")).toContain("Pas de hashtag dans un commentaire.");
    expect(dmTextIssues("commentaire", "Bravo ! Encore !")).toContain("Un point d'exclamation au plus.");
    expect(dmTextIssues("commentaire", "Bonjour Marc, belle pizza.").some((i) => i.startsWith("Pas de « bonjour »"))).toBe(true);
  });
  it("la relance 1 peut porter le lien de l'article", () => {
    expect(
      dmTextIssues(
        "relance1",
        "Bonjour Marc, je remonte mon message au cas où il serait passé pendant un service. J'ai détaillé le calcul ici : forneria.fr/blog/augmenter-panier-moyen-pizzeria",
      ),
    ).toEqual([]);
  });
  it("ne juge ni ce qu'on reçoit ni ce qu'on répond", () => {
    expect(dmTextIssues("entrant", "C'est quoi l'arnaque ? Pourquoi gratuit ?")).toEqual([]);
    expect(dmTextIssues("sortant", "79 € HT par mois, sans engagement. On se voit mardi 15h ?")).toEqual([]);
  });
});

describe("instagramHandle", () => {
  it("lit le handle d'une URL comme on la stocke, ou d'un @handle", () => {
    expect(instagramHandle("https://www.instagram.com/Le_Napoli.Albi/")).toBe("le_napoli.albi");
    expect(instagramHandle("https://instagram.com/gaston?igsh=abc")).toBe("gaston");
    expect(instagramHandle("instagram.com/gaston")).toBe("gaston");
    expect(instagramHandle("@Gaston")).toBe("gaston");
  });
  it("rend null pour un post, une autre plateforme ou du vide", () => {
    expect(instagramHandle("https://www.instagram.com/p/Cxyz/")).toBeNull();
    expect(instagramHandle("https://www.facebook.com/gaston")).toBeNull();
    expect(instagramHandle("")).toBeNull();
    expect(instagramHandle(null)).toBeNull();
  });
});

describe("normalizeDmBody", () => {
  it("replie les blancs pour comparer un brouillon à son écho", () => {
    expect(normalizeDmBody("Bonjour  Marc,\n\nbelle   pizza. ")).toBe("Bonjour Marc, belle pizza.");
  });
});

describe("unreadIngredients", () => {
  it("refuse une garniture devinée sur la photo", () => {
    expect(unreadIngredients("Cette pizza à la saucisse émiettée a l'air sérieuse.", "Pizza Kebab, la nouveauté du mois")).toEqual(["saucisse"]);
    expect(unreadIngredients("Belle saucisse émiettée !", "")).toEqual(["saucisse"]);
  });
  it("accepte ce qui a été lu, au pluriel et sans accent", () => {
    expect(unreadIngredients("Les champignons et le chèvre, ça se voit que c'est du frais.", "Pizza Forestière : crème, CHAMPIGNONS, chevre, noix")).toEqual([]);
    expect(unreadIngredients("Cette cuisson, on voit que le four est bien mené.", "")).toEqual([]);
  });
  it("nomme ce qu'il a repéré", () => {
    expect(ingredientsNamed("Kebab, oignons rouges et sauce blanche : la totale.")).toEqual(["kebab", "oignon", "sauce blanche"]);
  });
});

describe("le second message — la réponse de la tâche", () => {
  // La Pizz' (Castelnaudary) a répondu « Bonjour, oui tout à fait » le mercredi 07/10 vers 17 h.
  const replied = "2026-10-07T17:10:00+02:00";
  const day = siteDeliveryDay(replied);
  const good = [
    "Merci pour votre réponse. Je suis Pierre, je fais des sites de commande pour les pizzerias. Je vous posais la question parce qu'au téléphone, en plein coup de feu, on n'a pas le temps de proposer la boisson ou le dessert à chaque appel. Un site le fait à chaque commande, et le téléphone reste.",
    "Le mien est tout neuf : je cherche quelques pizzerias pour le tester, gratuit pendant un an. J'installe tout, et vous arrêtez quand vous voulez.",
    "Je vous prépare votre site sur votre carte et je vous envoie le lien vendredi.",
  ].join("\n\n");

  it("le site part deux jours après la réponse, jamais un dimanche", () => {
    expect(day).toBe("2026-10-09");
    expect(dayLabel(day)).toBe("vendredi 9");
    // Une réponse du vendredi promettrait le dimanche : elle glisse au lundi.
    expect(siteDeliveryDay("2026-10-09T15:00:00+02:00")).toBe("2026-10-12");
    // Le jour est celui de Paris, même tard le soir.
    expect(siteDeliveryDay("2026-10-07T23:30:00+02:00")).toBe("2026-10-09");
  });

  it("le rappel de Pierre tombe le lendemain, 10 h à Paris", () => {
    expect(siteReminderAt(replied)).toBe("2026-10-08T08:00:00.000Z");
  });

  it("laisse partir la réponse modèle", () => {
    expect(promisesSite(good)).toBe(true);
    expect(dmReplyIssues(good, day)).toEqual([]);
  });

  it("reconnaît Pierre présenté, que le premier DM ne fait plus depuis le 08/10", () => {
    expect(DM_PRESENTED_RE.test(good)).toBe(true);
    expect(DM_PRESENTED_RE.test("Je ne suis pas un client : je fais des sites de commande pour les pizzerias.")).toBe(true);
    expect(DM_PRESENTED_RE.test("Je suis Pierre, je développe à Magalas, à côté de chez vous, un site de commande pour les pizzerias.")).toBe(true);
    expect(DM_PRESENTED_RE.test("Je vous prépare votre site sur votre carte et je vous envoie le lien vendredi.")).toBe(false);
    expect(DM_PRESENTED_RE.test("Bonjour, je vous ai laissé un mot hier sous votre post. Actuellement, vous prenez toutes les commandes au téléphone ?")).toBe(false);
  });

  it("dit le prix tel quel quand il touche à leur question", () => {
    const price = "Pour répondre à votre question : au bout d'un an, c'est 79 € HT par mois, sans engagement et sans commission. Je vous prépare votre site et je vous l'envoie vendredi.";
    expect(dmReplyIssues(price, day)).toEqual([]);
    expect(dmReplyIssues(price.replace("79 € HT", "79 €"), day).join()).toMatch(/hors taxes/);
  });

  it("refuse le calcul pour convaincre (Pizza Nonna, 24/09)", () => {
    const plea = `${good} Le site propose la boisson à chaque commande : 1 € de plus par commande, à 15 commandes par jour, c'est 4 500 € par an.`;
    expect(dmReplyIssues(plea, day).join()).toMatch(/Pas de calcul/);
    expect(dmReplyIssues(`${good} Comptez +15 % de panier.`, day).join()).toMatch(/pourcentage/);
  });

  it("n'engage pas l'agenda de Pierre", () => {
    expect(dmReplyIssues("Je vous montre tout ça en visio, 20 minutes : vendredi 9 à 15h ou mardi 13 à 16h ?", day).join()).toMatch(/agenda de Pierre/);
  });

  it("annonce le site avec son jour, et un seul", () => {
    expect(dmReplyIssues(good.replace("vendredi", "samedi"), day).join()).toMatch(/je vous envoie le lien vendredi/);
    expect(dmReplyIssues(good.replace("vendredi", "vendredi ou lundi"), day).join()).toMatch(/et un seul/);
    expect(dmReplyIssues(good.replace(" vendredi", ""), day).join()).toMatch(/s'annonce avec son jour/);
  });

  it("annonce, ne demande pas", () => {
    expect(dmReplyIssues("Je peux vous préparer votre site, ça vous dirait ?", day).join()).toMatch(/Annoncer, ne pas demander/);
  });

  it("garde la voix de Pierre : pas d'emoji, pas de vendeur, pas d'autre lien", () => {
    expect(dmReplyIssues("Merci pour votre réponse 🍕", day).join()).toMatch(/emoji/);
    expect(dmReplyIssues("Notre plateforme est toute neuve.", day).join()).toMatch(/mot de vendeur/);
    expect(dmReplyIssues("Un exemple : https://www.ubereats.com/fr", day).join()).toMatch(/forneria\.fr/);
    expect(dmReplyIssues("Un exemple : forneria.fr/bella-napoli", day)).toEqual([]);
  });

  it("une non-réponse polie passe sans annoncer de site", () => {
    const no = "Aucun souci, merci d'avoir répondu. Si un jour vous voulez voir votre site tout prêt, sur votre carte, écrivez-moi ici. Bons services !";
    expect(promisesSite(no)).toBe(false);
    expect(dmReplyIssues(no, day)).toEqual([]);
  });
});
