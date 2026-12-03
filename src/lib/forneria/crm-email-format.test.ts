import { describe, expect, it } from "vitest";
import {
  CRM_ATTACHMENT_MAX_BYTES,
  CRM_ATTACHMENT_TOTAL_BYTES,
  crmAttachmentProblem,
  crmEmailDocument,
  emailHtmlToText,
  ensureUnsubscribeFooter,
} from "./crm-email-format";

describe("crmEmailDocument", () => {
  it("enveloppe le fragment dans un document complet sobre", () => {
    const doc = crmEmailDocument("<p>Bonjour <strong>Tony</strong></p>");
    expect(doc).toContain("<!doctype html>");
    expect(doc).toContain("<p>Bonjour <strong>Tony</strong></p>");
    expect(doc).toContain("max-width:600px");
    // Pas de layout marketing : ni carte crème, ni bouton.
    expect(doc).not.toContain("#f6f3ee");
    expect(doc).not.toContain("border-radius");
  });
});

describe("emailHtmlToText", () => {
  it("déplie les liens en « libellé (url) »", () => {
    expect(emailHtmlToText('<p>Voir <a href="https://x.fr/a">le site</a></p>')).toBe(
      "Voir le site (https://x.fr/a)"
    );
  });

  it("garde l'url seule quand le libellé est l'url", () => {
    expect(emailHtmlToText('<p><a href="https://x.fr/a">https://x.fr/a</a></p>')).toBe("https://x.fr/a");
  });

  it("met paragraphes, <br> et listes sur leurs lignes", () => {
    const text = emailHtmlToText("<p>Un<br>Deux</p><ul><li>A</li><li>B</li></ul><p>Fin</p>");
    expect(text).toBe("Un\nDeux\n\n- A\n- B\n\nFin");
  });

  it("retire les balises restantes et décode les entités", () => {
    expect(emailHtmlToText("<p><em>3 &lt; 4 &amp; 5 &gt; 2&nbsp;!</em></p>")).toBe("3 < 4 & 5 > 2 !");
  });

  it("compacte les lignes vides en excès", () => {
    expect(emailHtmlToText("<p>Un</p><p></p><p>Deux</p>")).toBe("Un\n\nDeux");
  });
});

describe("ensureUnsubscribeFooter", () => {
  const url = "https://forneria.fr/api/prospect/unsubscribe?token=abc";

  it("ajoute le pied quand le lien est absent", () => {
    const out = ensureUnsubscribeFooter("<p>Bonjour</p>", url);
    expect(out).toContain("<p>Bonjour</p>");
    expect(out).toContain(`<a href="${url}">`);
    expect(out).toContain("Vous ne souhaitez plus recevoir");
  });

  it("ne double pas le pied quand le lien est déjà là (templates)", () => {
    const withLink = `<p>Bonjour</p><p>Vous ne souhaitez plus recevoir de message de ma part : <a href="${url}">${url}</a></p>`;
    expect(ensureUnsubscribeFooter(withLink, url)).toBe(withLink);
  });
});

describe("crmAttachmentProblem", () => {
  it("accepte un PDF sous les caps", () => {
    expect(crmAttachmentProblem({ name: "menu.pdf", type: "application/pdf", size: 1024 }, 0)).toBeNull();
  });

  it("refuse un MIME hors liste", () => {
    expect(crmAttachmentProblem({ name: "a.exe", type: "application/x-msdownload", size: 10 }, 0)).toContain(
      "format non accepté"
    );
  });

  it("refuse un fichier au-delà de 5 Mo", () => {
    expect(
      crmAttachmentProblem({ name: "gros.pdf", type: "application/pdf", size: CRM_ATTACHMENT_MAX_BYTES + 1 }, 0)
    ).toContain("dépasse 5 Mo");
  });

  it("refuse quand le total dépasse 7 Mo", () => {
    expect(
      crmAttachmentProblem(
        { name: "ok.pdf", type: "application/pdf", size: 3 * 1024 * 1024 },
        CRM_ATTACHMENT_TOTAL_BYTES - 2 * 1024 * 1024
      )
    ).toContain("7 Mo au total");
  });
});
