import { describe, expect, it } from "vitest";
import {
  buildMediaPayload,
  facebookSkipReason,
  IG_MAX_ATTEMPTS,
  instagramAttempt,
  instagramRetryNote,
  isDue,
  isVideoUrl,
  parisInstant,
  publishGuard,
  rescheduleGuard,
  resolveFormat,
} from "./content-publish";
import type { ContentPostRow, ContentPostTypeRow } from "./content-types";

const type = (format: "statique" | "carrousel"): Pick<ContentPostTypeRow, "format"> => ({ format });

const post = (over: Partial<ContentPostRow> = {}): ContentPostRow => ({
  id: "p",
  scheduledFor: "2026-10-05",
  typeId: "P1",
  status: "pret",
  headline: "Au téléphone, personne ne vend le tiramisu.",
  visualNote: "",
  caption: "Une légende.",
  slides: null,
  publishedAt: null,
  permalink: "",
  notes: "",
  visualUrls: ["https://cdn.test/a.png"],
  format: null,
  storyboard: null,
  publishAt: null,
  publishState: "none",
  publishError: "",
  igMediaId: "",
  igContainerId: "",
  igChildIds: [],
  fbPostId: "",
  fbPermalink: "",
  ...over,
});

describe("resolveFormat", () => {
  it("suit le format explicite du post avant tout le reste", () => {
    expect(resolveFormat(post({ format: "animation", slides: [{ n: 1, label: "a" }] }), type("carrousel"))).toBe(
      "animation",
    );
    expect(resolveFormat(post({ format: "statique", slides: [{ n: 1, label: "a" }] }), type("carrousel"))).toBe(
      "statique",
    );
  });

  it("sans format explicite, des slides décrites font un carrousel", () => {
    expect(resolveFormat(post({ slides: [{ n: 1, label: "a" }] }), type("statique"))).toBe("carrousel");
  });

  it("sans format explicite, un post qui n'a qu'une vidéo est une animation", () => {
    expect(resolveFormat(post({ visualUrls: ["https://cdn.test/r.mp4"] }), type("statique"))).toBe("animation");
  });

  it("mais des slides décrites veulent dire carrousel, vidéo ou pas", () => {
    expect(
      resolveFormat(
        post({ visualUrls: ["https://cdn.test/r.mp4"], slides: [{ n: 1, label: "a" }] }),
        type("statique"),
      ),
    ).toBe("carrousel");
  });

  it("sans format ni slides, le type fait foi", () => {
    expect(resolveFormat(post(), type("carrousel"))).toBe("carrousel");
    expect(resolveFormat(post(), type("statique"))).toBe("statique");
  });
});

describe("isVideoUrl", () => {
  it("reconnaît une vidéo, y compris derrière une query string", () => {
    expect(isVideoUrl("https://cdn.test/reel.mp4")).toBe(true);
    expect(isVideoUrl("https://cdn.test/reel.MOV?token=1")).toBe(true);
    expect(isVideoUrl("https://cdn.test/planche.png")).toBe(false);
  });
});

describe("publishGuard", () => {
  it("laisse passer un statique prêt avec un visuel", () => {
    expect(publishGuard(post(), type("statique"))).toBeNull();
  });

  it("refuse un post qui n'est pas prêt", () => {
    expect(publishGuard(post({ status: "a_faire" }), type("statique"))).toMatch(/Prêt/);
  });

  it("refuse une légende vide ou trop longue", () => {
    expect(publishGuard(post({ caption: "   " }), type("statique"))).toMatch(/légende est vide/);
    expect(publishGuard(post({ caption: "x".repeat(2201) }), type("statique"))).toMatch(/2200/);
  });

  it("refuse un post sans visuel", () => {
    expect(publishGuard(post({ visualUrls: [] }), type("statique"))).toMatch(/Aucun visuel/);
  });

  it("veut au moins deux visuels et au plus dix pour un carrousel", () => {
    const urls = (n: number) => Array.from({ length: n }, (_, i) => `https://cdn.test/${i}.png`);
    expect(publishGuard(post({ format: "carrousel", visualUrls: urls(1) }), type("statique"))).toMatch(/deux visuels/);
    expect(publishGuard(post({ format: "carrousel", visualUrls: urls(11) }), type("statique"))).toMatch(/10 visuels/);
    expect(publishGuard(post({ format: "carrousel", visualUrls: urls(4) }), type("statique"))).toBeNull();
  });

  it("veut une vidéo pour une animation, et la refuse dans un statique déclaré", () => {
    expect(publishGuard(post({ format: "animation" }), type("statique"))).toMatch(/\.mp4/);
    expect(
      publishGuard(post({ format: "animation", visualUrls: ["https://cdn.test/r.mp4"] }), type("statique")),
    ).toBeNull();
    expect(
      publishGuard(post({ format: "statique", visualUrls: ["https://cdn.test/r.mp4"] }), type("statique")),
    ).toMatch(/Animation/);
    // Sans format déclaré, une vidéo seule EST une animation : rien à signaler.
    expect(publishGuard(post({ visualUrls: ["https://cdn.test/r.mp4"] }), type("statique"))).toBeNull();
  });

  it("laisse un carrousel mélanger photos et vidéos", () => {
    const mixed = ["https://cdn.test/1.png", "https://cdn.test/2.mp4", "https://cdn.test/3.png"];
    expect(publishGuard(post({ format: "carrousel", visualUrls: mixed }), type("statique"))).toBeNull();
    const videosOnly = ["https://cdn.test/1.mp4", "https://cdn.test/2.mov"];
    expect(publishGuard(post({ format: "carrousel", visualUrls: videosOnly }), type("statique"))).toBeNull();
  });
});

describe("rescheduleGuard", () => {
  /** Un post tel qu'il est APRÈS un envoi réussi : publié, ses deux ids posés. */
  const sent = (over: Partial<ContentPostRow> = {}) =>
    post({ status: "publie", publishState: "sent", igMediaId: "ig_1", fbPostId: "fb_1", ...over });

  it("laisse reprogrammer un post parti sur les deux réseaux", () => {
    expect(rescheduleGuard(sent(), type("statique"))).toBeNull();
  });

  it("laisse reprogrammer un post parti sur un seul réseau", () => {
    expect(rescheduleGuard(sent({ fbPostId: "" }), type("statique"))).toBeNull();
    expect(rescheduleGuard(sent({ igMediaId: "" }), type("statique"))).toBeNull();
  });

  it("ne regarde pas le statut éditorial, qui vaut « publié » à ce stade", () => {
    // publishGuard, lui, refuserait — c'est toute la raison des deux gardes.
    expect(publishGuard(sent(), type("statique"))).toMatch(/Prêt/);
    expect(rescheduleGuard(sent(), type("statique"))).toBeNull();
  });

  it("refuse un post qui n'est pas parti", () => {
    expect(rescheduleGuard(sent({ publishState: "none" }), type("statique"))).toMatch(/déjà envoyé/);
    expect(rescheduleGuard(sent({ publishState: "queued" }), type("statique"))).toMatch(/déjà envoyé/);
    expect(rescheduleGuard(sent({ publishState: "failed" }), type("statique"))).toMatch(/déjà envoyé/);
  });

  it("refuse pendant l'envoi : le média est entre les mains de Meta", () => {
    expect(rescheduleGuard(sent({ publishState: "sending" }), type("statique"))).toMatch(/en cours/);
  });

  it("refuse un « envoyé » sans rien en ligne à remplacer", () => {
    expect(rescheduleGuard(sent({ igMediaId: "", fbPostId: "" }), type("statique"))).toMatch(/aucune publication/);
  });

  it("refuse un média devenu impubliable depuis, comme la première fois", () => {
    expect(rescheduleGuard(sent({ caption: "  " }), type("statique"))).toMatch(/légende est vide/);
    expect(rescheduleGuard(sent({ visualUrls: [] }), type("statique"))).toMatch(/Aucun visuel/);
    expect(rescheduleGuard(sent({ format: "carrousel" }), type("statique"))).toMatch(/deux visuels/);
  });
});

describe("buildMediaPayload", () => {
  it("un statique ne part qu'avec son premier visuel", () => {
    const p = buildMediaPayload(post({ visualUrls: ["https://a.test/1.png", "https://a.test/2.png"] }), type("statique"));
    expect(p).toEqual({ kind: "image", url: "https://a.test/1.png", caption: "Une légende." });
  });

  it("un carrousel garde l'ordre et s'arrête à dix", () => {
    const urls = Array.from({ length: 12 }, (_, i) => `https://a.test/${i}.png`);
    const p = buildMediaPayload(post({ format: "carrousel", visualUrls: urls }), type("statique"));
    expect(p.kind).toBe("carousel");
    if (p.kind !== "carousel") throw new Error("carrousel attendu");
    expect(p.items).toHaveLength(10);
    expect(p.items[0]).toEqual({ url: "https://a.test/0.png", video: false });
  });

  it("un carrousel dit lesquels de ses éléments sont des vidéos", () => {
    const p = buildMediaPayload(
      post({ format: "carrousel", visualUrls: ["https://a.test/1.png", "https://a.test/2.mp4"] }),
      type("statique"),
    );
    if (p.kind !== "carousel") throw new Error("carrousel attendu");
    expect(p.items).toEqual([
      { url: "https://a.test/1.png", video: false },
      { url: "https://a.test/2.mp4", video: true },
    ]);
  });

  it("une animation part en reel", () => {
    const p = buildMediaPayload(post({ format: "animation", visualUrls: ["https://a.test/r.mp4"] }), type("statique"));
    expect(p).toEqual({ kind: "reel", url: "https://a.test/r.mp4", caption: "Une légende." });
  });
});

describe("facebookSkipReason", () => {
  const carousel = (urls: string[]) =>
    buildMediaPayload(post({ format: "carrousel", visualUrls: urls }), type("carrousel"));

  it("ferme Facebook dès qu'une vidéo entre dans l'album", () => {
    expect(facebookSkipReason(carousel(["https://cdn.test/a.png", "https://cdn.test/b.mp4"]))).toContain("Instagram seul");
    expect(facebookSkipReason(carousel(["https://cdn.test/a.mov", "https://cdn.test/b.mp4"]))).toContain("Instagram seul");
  });

  it("laisse passer un carrousel d'images", () => {
    expect(facebookSkipReason(carousel(["https://cdn.test/a.png", "https://cdn.test/b.png"]))).toBeNull();
  });

  it("laisse passer une animation : une vidéo seule est un post Facebook valable", () => {
    const reel = buildMediaPayload(post({ format: "animation", visualUrls: ["https://cdn.test/r.mp4"] }), type("statique"));
    expect(facebookSkipReason(reel)).toBeNull();
  });

  it("laisse passer un statique", () => {
    expect(facebookSkipReason(buildMediaPayload(post(), type("statique")))).toBeNull();
  });
});

describe("isDue", () => {
  it("compare les instants ISO sans se soucier du fuseau", () => {
    expect(isDue(post({ publishAt: "2026-10-05T17:30:00.000Z" }), "2026-10-05T17:30:00.000Z")).toBe(true);
    expect(isDue(post({ publishAt: "2026-10-05T17:31:00.000Z" }), "2026-10-05T17:30:00.000Z")).toBe(false);
    expect(isDue(post({ publishAt: null }), "2026-10-05T17:30:00.000Z")).toBe(false);
  });
});

describe("parisInstant", () => {
  it("convertit une heure de Paris en instant UTC, été comme hiver", () => {
    // Heure d'été : Paris = UTC+2.
    expect(parisInstant("2026-10-05", "19:30")).toBe("2026-10-05T17:30:00.000Z");
    // Heure d'hiver : Paris = UTC+1.
    expect(parisInstant("2026-12-05", "19:30")).toBe("2026-12-05T18:30:00.000Z");
  });

  it("accepte la notation française « 19 h 30 »", () => {
    expect(parisInstant("2026-10-05", "19h30")).toBe("2026-10-05T17:30:00.000Z");
  });

  it("refuse ce qui n'est pas une heure", () => {
    expect(parisInstant("2026-10-05", "19:30:00")).toBeNull();
    expect(parisInstant("2026-10-05", "25:00")).toBeNull();
    expect(parisInstant("2026-10-05", "midi")).toBeNull();
  });
});

describe("nouveaux essais Instagram", () => {
  const reason = "Instagram a rejeté le média : Error: Media upload has failed with error code 2207032";

  it("un envoi qui démarre en est à son premier essai", () => {
    expect(instagramAttempt(null)).toBe(1);
    expect(instagramAttempt("")).toBe(1);
    // Une erreur d'un envoi passé n'est pas un compte d'essais.
    expect(instagramAttempt("Instagram : le média a expiré avant d'être publié.")).toBe(1);
  });

  it("le conteneur mort du premier essai ouvre le deuxième, raison comprise", () => {
    const note = instagramRetryNote("", reason);
    expect(note).toBe(
      `Essai 2 sur ${IG_MAX_ATTEMPTS} — ${reason}. Nouvel envoi Instagram avec un média neuf.`,
    );
    expect(instagramAttempt(note)).toBe(2);
  });

  it("ne double pas le point d'une raison qui en porte déjà un", () => {
    expect(instagramRetryNote(null, "le média a expiré avant d'être publié.")).toBe(
      `Essai 2 sur ${IG_MAX_ATTEMPTS} — le média a expiré avant d'être publié. Nouvel envoi Instagram avec un média neuf.`,
    );
  });

  it("s'arrête après le dernier essai", () => {
    let note: string | null = "";
    const notes: string[] = [];
    while ((note = instagramRetryNote(note, reason))) notes.push(note);
    expect(notes).toHaveLength(IG_MAX_ATTEMPTS - 1);
    expect(instagramAttempt(notes.at(-1))).toBe(IG_MAX_ATTEMPTS);
  });
});
