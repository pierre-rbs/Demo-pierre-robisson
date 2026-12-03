"use client";
/**
 * Forneria — compte une vue du sujet, une fois par onglet (sessionStorage),
 * via la fonction forum_topic_touch_views. Ne rend rien ; une erreur réseau
 * est silencieuse, un compteur de vues ne mérite pas un toast.
 */
import * as React from "react";
import { createClient } from "@/lib/supabase/client";

export function ViewBeacon({ topicId }: { topicId: string }) {
  React.useEffect(() => {
    const key = `forum:viewed:${topicId}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      /* navigation privée : on compte quand même, une fois par chargement */
    }
    void createClient().rpc("forum_topic_touch_views", { p_topic: topicId });
  }, [topicId]);
  return null;
}
