"use client";
/**
 * Bloc « Aller plus loin » de « Mes pages » : l'offre de site sur-mesure
 * (499 € HT, une fois) avec un exemple visitable, et le formulaire de demande.
 * Placé juste après les réglages d'apparence — l'endroit exact où l'on vient
 * de buter sur les limites du catalogue.
 *
 * Une fois la demande envoyée, le bloc affiche son état au lieu du bouton :
 * une seule demande ouverte à la fois (revérifié côté serveur).
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { Badge, Button, Input, Textarea } from "../ui";
import { Modal } from "../Modal";
import { requestCustomSite } from "@/lib/forneria/actions/site-request";
import { vocab } from "@/lib/forneria/cuisines";
import {
  CUSTOM_SITE_DEMO_IMAGE,
  CUSTOM_SITE_DEMO_SLUG,
  CUSTOM_SITE_PRICE_HT,
  SITE_REQUEST_OWNER_LABEL,
  isOpenRequest,
  type SiteRequest,
} from "@/lib/forneria/custom-site";
import type { Cuisine } from "@/lib/forneria/cuisines";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export function CustomSiteOffer({ cuisine, request }: { cuisine: Cuisine; request: SiteRequest | null }) {
  const router = useRouter();
  const v = vocab(cuisine);
  const [open, setOpen] = React.useState(false);
  const [brief, setBrief] = React.useState("");
  const [refs, setRefs] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // La capture est régénérée par scripts/capture-demo.mjs : tant qu'elle n'est
  // pas là, on montre l'ambiance de la démo plutôt qu'une image cassée.
  const [preview, setPreview] = React.useState(true);

  const pendingRequest = request && isOpenRequest(request.status) ? request : null;

  const submit = async () => {
    setPending(true);
    setError(null);
    const res = await requestCustomSite({ brief, refs, phone });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOpen(false);
    setBrief("");
    setRefs("");
    setPhone("");
    toast.success("Demande envoyée — on te rappelle sous 48 h.");
    router.refresh();
  };

  return (
    <div
      style={{
        marginTop: 8,
        border: "1px solid var(--border-strong)",
        borderRadius: "var(--radius-md)",
        background: "var(--cream-50)",
        overflow: "hidden",
      }}
    >
      <a href={`/${CUSTOM_SITE_DEMO_SLUG}`} target="_blank" rel="noopener" style={{ display: "block", position: "relative" }}>
        {/* Capture de la vitrine démo — le lien mène au vrai site, qui se visite. */}
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={CUSTOM_SITE_DEMO_IMAGE}
            alt={`Exemple de vitrine sur-mesure — ${CUSTOM_SITE_DEMO_SLUG}`}
            onError={() => setPreview(false)}
            style={{ display: "block", width: "100%", height: 168, objectFit: "cover", objectPosition: "top center", background: "var(--ink-900)" }}
          />
        ) : (
          <div
            style={{
              height: 168,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "radial-gradient(circle at 62% 34%, #4a2f1c 0%, #241812 46%, #0d0b0a 100%)",
              color: "#f7f1e6",
              fontFamily: "var(--font-display)",
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              fontSize: 18,
            }}
          >
            Il Forno Nero
          </div>
        )}
        <span
          style={{
            position: "absolute",
            right: 10,
            bottom: 10,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "rgba(20,18,16,0.82)",
            color: "var(--cream-50)",
            borderRadius: "var(--radius-pill)",
            padding: "6px 12px",
            fontFamily: "var(--font-text)",
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          Voir la vitrine en vrai <ArrowUpRight size={14} />
        </span>
      </a>

      <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Sparkles size={16} style={{ color: "var(--amber-500)" }} />
          <span style={{ fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 700, fontSize: 16, color: "var(--ink-900)" }}>
            Aller plus loin
          </span>
          <Badge tone="amber">{CUSTOM_SITE_PRICE_HT} € HT, une fois</Badge>
        </div>

        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.6, color: "var(--text-body)" }}>
          Ton site tourne déjà. Si tu veux qu&apos;il ait ta tête — ta mise en page, tes matières, ton ambiance — on
          le redessine à la main avec toi. Ta carte, tes commandes et ton espace {v.pro} ne bougent pas d&apos;un pouce.
        </p>

        <ul style={{ margin: 0, padding: "0 0 0 18px", display: "flex", flexDirection: "column", gap: 5, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>
          <li>Une mise en page dessinée pour {v.yourPlace}, pas un modèle de plus.</li>
          <li>Couleurs, typographies et matières hors catalogue.</li>
          <li>On retouche jusqu&apos;à ce que ça te plaise. Pas d&apos;abonnement en plus.</li>
        </ul>

        {pendingRequest ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 12px", borderRadius: "var(--radius-sm)", background: "var(--surface-card)", border: "1px solid var(--border-hair)" }}>
            <Badge tone="basil" dot>
              {SITE_REQUEST_OWNER_LABEL[pendingRequest.status]}
            </Badge>
            <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
              Demande envoyée le {fmtDate(pendingRequest.createdAt)}.
            </span>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
              Demander un devis
            </Button>
            {request && (
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                {SITE_REQUEST_OWNER_LABEL[request.status]} · {fmtDate(request.createdAt)}
              </span>
            )}
          </div>
        )}
      </div>

      {open && (
        <Modal
          title="Un site sur-mesure"
          onClose={() => setOpen(false)}
          width={520}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
                Annuler
              </Button>
              <Button variant="primary" onClick={submit} loading={pending} disabled={pending}>
                Envoyer ma demande
              </Button>
            </div>
          }
        >
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.6, color: "var(--text-body)" }}>
              Trois questions, et on te rappelle sous 48 h pour en parler de vive voix. Rien n&apos;est engagé à ce stade.
            </p>
            <Textarea
              label="Ce que tu as en tête"
              rows={5}
              value={brief}
              placeholder={`Ce que tu veux montrer en premier, l'ambiance de ${v.yourPlace}, ce qui te gêne aujourd'hui…`}
              onChange={(e) => setBrief(e.target.value)}
            />
            <Input
              label="Des sites que tu aimes (facultatif)"
              value={refs}
              placeholder="Une adresse, un nom de resto, un style…"
              onChange={(e) => setRefs(e.target.value)}
            />
            <Input
              label="Ton téléphone"
              type="tel"
              value={phone}
              placeholder="Pour te rappeler au bon moment"
              onChange={(e) => setPhone(e.target.value)}
            />
            {error && (
              <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, color: "var(--tomato-600)" }}>{error}</p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
