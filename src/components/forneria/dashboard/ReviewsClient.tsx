"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Star, MessageSquare, Eye, EyeOff } from "lucide-react";
import { Badge, Button, Card, Rating } from "../ui";
import { setCommentStatus } from "@/lib/forneria/actions/reviews";
import type { OwnerReview } from "@/lib/forneria/queries";
import type { CommentStatus, PizzeriaConfig } from "@/lib/forneria/types";

const COMMENT_STATUS: Record<CommentStatus, { label: string; tone: "amber" | "basil" | "neutral" }> = {
  pending: { label: "À modérer", tone: "amber" },
  approved: { label: "Publié", tone: "basil" },
  hidden: { label: "Masqué", tone: "neutral" },
};

function Stat({ icon, label, value, delta }: { icon: React.ReactNode; label: string; value: string; delta?: string | null }) {
  return (
    <Card padding="md">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ width: 38, height: 38, borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--cream-200)", color: "var(--ink-800)" }}>{icon}</span>
        {delta && <Badge tone="amber" dot>{delta}</Badge>}
      </div>
      <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 34, color: "var(--ink-900)", marginTop: 14, lineHeight: 1 }}>{value}</div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)", marginTop: 4 }}>{label}</div>
    </Card>
  );
}

export function ReviewsClient({ config, reviews }: { config: PizzeriaConfig; reviews: OwnerReview[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  const moderate = async (id: string, status: CommentStatus) => {
    setPendingId(id);
    await setCommentStatus(id, status);
    setPendingId(null);
    router.refresh();
  };

  const toModerate = reviews.filter((r) => (r.comment || "").trim() && r.commentStatus === "pending").length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 14 }}>
        <Stat
          icon={<Star size={19} />}
          label="Note moyenne"
          value={config.rating != null ? config.rating.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"}
          delta={config.ratingCount ? `${config.ratingCount} avis` : null}
        />
        <Stat icon={<MessageSquare size={19} />} label="Commentaires à modérer" value={String(toModerate)} />
      </div>

      {reviews.length === 0 ? (
        <Card padding="lg">
          <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 15, color: "var(--text-muted)", lineHeight: 1.6 }}>
            Pas encore d&apos;avis. Les clients reçoivent automatiquement un email après leur commande ou leur
            réservation (si tu as leur adresse) — les avis apparaîtront ici.
          </p>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {reviews.map((r) => {
            const hasComment = !!(r.comment || "").trim();
            const st = COMMENT_STATUS[r.commentStatus];
            return (
              <Card key={r.id} padding="md">
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <Rating value={r.rating || 0} showValue size={15} />
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--ink-800)" }}>{r.clientName}</span>
                  <span style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
                    {r.ref} · {new Date(r.submittedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                  {hasComment && <Badge tone={st.tone} dot>{st.label}</Badge>}
                </div>

                {r.items.length > 0 && (
                  <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 12 }}>
                    {r.items.map((it, i) => (
                      <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-body)" }}>
                        {it.name}
                        {it.rating != null ? <Rating value={it.rating} size={13} /> : <span style={{ color: "var(--text-subtle)" }}>non noté</span>}
                      </span>
                    ))}
                  </div>
                )}

                {hasComment && (
                  <>
                    <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-body)", fontStyle: "italic" }}>
                      « {r.comment} »
                    </p>
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      {r.commentStatus !== "approved" && (
                        <Button size="sm" variant="primary" disabled={pendingId === r.id} onClick={() => moderate(r.id, "approved")} iconLeft={<Eye size={15} />}>
                          Publier
                        </Button>
                      )}
                      {r.commentStatus !== "hidden" && (
                        <Button size="sm" variant="ghost" disabled={pendingId === r.id} onClick={() => moderate(r.id, "hidden")} iconLeft={<EyeOff size={15} />}>
                          Masquer
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
