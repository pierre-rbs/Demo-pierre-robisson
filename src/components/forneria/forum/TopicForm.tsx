"use client";
/**
 * Forneria — ouvrir un sujet : un titre (8 à 160 caractères, avec le
 * compteur), une rubrique, le message. À la publication, direction le sujet.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { createForumTopic } from "@/lib/forneria/actions/forum";
import { Input, Select } from "../ui";
import { ForumComposer } from "./ForumComposer";
import { useForumGuard } from "./forumClient";
import { SimilarTopicsHint } from "./SimilarTopicsHint";

const TITLE_MIN = 8;
const TITLE_MAX = 160;
const TITLE_ID = "forum-topic-title";

export function TopicForm({
  categories,
  preselected,
  initialTitle = "",
}: {
  categories: { slug: string; name: string }[];
  preselected?: string;
  /** Pré-rempli depuis « Pose la question » du comptoir (/forum/nouveau?titre=…). */
  initialTitle?: string;
}) {
  const router = useRouter();
  const { fail } = useForumGuard();
  const [title, setTitle] = React.useState(initialTitle.slice(0, TITLE_MAX));
  const [category, setCategory] = React.useState(preselected && categories.some((c) => c.slug === preselected) ? preselected : (categories[0]?.slug ?? ""));
  const trimmed = title.trim();
  const titleError = trimmed.length > 0 && trimmed.length < TITLE_MIN ? `Encore ${TITLE_MIN - trimmed.length} caractères : un titre trop court n'aide personne à te retrouver.` : undefined;

  async function submit(html: string): Promise<boolean> {
    if (trimmed.length < TITLE_MIN) {
      toast.error("Donne un titre à ton sujet, huit caractères au moins.");
      document.getElementById(TITLE_ID)?.focus();
      return false;
    }
    if (!category) {
      toast.error("Choisis une rubrique.");
      return false;
    }
    const res = await createForumTopic({ categorySlug: category, title: trimmed, html });
    if (!res.ok) {
      fail(res);
      return false;
    }
    toast.success("Sujet ouvert. Les réponses arrivent par email si tu le suis.");
    router.push(res.path);
    return true;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <Input
        id={TITLE_ID}
        label="Le titre"
        placeholder="Ex. : four électrique ou gaz pour 80 pizzas par soir ?"
        value={title}
        maxLength={TITLE_MAX}
        onChange={(e) => setTitle(e.target.value)}
        error={titleError}
        hint={titleError ? undefined : `${trimmed.length} / ${TITLE_MAX} — formule-le comme tu le dirais au comptoir.`}
        autoFocus
      />
      <SimilarTopicsHint text={title} />
      <Select id="forum-topic-category" label="La rubrique" value={category} onChange={(e) => setCategory(e.target.value)}>
        {categories.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
          </option>
        ))}
      </Select>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Le message</span>
        <ForumComposer
          placeholder="Ta question, ton retour d'expérience, ton annonce… Dis ce que tu as déjà essayé : on te répondra plus juste."
          submitLabel="Publier le sujet"
          onSubmit={submit}
        />
      </div>
    </div>
  );
}
