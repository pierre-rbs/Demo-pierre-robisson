import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { closeDangling, messagesForReplay, runnableToolUses, sanitizeAssistantContent, shouldRotate } from "./replay";

type Block = Anthropic.Beta.Messages.BetaContentBlock;
type Msg = Anthropic.Beta.Messages.BetaMessageParam;

const thinking = { type: "thinking", thinking: "", signature: "sig" } as unknown as Block;
const text = (t: string) => ({ type: "text", text: t, citations: null }) as unknown as Block;
const toolUse = (id: string) => ({ type: "tool_use", id, name: "lire_carte", input: {} }) as unknown as Block;
const fallback = { type: "fallback", from: { model: "claude-opus-5" }, to: { model: "claude-opus-4-8" } } as unknown as Block;

describe("sanitizeAssistantContent", () => {
  it("rejoue tout tel quel sans repli", () => {
    const content = [thinking, text("Je regarde"), toolUse("a")];
    expect(sanitizeAssistantContent(content)).toEqual(content);
  });

  it("retire réflexion et appels d'outils avant le dernier bloc fallback, garde le texte", () => {
    const content = [thinking, text("début"), toolUse("a"), fallback, thinking, toolUse("b")];
    expect(sanitizeAssistantContent(content).map((b) => b.type)).toEqual(["text", "fallback", "thinking", "tool_use"]);
  });
});

describe("runnableToolUses", () => {
  it("n'exécute que les appels qui suivent le dernier fallback", () => {
    expect(runnableToolUses([toolUse("a"), toolUse("b")]).map((b) => b.id)).toEqual(["a", "b"]);
    expect(runnableToolUses([toolUse("a"), fallback, toolUse("b")]).map((b) => b.id)).toEqual(["b"]);
  });
});

describe("closeDangling", () => {
  it("ferme un appel d'outil resté sans résultat", () => {
    const msgs: Msg[] = [
      { role: "user", content: "ça marche ?" },
      { role: "assistant", content: [toolUse("a")] as never },
      { role: "user", content: [{ type: "text", text: "et alors ?" }] },
    ];
    const out = closeDangling(msgs);
    const next = out[2].content as { type: string; tool_use_id?: string; is_error?: boolean }[];
    expect(next[0]).toMatchObject({ type: "tool_result", tool_use_id: "a", is_error: true });
    expect(next[1]).toMatchObject({ type: "text", text: "et alors ?" });
    expect(out).toHaveLength(3);
  });

  it("ajoute un message quand rien ne suit l'appel", () => {
    const out = closeDangling([{ role: "assistant", content: [toolUse("a")] as never }]);
    expect(out).toHaveLength(2);
    expect(out[1].role).toBe("user");
  });

  it("ne touche pas un échange complet", () => {
    const msgs: Msg[] = [
      { role: "assistant", content: [toolUse("a")] as never },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: "ok" }] },
    ];
    expect(closeDangling(msgs)).toEqual(msgs);
  });

  it("messagesForReplay met les tours bout à bout", () => {
    const out = messagesForReplay([{ messages: [{ role: "user", content: "a" }] }, { messages: [{ role: "assistant", content: "b" }] }]);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant"]);
  });
});

describe("shouldRotate", () => {
  const now = new Date("2026-09-24T12:00:00Z");
  const base = { now, lastTurnAt: "2026-09-24T11:00:00Z", turnCount: 3, conversationPizzeriaId: "p1", activePizzeriaId: "p1", conversationModel: "claude-opus-5", model: "claude-opus-5" };
  it("continue une conversation récente sur la même pizzeria", () => expect(shouldRotate(base)).toBe(false));
  it("repart de zéro après 6 h, au 30e tour, sur une autre pizzeria ou un autre modèle", () => {
    expect(shouldRotate({ ...base, lastTurnAt: "2026-09-24T05:00:00Z" })).toBe(true);
    expect(shouldRotate({ ...base, turnCount: 30 })).toBe(true);
    expect(shouldRotate({ ...base, activePizzeriaId: "p2" })).toBe(true);
    expect(shouldRotate({ ...base, model: "claude-sonnet-5" })).toBe(true);
  });
});
