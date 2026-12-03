/**
 * Forneria — les voix du standard téléphonique.
 *
 * La base ne stocke qu'une CLÉ Forneria (`pizzeria.standard_voice`, défaut
 * « claire ») ; l'identifiant de voix du fournisseur (ElevenLabs aujourd'hui)
 * ne vit qu'ici. Changer de fournisseur, ou de voix chez le même fournisseur,
 * c'est modifier ce fichier — pas migrer les pizzerias. Le prénom sert à
 * l'agent pour se présenter (« Claire à l'appareil »).
 *
 * Les identifiants ElevenLabs sont ceux de trois voix françaises natives de
 * la Voice Library, ajoutées à « Mes voix » du workspace le 23/09/2026
 * (Claire – Customer service, Lucie – Support Agent, Marcel – Warm and
 * Conversational). Une variable NEXT_PUBLIC_STANDARD_VOICE_* permet d'en
 * changer sans redéployer le code.
 *
 * Module PUR : lu par le dashboard (liste de choix) et par le serveur (prompt).
 */

export type StandardVoice = {
  key: string;
  label: string;
  /** Prénom avec lequel l'assistant se présente. */
  firstName: string;
  /** voice_id ElevenLabs. */
  voiceId: string;
};

export const STANDARD_VOICES: readonly StandardVoice[] = [
  { key: "claire", label: "Claire — voix féminine, posée", firstName: "Claire", voiceId: process.env.NEXT_PUBLIC_STANDARD_VOICE_CLAIRE ?? "HuLbOdhRlvQQN8oPP0AJ" },
  { key: "lucie", label: "Lucie — voix féminine, chaleureuse", firstName: "Lucie", voiceId: process.env.NEXT_PUBLIC_STANDARD_VOICE_LUCIE ?? "YxrwjAKoUKULGd0g8K9Y" },
  { key: "marcel", label: "Marcel — voix masculine, chaleureuse", firstName: "Marcel", voiceId: process.env.NEXT_PUBLIC_STANDARD_VOICE_MARCEL ?? "kENkNtk0xyzG09WW40xE" },
];

export const DEFAULT_STANDARD_VOICE = STANDARD_VOICES[0];

export function isStandardVoice(value: unknown): value is string {
  return typeof value === "string" && STANDARD_VOICES.some((v) => v.key === value);
}

/** La voix d'une clé, ou la voix par défaut si la clé est inconnue (ancienne ou corrompue). */
export function voiceFor(key: string | null | undefined): StandardVoice {
  return STANDARD_VOICES.find((v) => v.key === key) ?? DEFAULT_STANDARD_VOICE;
}
