"use client";
import * as React from "react";
import { mergeExternal } from "@/lib/forneria/config-patch";

export type SaveState = "saved" | "dirty" | "saving" | "error";

/**
 * Auto-save d'un draft : toute modification est persistée automatiquement.
 * Texte → debounce ~900ms ; markImmediate(true) avant setDraft → sauvegarde immédiate (images, toggles de style).
 * Les saves sont sérialisées : jamais deux requêtes en parallèle (sinon écritures désordonnées côté serveur).
 * `save` reçoit aussi le dernier draft persisté : de quoi n'envoyer que ce qui a changé (config-patch.ts).
 * Une save refusée ne fait pas avancer cette base — ses changements repartent avec la suivante.
 */
export function useAutoSave<T>(draft: T, initial: T, save: (draft: T, lastSaved: T) => Promise<{ ok?: boolean } | void>, onSaved?: (ok: boolean) => void) {
  const [saveState, setSaveState] = React.useState<SaveState>("saved");
  const draftRef = React.useRef(draft);
  draftRef.current = draft;
  const saveRef = React.useRef(save);
  saveRef.current = save;
  const onSavedRef = React.useRef(onSaved);
  onSavedRef.current = onSaved;
  const savedRef = React.useRef<T>(initial); // dernier draft persisté
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const immediateRef = React.useRef(false);
  const inFlightRef = React.useRef(false);

  const persist = React.useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (inFlightRef.current) return; // la save en cours se relancera d'elle-même si le draft a changé
    inFlightRef.current = true;
    const d = draftRef.current;
    setSaveState("saving");
    const res = await saveRef.current(d, savedRef.current);
    inFlightRef.current = false;
    const ok = !res || res.ok !== false;
    if (ok) savedRef.current = d;
    if (draftRef.current !== d) {
      void persist(); // le draft a bougé pendant la requête → on repart aussitôt
      return;
    }
    setSaveState(ok ? "saved" : "error");
    onSavedRef.current?.(ok);
  }, []);

  React.useEffect(() => {
    if (draft === savedRef.current) return; // rien à sauvegarder
    setSaveState("dirty");
    const delay = immediateRef.current ? 0 : 900;
    immediateRef.current = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(persist, delay);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [draft, persist]);

  // Garde-fou : prévient si une sauvegarde est encore en attente au moment de quitter.
  React.useEffect(() => {
    const pending = saveState === "dirty" || saveState === "saving";
    if (!pending) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [saveState]);

  /** À appeler juste avant le setDraft dont la sauvegarde doit partir sans debounce. */
  const markImmediate = React.useCallback((v = true) => {
    immediateRef.current = v;
  }, []);

  /** Dernier draft persisté (ou rebasé). */
  const lastSaved = React.useCallback(() => savedRef.current, []);
  /** Tient `next` pour déjà persisté : un setDraft(next) qui suit ne déclenche aucune save. */
  const rebase = React.useCallback((next: T) => {
    savedRef.current = next;
  }, []);

  return { saveState, persist, markImmediate, lastSaved, rebase };
}

/**
 * Brouillon autosauvé d'une valeur que d'autres écrans changent aussi — la
 * config : l'interrupteur « Fermeture except. » de l'en-tête, l'assistant.
 * Quand une valeur fraîche arrive du serveur (router.refresh), les clés qu'il a
 * vu changer sans nous prennent sa valeur, dans le brouillon ET dans la base de
 * l'autosave (sinon la frappe suivante renverrait l'ancienne). Les autres
 * modifications locales en cours restent intactes. `project` : les clés que la
 * save envoie, sous leur forme envoyée (voir mergeExternal).
 */
export function useServerRebase<T extends object>(
  server: T,
  autosave: { lastSaved: () => T; rebase: (next: T) => void },
  setDraft: React.Dispatch<React.SetStateAction<T>>,
  project: (value: T) => Record<string, unknown>,
  onExternalChange?: () => void,
) {
  const deps = React.useRef({ autosave, setDraft, project, onExternalChange });
  deps.current = { autosave, setDraft, project, onExternalChange };
  React.useEffect(() => {
    const { autosave: a, setDraft: set, project: p, onExternalChange: notify } = deps.current;
    const base = a.lastSaved();
    const merged = mergeExternal(base, server, p);
    if (!merged) return;
    a.rebase(merged.base);
    // Brouillon propre : il devient la nouvelle base (même référence → pas de save).
    set((d) => (d === base ? merged.base : { ...d, ...merged.pick }));
    notify?.();
  }, [server]);
}
