import { describe, expect, it } from "vitest";
import { buildTemplateBrief } from "./content-brief";
import type { ContentPostTypeRow } from "./content-types";

const P1: ContentPostTypeRow = {
  id: "P1",
  label: "La punchline",
  job: "une phrase sur le problème.",
  background: "tomate",
  backgroundHex: "#C63D26",
  format: "statique",
  monthlyTarget: 3,
  boostable: true,
  structure: "<ul><li>surtitre discret en haut</li><li>la phrase en capitales</li></ul>",
  carouselStructure: "",
  copyRules: "<ul><li>50 à 90 signes</li></ul>",
  examples: [],
  captionGuidance: "courte.",
  defaultSlides: [],
  templateUrl: "https://example.test/planche",
  position: 1,
};

const P2: ContentPostTypeRow = { ...P1, id: "P2", label: "La démonstration", format: "carrousel", background: "crème", backgroundHex: "#F8F1E2" };

/** Le cas neuf : un type qui reste statique par défaut, mais qui sait se
 * décliner en carrousel — P4 · L'objection. */
const P4: ContentPostTypeRow = {
  ...P1,
  id: "P4",
  label: "L'objection",
  background: "basilic",
  backgroundHex: "#2F5D3A",
  structure: "<ul><li>surtitre « Ce qu'on me dit »</li><li>la réponse en capitales</li></ul>",
  carouselStructure: "<ul><li>slide 1 fond basilic : l'objection seule</li><li>slide 4 fond encre : l'offre nue</li></ul>",
  defaultSlides: [{ n: 1, label: "l'objection, fond basilic" }],
};

describe("buildTemplateBrief", () => {
  it("nomme la planche à éditer et son fond", () => {
    const brief = buildTemplateBrief(P1, { headline: "Au téléphone, personne ne vend le tiramisu.", visualNote: "", caption: "", slides: null });
    expect(brief).toContain("Édite la planche P1 · La punchline");
    expect(brief).toContain("Fond : tomate #C63D26");
    expect(brief).toContain("statique, 1080 × 1350");
    expect(brief).toContain("Au téléphone, personne ne vend le tiramisu.");
  });

  it("reprend la consigne de mise en page quand il y en a une", () => {
    const brief = buildTemplateBrief(P1, { headline: "x", visualNote: "surtitre : Pizzeria", caption: "", slides: null });
    expect(brief).toContain("Consigne de mise en page : surtitre : Pizzeria");
  });

  it("dit explicitement que la légende ne va pas sur le visuel", () => {
    const brief = buildTemplateBrief(P1, { headline: "x", visualNote: "", caption: "Le coup de feu, le four.", slides: null });
    expect(brief).toContain("ELLE NE VA PAS SUR LE VISUEL");
    expect(brief).toContain("Le coup de feu, le four.");
  });

  it("omet la section légende quand il n'y en a pas encore", () => {
    const brief = buildTemplateBrief(P1, { headline: "x", visualNote: "", caption: "", slides: null });
    expect(brief).not.toContain("LÉGENDE");
  });

  it("détaille les slides d'un carrousel et les compte", () => {
    const brief = buildTemplateBrief(P2, {
      headline: "Ta carte, en photo",
      visualNote: "",
      caption: "",
      slides: [
        { n: 1, label: "« Ta carte, en photo »", note: "fond tomate" },
        { n: 2, label: "l'offre" },
      ],
    });
    expect(brief).toContain("2 slides prévues, à ajuster");
    expect(brief).toContain("1. « Ta carte, en photo » — fond tomate");
    expect(brief).toContain("2. l'offre");
  });

  it("laisse la longueur du carrousel libre — la mise en page seule est figée", () => {
    const brief = buildTemplateBrief(P2, {
      headline: "Ta carte, en photo",
      visualNote: "",
      caption: "",
      slides: [{ n: 1, label: "une slide" }],
    });
    expect(brief).toContain("ajuste librement le NOMBRE de slides");
    expect(brief).toContain("un découpage de départ, pas un plafond");
    expect(brief).toContain("Fusionne, découpe ou ajoute des slides");
    // La consigne rigide du statique ne doit PAS s'appliquer à un carrousel.
    expect(brief).not.toContain("sans changer la mise en page");
  });

  it("dit que la phrase du visuel EST la slide 1, pas une couverture en plus", () => {
    // Sinon la planche revient avec 4 slides pour un post qui en compte 3, et
    // la galerie du post — une vignette par slide — décale ses libellés.
    const brief = buildTemplateBrief(P2, {
      headline: "Ta carte, en photo",
      visualNote: "",
      caption: "",
      slides: [{ n: 1, label: "la promesse" }, { n: 2, label: "l'offre" }],
    });
    expect(brief).toContain("TEXTE DE LA SLIDE 1");
    expect(brief).toContain("n'ajoute pas de couverture en plus");
    // Le statique, lui, n'a pas de slide à nommer.
    const statique = buildTemplateBrief(P1, { headline: "x", visualNote: "", caption: "", slides: null });
    expect(statique).toContain("TEXTE DU VISUEL");
    expect(statique).not.toContain("SLIDE 1");
  });

  it("invite à découper quand aucune slide n'est encore décrite", () => {
    const brief = buildTemplateBrief(P2, { headline: "x", visualNote: "", caption: "", slides: null });
    expect(brief).toContain("Découpe le propos en autant de slides qu'il en faut, la première portant le texte ci-dessus.");
  });

  it("garde la mise en page figée sur un statique", () => {
    const brief = buildTemplateBrief(P1, { headline: "x", visualNote: "", caption: "", slides: null });
    expect(brief).toContain("sans changer la mise en page");
    expect(brief).not.toContain("NOMBRE de slides");
  });

  it("rappelle l'anatomie de la planche en puces, une par ligne, sans HTML", () => {
    const brief = buildTemplateBrief(P1, { headline: "x", visualNote: "", caption: "", slides: null });
    // Une puce PAR LIGNE : stripHtml normalise les blancs, sans sentinelle la
    // liste s'agglutinerait en « - a - b » sur une seule ligne.
    expect(brief).toContain("- surtitre discret en haut\n- la phrase en capitales");
    expect(brief).not.toMatch(/<\/?(ul|li|p)\b/);
  });

  it("reste utilisable sur un post encore vide", () => {
    const brief = buildTemplateBrief(P1, { headline: "", visualNote: "", caption: "", slides: null });
    expect(brief).toContain("(à écrire)");
  });
});

describe("le format vient du post, pas du type", () => {
  it("traite un P1 découpé en slides comme un carrousel", () => {
    // Cas réel : la punchline se publie aussi en carrousel, sans qu'on change
    // la doctrine du type.
    const brief = buildTemplateBrief(P1, {
      headline: "Vendredi, 19 h 30.",
      visualNote: "",
      caption: "",
      slides: [
        { n: 1, label: "la punchline" },
        { n: 2, label: "le constat" },
        { n: 3, label: "la question" },
      ],
    });
    expect(brief).toContain("3 slides prévues, à ajuster");
    // La planche P1 n'a qu'une mise en page : il n'y a rien à « garder », on
    // la décline — la longueur reste libre dans les deux cas.
    expect(brief).toContain("Décline la planche P1 · La punchline en carrousel");
    expect(brief).toContain("dont tu peux ajuster le nombre");
    expect(brief).toContain("2. le constat");
    expect(brief).not.toContain("statique, 1080 × 1350");
  });

  it("laisse un P1 sans slide en statique", () => {
    const brief = buildTemplateBrief(P1, { headline: "x", visualNote: "", caption: "", slides: [] });
    expect(brief).toContain("statique, 1080 × 1350");
    expect(brief).toContain("sans changer la mise en page");
  });

  it("garde un P2 en carrousel même sans slide décrite", () => {
    const brief = buildTemplateBrief(P2, { headline: "x", visualNote: "", caption: "", slides: null });
    expect(brief).toContain("Découpe le propos en autant de slides qu'il en faut,");
  });
});

describe("l'anatomie suit le format réel du post", () => {
  it("rappelle l'anatomie du carrousel dès qu'un type statique est découpé", () => {
    const brief = buildTemplateBrief(P4, {
      headline: "« Ça va me prendre des semaines. » → Un après-midi.",
      visualNote: "",
      caption: "",
      slides: [{ n: 1, label: "l'objection" }, { n: 2, label: "la réponse" }],
    });
    expect(brief).toContain("Décline la planche P4 · L'objection en carrousel");
    expect(brief).toContain("- slide 1 fond basilic : l'objection seule");
    // Celle du statique n'a plus rien à faire là : elle contredirait le
    // découpage qu'on vient de demander.
    expect(brief).not.toContain("surtitre « Ce qu'on me dit »");
  });

  it("garde l'anatomie statique du même type quand le post n'a pas de slide", () => {
    const brief = buildTemplateBrief(P4, { headline: "x", visualNote: "", caption: "", slides: null });
    expect(brief).toContain("sans changer la mise en page");
    expect(brief).toContain("- surtitre « Ce qu'on me dit »");
    expect(brief).not.toContain("slide 1 fond basilic");
  });

  it("retombe sur la structure quand le type n'a pas décrit de déclinaison", () => {
    // P2 est déjà un carrousel : sa `structure` EST l'anatomie du carrousel.
    const brief = buildTemplateBrief(P2, { headline: "x", visualNote: "", caption: "", slides: [{ n: 1, label: "une slide" }] });
    expect(brief).toContain("Garde la mise en page de chaque slide");
    expect(brief).toContain("- surtitre discret en haut");
  });

  describe("mockups", () => {
    const P2mockup: ContentPostTypeRow = {
      ...P2,
      structure: "<ul><li>slide 1 fond tomate</li><li>slides 2 et 3 fond crème, le mockup de la fonctionnalité posé à plat</li></ul>",
    };
    const P4mockup: ContentPostTypeRow = {
      ...P4,
      carouselStructure: "<ul><li>slide 1 fond basilic : l'objection seule</li><li>slide 3 fond crème : la preuve — un mockup de la fonctionnalité</li></ul>",
    };

    it("définit le mockup quand l'anatomie du type en parle — ni capture, ni téléphone", () => {
      const brief = buildTemplateBrief(P2mockup, { headline: "x", visualNote: "", caption: "", slides: [{ n: 1, label: "une slide" }] });
      expect(brief).toContain("MOCKUP — CE QUE ÇA VEUT DIRE ICI");
      expect(brief).toContain("Jamais de capture d'écran, jamais de téléphone");
    });

    it("ne le dit pas à une punchline, même quand sa note parle de capture", () => {
      const brief = buildTemplateBrief(P1, { headline: "x", visualNote: "Aucune icône, aucune capture.", caption: "", slides: null });
      expect(brief).not.toContain("MOCKUP");
    });

    it("suit l'anatomie réellement servie : le P4 en carrousel oui, le P4 statique non", () => {
      const carousel = buildTemplateBrief(P4mockup, { headline: "x", visualNote: "", caption: "", slides: [{ n: 1, label: "l'objection" }] });
      const statique = buildTemplateBrief(P4mockup, { headline: "x", visualNote: "", caption: "", slides: null });
      expect(carousel).toContain("MOCKUP — CE QUE ÇA VEUT DIRE ICI");
      expect(statique).not.toContain("MOCKUP");
    });
  });
});
