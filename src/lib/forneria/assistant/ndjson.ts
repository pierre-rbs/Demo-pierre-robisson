/**
 * Forneria — le flux de l'assistant : un événement JSON par ligne (NDJSON).
 * Plus simple que SSE à lire depuis un fetch : on découpe sur « \n », et une
 * ligne coupée entre deux morceaux attend le morceau suivant.
 */
import type { AssistantEvent } from "./types";

export function encodeEvent(event: AssistantEvent): string {
  return `${JSON.stringify(event)}\n`;
}

/** Décodeur incrémental : `push(morceau)` rend les événements complets reçus. */
export function createNdjsonDecoder() {
  let buffer = "";
  const parse = (line: string): AssistantEvent[] => {
    const trimmed = line.trim();
    if (!trimmed) return [];
    try {
      return [JSON.parse(trimmed) as AssistantEvent];
    } catch {
      return []; // ligne corrompue : ignorée plutôt que de casser le flux
    }
  };
  return {
    push(chunk: string): AssistantEvent[] {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      return lines.flatMap(parse);
    },
    /** Fin du flux : la dernière ligne, si elle n'avait pas de « \n ». */
    flush(): AssistantEvent[] {
      const rest = buffer;
      buffer = "";
      return parse(rest);
    },
  };
}
