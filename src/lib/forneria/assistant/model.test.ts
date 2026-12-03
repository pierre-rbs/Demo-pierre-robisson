import { describe, expect, it } from "vitest";
import { DEFAULT_ASSISTANT_MODEL, assistantModel, requestProfile } from "./model";

describe("modèle de l'assistant", () => {
  it("Sonnet 5.5 par défaut, surchargeable", () => {
    expect(DEFAULT_ASSISTANT_MODEL).toBe("claude-sonnet-5-5");
    expect(assistantModel(undefined)).toBe(DEFAULT_ASSISTANT_MODEL);
    expect(assistantModel(" claude-opus-5 ")).toBe("claude-opus-5");
  });

  it("n'envoie que ce que chaque modèle accepte", () => {
    expect(requestProfile("claude-sonnet-5-5")).toMatchObject({ fallbacks: "default", betas: ["server-side-fallback-2026-07-01"], thinking: { type: "adaptive" }, output_config: { effort: "medium" } });
    expect(requestProfile("claude-opus-5")).toMatchObject({ fallbacks: "default", betas: ["server-side-fallback-2026-07-01"], output_config: { effort: "medium" } });
    expect(requestProfile("claude-sonnet-5").fallbacks).toBeUndefined();
    expect(requestProfile("claude-haiku-4-5")).toEqual({ betas: [] });
  });
});
