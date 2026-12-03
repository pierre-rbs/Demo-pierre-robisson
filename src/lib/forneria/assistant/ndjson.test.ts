import { describe, expect, it } from "vitest";
import { createNdjsonDecoder, encodeEvent } from "./ndjson";

describe("NDJSON", () => {
  it("recompose les événements coupés entre deux morceaux", () => {
    const wire = encodeEvent({ type: "text", delta: "Bonjour" }) + encodeEvent({ type: "status", label: "Je regarde ta carte…" }) + encodeEvent({ type: "done" });
    const decoder = createNdjsonDecoder();
    const events = [...decoder.push(wire.slice(0, 10)), ...decoder.push(wire.slice(10, 50)), ...decoder.push(wire.slice(50)), ...decoder.flush()];
    expect(events).toEqual([{ type: "text", delta: "Bonjour" }, { type: "status", label: "Je regarde ta carte…" }, { type: "done" }]);
  });

  it("ignore une ligne illisible et lit la dernière ligne sans retour", () => {
    const decoder = createNdjsonDecoder();
    expect(decoder.push("{pas du json}\n")).toEqual([]);
    decoder.push('{"type":"done"}');
    expect(decoder.flush()).toEqual([{ type: "done" }]);
  });
});
