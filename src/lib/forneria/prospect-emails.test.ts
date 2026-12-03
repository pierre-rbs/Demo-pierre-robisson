import { describe, expect, it } from "vitest";
import { closingHtml, offerSentence, prospectEmail, type ProspectEmailVariant } from "./prospect-emails";
import { fmtInt } from "./prospect-letter";
import { CUISINES } from "./cuisines";
import { PROSPECT_OFFER_MONTHS } from "./subscription";

const input = {
  name: "Bella Napoli",
  siteUrl: "https://forneria.app/bella-napoli",
  unsubscribeUrl: "https://forneria.fr/api/prospect/unsubscribe?token=00000000-0000-0000-0000-000000000000",
  simulatorUrl: "https://forneria.fr/simulateur",
};

const VARIANTS: readonly ProspectEmailVariant[] = ["chiffres", "site", "plateformes"];

describe("prospectEmail", () => {
  it("chiffres : la vente additionnelle, avec la simulation complète", () => {
    const { subject, body, bodyHtml } = prospectEmail("chiffres", input);
    expect(subject).toBe("Les desserts que vos clients ne commandent pas");
    expect(body).toContain("personne ne propose de dessert");
    expect(body).toContain("Ce que ça donne chez vous");
    expect(body).toContain(`35 commandes par soir × 22 soirs = ${fmtInt(770)} commandes par mois`);
    expect(body).toContain("1 client sur 2 commande en ligne = 385 commandes");
    expect(body).toContain("+3,30 € de panier moyen");
    expect(body).toContain(`≈ ${fmtInt(15_200)} € de chiffre d'affaires en plus par an, sans rien changer`);
    expect(body).toContain(input.simulatorUrl);
    expect(bodyHtml).toContain(`<a href="${input.simulatorUrl}">`);
    expect(body).toContain("aucune commission");
    expect(body).not.toContain("de marge");
  });

  it("chiffres : la simulation suit les chiffres saisis sur la carte CRM", () => {
    const { body } = prospectEmail("chiffres", {
      ...input,
      letter: { ordersPerNight: 50, nightsPerMonth: 24, onlineRatio: 4, basketUplift: 4 },
    });
    expect(body).toContain(`50 commandes par soir × 24 soirs = ${fmtInt(1200)} commandes par mois`);
    expect(body).toContain("1 client sur 4 commande en ligne = 300 commandes");
    expect(body).toContain(`≈ ${fmtInt(14_400)} € de chiffre d'affaires en plus par an`);
  });

  it("site : deux questions fermées, source à choisir à la main", () => {
    const { subject, body } = prospectEmail("site", input);
    expect(subject).toBe("J'ai fait le site de Bella Napoli");
    expect(body).toContain("[Facebook / Google]");
    expect(body).toContain("Est-ce que les prix sont bons ?");
    expect(body).toContain("oui ou non");
  });

  it("plateformes : le coût de la commission, sans dénigrer leur choix", () => {
    const { subject, body } = prospectEmail("plateformes", input);
    expect(subject).toBe("Ce que les plateformes prennent sur vos commandes");
    expect(body).toContain("jusqu'à 9 €");
    expect(body).toContain("Je comprends le calcul");
    expect(body).toContain("les plateformes restent pour les nouveaux");
  });

  it("trois angles, trois sujets distincts", () => {
    const subjects = new Set(VARIANTS.map((v) => prospectEmail(v, input).subject));
    expect(subjects.size).toBe(3);
  });

  it("chaque angle : site démo, offre des liens par défaut, signature, lien de désinscription", () => {
    for (const variant of VARIANTS) {
      const { body } = prospectEmail(variant, input);
      expect(body).toContain("Bella Napoli");
      expect(body).toContain(input.siteUrl);
      expect(body).toContain(`${offerSentence(PROSPECT_OFFER_MONTHS)}, sans engagement.`);
      expect(body).toContain("sans engagement");
      expect(body).toContain("Pierre Robisson");
      expect(body).toContain("Forneria — Magalas (34)");
      expect(body).toContain("06 98 76 54 32");
      expect(body).toContain(`Vous ne souhaitez plus recevoir de message de ma part : ${input.unsubscribeUrl}`);
    }
  });

  it("le vocabulaire suit la cuisine du prospect", () => {
    const burger = prospectEmail("chiffres", { ...input, cuisine: "burger" }).body;
    expect(burger).toContain("on retourne à la plancha");
    expect(burger).toContain("trois burgers");
    expect(burger).not.toContain("pizza");

    const pizzeria = prospectEmail("chiffres", { ...input, cuisine: "pizzeria" }).body;
    expect(pizzeria).toContain("on retourne au four");
    expect(pizzeria).toContain("trois pizzas");

    // Cuisine inconnue ou absente : retombe sur le registre pizzeria.
    expect(prospectEmail("chiffres", input).body).toBe(pizzeria);

    for (const cuisine of CUISINES) {
      for (const variant of VARIANTS) {
        // Jamais de trou de template quelle que soit la combinaison.
        const { body } = prospectEmail(variant, { ...input, cuisine });
        expect(body).not.toContain("undefined");
      }
    }
  });

  it("le corps texte est brut (pas de marqueurs), le HTML porte le gras et les liens", () => {
    for (const variant of VARIANTS) {
      const { body, bodyHtml } = prospectEmail(variant, input);
      expect(body).not.toContain("**");
      expect(bodyHtml).toContain("<strong>Pierre Robisson</strong>");
      expect(bodyHtml).toContain('<a href="https://forneria.app/bella-napoli">');
      expect(bodyHtml).toContain(`<a href="${input.unsubscribeUrl}">`);
      expect(bodyHtml).toContain("<br>");
      expect(bodyHtml).not.toContain("**");
    }
  });

  it("vouvoiement partout : plus aucune trace de tutoiement", () => {
    for (const variant of VARIANTS) {
      const { body } = prospectEmail(variant, input);
      expect(body).not.toMatch(/\b(tu|te|ton|ta|tes|toi)\b/i);
    }
  });

  it("jamais de ton péjoratif sur le métier ou la clientèle", () => {
    for (const variant of VARIANTS) {
      const { body } = prospectEmail(variant, input);
      expect(body.toLowerCase()).not.toMatch(/pain|ringard|dépassé/);
    }
  });

  it("annonce l'offre du lien d'invitation réglée sur la carte", () => {
    expect(offerSentence(0.5)).toBe("Les 14 premiers jours sont gratuits");
    expect(offerSentence(1)).toBe("Le premier mois est gratuit");
    expect(offerSentence(3)).toBe("Les 3 premiers mois sont gratuits");
    expect(offerSentence(12)).toBe("La première année est gratuite");
    for (const variant of VARIANTS) {
      const { body, bodyHtml } = prospectEmail(variant, { ...input, trialMonths: 12 });
      expect(body).toContain("La première année est gratuite, sans engagement.");
      expect(bodyHtml).toContain("<strong>La première année est gratuite</strong>");
    }
    expect(closingHtml(input.unsubscribeUrl, 1)).toContain("<strong>Le premier mois est gratuit</strong>, sans engagement.");
  });
});
