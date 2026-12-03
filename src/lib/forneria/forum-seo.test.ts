import { describe, expect, it } from "vitest";
import {
  breadcrumbJsonLd,
  buildForumSitemapEntries,
  buildJobSitemapEntries,
  categoryTitle,
  forumCategoryJsonLd,
  forumHubJsonLd,
  forumTopicJsonLd,
  jobPostingJsonLd,
  jobsHubJsonLd,
  jsonLdScript,
  topicAbsoluteTitle,
  topicTitle,
  type ForumTopicLdInput,
  type JobPostingInput,
} from "./forum-seo";

const SITE = "https://forneria.fr";

describe("jsonLdScript", () => {
  it("échappe « < » pour qu'un </script> dans un message ne ferme pas la balise", () => {
    const out = jsonLdScript({ text: "bonjour </script><script>alert(1)</script>" });
    expect(out).not.toContain("</script>");
    expect(out).toContain("\\u003c/script>");
    expect(JSON.parse(out)).toEqual({ text: "bonjour </script><script>alert(1)</script>" });
  });
});

describe("breadcrumbJsonLd", () => {
  it("prépose Accueil sur l'apex nu et numérote les positions", () => {
    const ld = breadcrumbJsonLd(SITE, [
      { name: "Forum", path: "/forum" },
      { name: "La pause", path: "/forum/la-pause" },
    ]);
    expect(ld["@type"]).toBe("BreadcrumbList");
    expect(ld.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Accueil", item: "https://forneria.fr" },
      { "@type": "ListItem", position: 2, name: "Forum", item: "https://forneria.fr/forum" },
      { "@type": "ListItem", position: 3, name: "La pause", item: "https://forneria.fr/forum/la-pause" },
    ]);
  });

  it("tolère un slash final sur le domaine", () => {
    const ld = breadcrumbJsonLd("https://forneria.fr/", [{ name: "Forum", path: "/forum" }]);
    expect(ld.itemListElement[0].item).toBe("https://forneria.fr");
    expect(ld.itemListElement[1].item).toBe("https://forneria.fr/forum");
  });
});

describe("hub et catégorie", () => {
  it("le hub est une CollectionPage rattachée au site", () => {
    const ld = forumHubJsonLd(SITE);
    expect(ld["@type"]).toBe("CollectionPage");
    expect(ld.url).toBe("https://forneria.fr/forum");
    expect(ld.isPartOf).toEqual({ "@type": "WebSite", name: "Forneria", url: SITE });
    expect(ld.name.length).toBeGreaterThan(0);
  });

  it("la catégorie reprend son intro et son titre SEO", () => {
    const ld = forumCategoryJsonLd(SITE, { slug: "la-pause", name: "La pause", intro: "On souffle." });
    expect(ld["@type"]).toBe("CollectionPage");
    expect(ld.url).toBe("https://forneria.fr/forum/la-pause");
    expect(ld.name).toBe("La pause : le forum des pizzaiolos");
    expect(ld.description).toBe("On souffle.");
  });
});

describe("titres", () => {
  it("topicTitle suffixe la page à partir de 2", () => {
    expect(topicTitle({ title: "Ma pâte colle" })).toBe("Ma pâte colle");
    expect(topicTitle({ title: "Ma pâte colle" }, 1)).toBe("Ma pâte colle");
    expect(topicTitle({ title: "Ma pâte colle" }, 2)).toBe("Ma pâte colle — page 2");
    expect(topicAbsoluteTitle({ title: "Ma pâte colle" }, 3)).toBe("Ma pâte colle — page 3 · Forum Forneria");
    expect(categoryTitle("Camion pizza")).toBe("Camion pizza : le forum des pizzaiolos");
  });
});

function topicInput(overrides: Partial<ForumTopicLdInput> = {}): ForumTopicLdInput {
  const marco = { username: "marco-lyon", display_name: "Marco" };
  const julie = { username: "julie", display_name: "" };
  return {
    siteUrl: SITE,
    category: { slug: "pate-farines-empatement", name: "Pâte, farines & empâtement" },
    topic: {
      slug: "ma-pate-colle",
      title: "Ma pâte colle au plan de travail",
      created_at: "2026-09-01T10:00:00Z",
      updated_at: "2026-09-02T10:00:00Z",
      last_post_at: "2026-09-03T10:00:00Z",
      replies_count: 2,
      views_count: 40,
      accepted_post_id: null,
    },
    author: marco,
    opening: { body_text: "Elle colle <fort>.", body_html: "<p>Elle colle &lt;fort&gt;.</p>", likes_count: 3, created_at: "2026-09-01T10:00:00Z" },
    replies: [
      { id: "r1", body_text: "Moins d'eau.", created_at: "2026-09-02T10:00:00Z", likes_count: 5, author: julie },
      { id: "r2", body_text: "Plus de repos.", created_at: "2026-09-03T10:00:00Z", likes_count: 1, author: marco },
    ],
    ...overrides,
  };
}

describe("forumTopicJsonLd", () => {
  it("sans réponse acceptée : un DiscussionForumPosting avec auteur, compteurs et commentaires", () => {
    const ld = forumTopicJsonLd(topicInput());
    expect(ld["@type"]).toBe("DiscussionForumPosting");
    if (ld["@type"] !== "DiscussionForumPosting") throw new Error("forme inattendue");
    expect(ld.headline).toBe("Ma pâte colle au plan de travail");
    expect(ld.url).toBe("https://forneria.fr/forum/pate-farines-empatement/ma-pate-colle");
    expect(ld.datePublished).toBe("2026-09-01T10:00:00Z");
    expect(ld.dateModified).toBe("2026-09-03T10:00:00Z");
    expect(ld.author).toEqual({ "@type": "Person", name: "Marco", url: "https://forneria.fr/forum/membres/marco-lyon" });
    expect(ld.interactionStatistic).toEqual([
      { "@type": "InteractionCounter", interactionType: "https://schema.org/CommentAction", userInteractionCount: 2 },
      { "@type": "InteractionCounter", interactionType: "https://schema.org/LikeAction", userInteractionCount: 3 },
    ]);
    expect(ld.comment).toHaveLength(2);
    expect(ld.comment[0]).toMatchObject({
      "@type": "Comment",
      text: "Moins d'eau.",
      upvoteCount: 5,
      url: "https://forneria.fr/forum/pate-farines-empatement/ma-pate-colle#post-r1",
    });
    // Pas de nom affiché : le pseudo prend le relais.
    expect(ld.comment[0].author).toEqual({ "@type": "Person", name: "julie", url: "https://forneria.fr/forum/membres/julie" });
  });

  it("avec une réponse acceptée : une QAPage dont la question porte acceptedAnswer et les autres en suggestedAnswer", () => {
    const input = topicInput();
    const accepted = input.replies[0];
    const ld = forumTopicJsonLd({ ...input, topic: { ...input.topic, accepted_post_id: accepted.id }, acceptedReply: accepted });
    expect(ld["@type"]).toBe("QAPage");
    if (ld["@type"] !== "QAPage") throw new Error("forme inattendue");
    const q = ld.mainEntity;
    expect(q["@type"]).toBe("Question");
    expect(q.name).toBe("Ma pâte colle au plan de travail");
    expect(q.text).toBe("Elle colle <fort>.");
    expect(q.answerCount).toBe(2);
    expect(q.upvoteCount).toBe(3);
    expect(q.author.url).toBe("https://forneria.fr/forum/membres/marco-lyon");
    expect(q.acceptedAnswer).toMatchObject({
      "@type": "Answer",
      text: "Moins d'eau.",
      upvoteCount: 5,
      url: "https://forneria.fr/forum/pate-farines-empatement/ma-pate-colle#post-r1",
    });
    expect(q.suggestedAnswer).toHaveLength(1);
    expect(q.suggestedAnswer[0].url).toContain("#post-r2");
  });

  it("le script rendu ne contient aucun « < » brut venu des messages", () => {
    const script = jsonLdScript(forumTopicJsonLd(topicInput()));
    expect(script).not.toMatch(/<fort>/);
    expect(script).toContain("\\u003cfort>");
  });
});

describe("buildForumSitemapEntries", () => {
  const now = new Date("2026-09-22T00:00:00Z");

  it("hub, puis catégories, puis sujets, avec fréquences et priorités attendues", () => {
    const entries = buildForumSitemapEntries(
      SITE,
      [
        { slug: "la-pause", last_post_at: "2026-09-20T00:00:00Z" },
        { slug: "camion-pizza", last_post_at: null },
      ],
      [
        { slug: "a", category_slug: "la-pause", last_post_at: "2026-09-20T00:00:00Z", updated_at: "2026-09-10T00:00:00Z" },
        { slug: "b", category_slug: "la-pause", last_post_at: null, updated_at: "2026-09-11T00:00:00Z" },
      ],
      now,
    );
    expect(entries.map((e) => e.url)).toEqual([
      "https://forneria.fr/forum",
      "https://forneria.fr/forum/la-pause",
      "https://forneria.fr/forum/camion-pizza",
      "https://forneria.fr/forum/la-pause/a",
      "https://forneria.fr/forum/la-pause/b",
    ]);
    expect(entries[0]).toMatchObject({ changeFrequency: "daily", priority: 0.8, lastModified: now });
    expect(entries[1]).toMatchObject({ changeFrequency: "daily", priority: 0.7, lastModified: new Date("2026-09-20T00:00:00Z") });
    expect(entries[2].lastModified).toEqual(now);
    expect(entries[3]).toMatchObject({ changeFrequency: "weekly", priority: 0.6, lastModified: new Date("2026-09-20T00:00:00Z") });
    expect(entries[4].lastModified).toEqual(new Date("2026-09-11T00:00:00Z"));
  });

  it("ne contient que le hub quand le forum est vide", () => {
    expect(buildForumSitemapEntries(SITE, [], [], now)).toHaveLength(1);
  });
});

function offer(overrides: Partial<JobPostingInput> = {}): JobPostingInput {
  return {
    id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    slug: "pizzaiolo-lyon-69-a1b2c3",
    title: "Pizzaiolo confirmé (H/F)",
    description_html: "<p>Four à bois, 60 couverts.</p>",
    published_at: "2026-09-20T09:30:00+00:00",
    valid_through: "2026-10-20T09:30:00+00:00",
    contract: "cdi",
    work_time: "39 h",
    pizzeria_name: "Pizza Marco",
    pizzeria_website: "https://pizzamarco.fr",
    logo_url: null,
    address_line: "12 rue de la République",
    city: "Lyon",
    postal_code: "69002",
    salary_min: 2200,
    salary_max: 2500,
    salary_period: "month",
    contact_mode: "form",
    starts_at: "2026-11-01",
    ...overrides,
  };
}

describe("jobPostingJsonLd", () => {
  it("porte tous les champs que Google exige, aux bons formats", () => {
    const ld = jobPostingJsonLd(offer(), SITE);
    expect(ld["@type"]).toBe("JobPosting");
    expect(ld.title).toBe("Pizzaiolo confirmé (H/F)");
    expect(ld.description).toBe("<p>Four à bois, 60 couverts.</p>");
    expect(ld.datePosted).toBe("2026-09-20");
    expect(ld.validThrough).toBe("2026-10-20T09:30:00+00:00");
    expect(ld.employmentType).toBe("FULL_TIME");
    expect(ld.hiringOrganization).toEqual({ "@type": "Organization", name: "Pizza Marco", sameAs: "https://pizzamarco.fr" });
    expect(ld.jobLocation).toEqual({
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        streetAddress: "12 rue de la République",
        addressLocality: "Lyon",
        postalCode: "69002",
        addressCountry: "FR",
      },
    });
    expect(ld.baseSalary).toEqual({
      "@type": "MonetaryAmount",
      currency: "EUR",
      value: { "@type": "QuantitativeValue", minValue: 2200, maxValue: 2500, unitText: "MONTH" },
    });
    expect(ld.directApply).toBe(true);
    expect(ld.identifier).toEqual({ "@type": "PropertyValue", name: "Pizza Marco", value: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" });
    expect(ld.url).toBe("https://forneria.fr/forum/emploi/pizzaiolo-lyon-69-a1b2c3");
    expect(ld.jobStartDate).toBe("2026-11-01");
  });

  it("omet ce qui n'est pas renseigné plutôt que d'envoyer des null", () => {
    const ld = jobPostingJsonLd(
      offer({
        pizzeria_website: null,
        logo_url: null,
        address_line: null,
        salary_min: null,
        salary_max: null,
        starts_at: null,
        contact_mode: "phone",
      }),
      SITE,
    );
    expect(ld.hiringOrganization).toEqual({ "@type": "Organization", name: "Pizza Marco" });
    expect("streetAddress" in ld.jobLocation.address).toBe(false);
    expect("baseSalary" in ld).toBe(false);
    expect("jobStartDate" in ld).toBe(false);
    expect(ld.directApply).toBe(false);
  });

  it("mappe le contrat et le temps de travail sur employmentType, et le salaire partiel sur min ou max seul", () => {
    expect(jobPostingJsonLd(offer({ contract: "cdi", work_time: "temps partiel 20 h" }), SITE).employmentType).toBe("PART_TIME");
    expect(jobPostingJsonLd(offer({ contract: "apprentissage" }), SITE).employmentType).toBe("INTERN");
    expect(jobPostingJsonLd(offer({ contract: "extra_saison" }), SITE).employmentType).toBe("TEMPORARY");
    const hourly = jobPostingJsonLd(offer({ salary_min: 12, salary_max: null, salary_period: "hour" }), SITE);
    expect(hourly.baseSalary?.value).toEqual({ "@type": "QuantitativeValue", minValue: 12, unitText: "HOUR" });
    expect(jobPostingJsonLd(offer({ logo_url: "https://x.fr/logo.png", contact_mode: "both" }), SITE)).toMatchObject({
      hiringOrganization: { logo: "https://x.fr/logo.png" },
      directApply: true,
    });
  });
});

describe("emploi : hub et sitemap", () => {
  const now = new Date("2026-09-22T00:00:00Z");

  it("le hub emploi est une CollectionPage", () => {
    const ld = jobsHubJsonLd(SITE);
    expect(ld["@type"]).toBe("CollectionPage");
    expect(ld.url).toBe("https://forneria.fr/forum/emploi");
  });

  it("hub, départements puis annonces, avec fréquences et priorités attendues", () => {
    const entries = buildJobSitemapEntries(
      SITE,
      [{ slug: "pizzaiolo-lyon-69-a1b2c3", updated_at: "2026-09-20T00:00:00Z" }],
      ["69-rhone", "13-bouches-du-rhone"],
      now,
    );
    expect(entries.map((e) => e.url)).toEqual([
      "https://forneria.fr/forum/emploi",
      "https://forneria.fr/forum/emploi/departement/69-rhone",
      "https://forneria.fr/forum/emploi/departement/13-bouches-du-rhone",
      "https://forneria.fr/forum/emploi/pizzaiolo-lyon-69-a1b2c3",
    ]);
    expect(entries[0]).toMatchObject({ changeFrequency: "daily", priority: 0.8 });
    expect(entries[1]).toMatchObject({ changeFrequency: "daily", priority: 0.6, lastModified: now });
    expect(entries[3]).toMatchObject({ changeFrequency: "weekly", priority: 0.7, lastModified: new Date("2026-09-20T00:00:00Z") });
  });
});
