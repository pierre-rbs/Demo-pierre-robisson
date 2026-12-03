import { describe, expect, it } from "vitest";
import {
  USD_TO_EUR,
  gptImageCostEur,
  menuImportCostEur,
  serpApiCostEur,
  parseMerciFacteurPrice,
  claudeHaiku45CostEur,
  claudeTurnCostEur,
  elevenLabsCreditsCostEur,
  twilioInboundCostEur,
  twilioFrNumberMonthlyCostEur,
  twilioSmsCostEur,
} from "./api-pricing";

describe("gptImageCostEur", () => {
  it("valorise un usage réel (détail texte/image) au tarif gpt-image-2.6 par type de token", () => {
    // 1000 texte ×5$ + 2000 image ×8$ + 4160 output ×30$ = 0,1458 $
    const cost = gptImageCostEur({
      input_tokens: 3000,
      output_tokens: 4160,
      input_tokens_details: { text_tokens: 1000, image_tokens: 2000 },
    });
    expect(cost).toBeCloseTo(((1000 * 5 + 2000 * 8 + 4160 * 30) / 1_000_000) * USD_TO_EUR, 4);
  });

  it("sans détail input, compte tout l'input au tarif image (majorant)", () => {
    const cost = gptImageCostEur({ input_tokens: 2000, output_tokens: 0 });
    expect(cost).toBeCloseTo(((2000 * 8) / 1_000_000) * USD_TO_EUR, 4);
  });

  it("retourne null si l'usage est absent ou vide", () => {
    expect(gptImageCostEur(null)).toBeNull();
    expect(gptImageCostEur(undefined)).toBeNull();
    expect(gptImageCostEur({ input_tokens: 0, output_tokens: 0 })).toBeNull();
  });
});

describe("menuImportCostEur", () => {
  it("valorise input et output aux tarifs gpt-5.6-terra", () => {
    const cost = menuImportCostEur({ input_tokens: 100_000, output_tokens: 10_000 });
    expect(cost).toBeCloseTo(((100_000 * 2 + 10_000 * 12) / 1_000_000) * USD_TO_EUR, 4);
  });

  it("retourne null si l'usage est absent ou vide", () => {
    expect(menuImportCostEur(null)).toBeNull();
    expect(menuImportCostEur({})).toBeNull();
  });
});

describe("serpApiCostEur", () => {
  it("multiplie le forfait par recherche", () => {
    expect(serpApiCostEur(10)).toBeCloseTo(10 * 0.015 * USD_TO_EUR, 4);
  });

  it("0 ou valeurs invalides → 0", () => {
    expect(serpApiCostEur(0)).toBe(0);
    expect(serpApiCostEur(-3)).toBe(0);
    expect(serpApiCostEur(Number.NaN)).toBe(0);
  });
});

describe("parseMerciFacteurPrice", () => {
  it("parse les montants en point ou en virgule", () => {
    expect(parseMerciFacteurPrice({ total: { ht: "1.35", ttc: "1.62" } })).toEqual({ ht: 1.35, ttc: 1.62 });
    expect(parseMerciFacteurPrice({ total: { ht: "1,35", ttc: "1,62" } })).toEqual({ ht: 1.35, ttc: 1.62 });
    expect(parseMerciFacteurPrice({ total: { ht: 1.35, ttc: 1.62 } })).toEqual({ ht: 1.35, ttc: 1.62 });
  });

  it("structure absente ou illisible → null, jamais d'exception", () => {
    expect(parseMerciFacteurPrice(undefined)).toBeNull();
    expect(parseMerciFacteurPrice(null)).toBeNull();
    expect(parseMerciFacteurPrice("1.35")).toBeNull();
    expect(parseMerciFacteurPrice({})).toBeNull();
    expect(parseMerciFacteurPrice({ total: { ht: "abc", ttc: "1.62" } })).toBeNull();
    expect(parseMerciFacteurPrice({ total: { ht: "1.35" } })).toBeNull();
  });
});

describe("claudeHaiku45CostEur", () => {
  it("valorise input et output aux tarifs Anthropic, convertis en euros", () => {
    // 1M input à 1 $ + 1M output à 5 $ = 6 $ → 5,52 € au taux fixe 0,92.
    expect(claudeHaiku45CostEur({ input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(5.52, 4);
    // Un tour de chat réaliste : 2 500 tokens de contexte, 400 de réponse.
    expect(claudeHaiku45CostEur({ input_tokens: 2_500, output_tokens: 400 })).toBeCloseTo(0.0041, 4);
  });

  it("renvoie null quand l'usage est absent ou vide — rien à journaliser", () => {
    expect(claudeHaiku45CostEur(null)).toBeNull();
    expect(claudeHaiku45CostEur(undefined)).toBeNull();
    expect(claudeHaiku45CostEur({})).toBeNull();
    expect(claudeHaiku45CostEur({ input_tokens: 0, output_tokens: 0 })).toBeNull();
  });

  it("compte un appel dont seul l'input est facturé", () => {
    expect(claudeHaiku45CostEur({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(0.92, 4);
  });
});

describe("standard téléphonique", () => {
  it("valorise les crédits ElevenLabs, et rien sans crédits", () => {
    expect(elevenLabsCreditsCostEur(1000)).toBeCloseTo(0.2024, 4);
    expect(elevenLabsCreditsCostEur(0)).toBeNull();
    expect(elevenLabsCreditsCostEur(null)).toBeNull();
  });
  it("facture Twilio à la minute entamée", () => {
    expect(twilioInboundCostEur(61)).toBeCloseTo(2 * 0.01 * USD_TO_EUR, 6);
    expect(twilioInboundCostEur(60)).toBeCloseTo(0.01 * USD_TO_EUR, 6);
    expect(twilioInboundCostEur(0)).toBeNull();
  });
  it("numéro et SMS", () => {
    expect(twilioFrNumberMonthlyCostEur()).toBeCloseTo(1.35 * USD_TO_EUR, 6);
    expect(twilioSmsCostEur(1)).toBeCloseTo(0.08 * USD_TO_EUR, 6);
    expect(twilioSmsCostEur(undefined)).toBeCloseTo(0.08 * USD_TO_EUR, 6);
    expect(twilioSmsCostEur(2)).toBeCloseTo(0.16 * USD_TO_EUR, 6);
  });
});

describe("claudeTurnCostEur", () => {
  it("valorise Opus 5 avec lecture et écriture de cache (5 min / 1 h)", () => {
    // entrée 1000 + lecture 10 000 ×0,1 + écriture 5 min 2000 ×1,25 + 1 h 4000 ×2
    // = 1000 + 1000 + 2500 + 8000 = 12 500 unités ×5 $ ; sortie 500 ×25 $.
    const cost = claudeTurnCostEur([
      {
        model: "claude-opus-5",
        usage: {
          input_tokens: 1000,
          output_tokens: 500,
          cache_read_input_tokens: 10_000,
          cache_creation_input_tokens: 6000,
          cache_creation: { ephemeral_5m_input_tokens: 2000, ephemeral_1h_input_tokens: 4000 },
        },
      },
    ]);
    const usd = (12_500 * 5 + 500 * 25) / 1_000_000;
    expect(cost).toBeCloseTo(Math.round(usd * USD_TO_EUR * 10_000) / 10_000, 4);
  });

  it("somme les requêtes d'un tour et compte chaque itération au tarif de son modèle", () => {
    const cost = claudeTurnCostEur([
      { model: "claude-opus-5", usage: { input_tokens: 1000, output_tokens: 100 } },
      {
        model: "claude-opus-5",
        usage: {
          input_tokens: 3000,
          output_tokens: 300,
          iterations: [
            { model: "claude-opus-5", input_tokens: 1000, output_tokens: 0 },
            { model: "claude-sonnet-5", input_tokens: 2000, output_tokens: 300 },
          ],
        },
      },
    ]);
    const usd = (1000 * 5 + 100 * 25 + 1000 * 5 + 2000 * 2 + 300 * 10) / 1_000_000;
    expect(cost).toBeCloseTo(Math.round(usd * USD_TO_EUR * 10_000) / 10_000, 4);
  });

  it("compte un modèle inconnu au plus cher, et rien sans usage", () => {
    const unknown = claudeTurnCostEur([{ model: "claude-mystere-9", usage: { input_tokens: 1_000_000, output_tokens: 0 } }]);
    expect(unknown).toBeCloseTo(10 * USD_TO_EUR, 4);
    expect(claudeTurnCostEur([{ model: "claude-opus-5", usage: null }])).toBeNull();
    expect(claudeTurnCostEur([{ model: "claude-opus-5", usage: { input_tokens: 0, output_tokens: 0 } }])).toBeNull();
  });
});
