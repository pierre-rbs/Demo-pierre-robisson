"use client";
/**
 * Forneria — la section « Recruter » du back-office.
 *
 * Même tableau des offres que /forum/emploi/mes-annonces (MyOffers), même
 * formulaire (OfferForm), mais sans quitter le dashboard : on publie, on suit
 * les candidatures, on marque pourvue, on prolonge. Les offres paraissent sur
 * forneria.fr/forum/emploi et dans l'encart emploi de Google.
 *
 * À l'ouverture, les candidatures « nouvelles » passent en « vues » : c'est ce
 * qui éteint la pastille de l'entrée de menu.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Briefcase, ExternalLink, Inbox, Plus, Sparkles } from "lucide-react";
import { Button, Card } from "../ui";
import { MyOffers } from "../forum/emploi/MyOffers";
import { OfferForm } from "../forum/emploi/OfferForm";
import type { JobApplication, JobOffer } from "../forum/emploi/OfferCard";
import { markJobApplicationsSeen } from "@/lib/forneria/actions/forum-jobs";
import { isOfferOpen, jobsPath, offerPath } from "@/lib/forneria/forum-jobs-content";
import type { OfferInput } from "@/lib/forneria/forum-jobs-store";

const recruterPath = (slug: string) => `/dashboard/recruter/${slug}`;

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: number; hint?: string }) {
  return (
    <Card padding="md">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span
          style={{
            width: 38,
            height: 38,
            borderRadius: "var(--radius-sm)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--cream-200)",
            color: "var(--ink-800)",
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 26, lineHeight: 1.1, color: "var(--ink-900)" }}>{value}</div>
          <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{label}</div>
        </div>
      </div>
      {hint && <p style={{ margin: "10px 0 0", fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--stone-500)" }}>{hint}</p>}
    </Card>
  );
}

export function RecruterClient({
  pizzeriaName,
  offers,
  applications,
  prefill,
}: {
  pizzeriaName: string;
  offers: JobOffer[];
  applications: Record<string, JobApplication[]>;
  prefill: Partial<OfferInput> | null;
}) {
  const router = useRouter();
  const [composing, setComposing] = React.useState(false);
  const formRef = React.useRef<HTMLDivElement>(null);

  const all = Object.values(applications).flat();
  const newCount = all.filter((a) => a.status === "new").length;
  const openCount = offers.filter((o) => isOfferOpen(o)).length;

  // Les candidatures nouvelles deviennent « vues » : la pastille du menu
  // s'éteint. Une seule fois par visite, et seulement s'il y en a.
  const marked = React.useRef(false);
  React.useEffect(() => {
    if (marked.current || newCount === 0) return;
    marked.current = true;
    void markJobApplicationsSeen().then((res) => {
      if (res.ok && res.count > 0) router.refresh();
    });
  }, [newCount, router]);

  const openForm = () => {
    setComposing(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <Card padding="md" style={{ background: "var(--cream-50)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 380px", minWidth: 0 }}>
            <h2 style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontSize: 22, lineHeight: 1.2, textTransform: "uppercase", color: "var(--ink-900)" }}>
              Trouver ton prochain pizzaiolo
            </h2>
            <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-body)" }}>
              Ton offre paraît sur le tableau d&apos;emploi du forum des pizzaiolos et dans l&apos;encart emploi de Google. Les candidats postulent sans créer de compte ; tu reçois chaque
              candidature par email, CV en pièce jointe. Gratuit, visible 30 jours, prolongeable en un clic.
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {!composing && (
              <Button size="md" iconLeft={<Plus size={16} />} onClick={openForm}>
                Publier une offre
              </Button>
            )}
            <a
              href={jobsPath()}
              target="_blank"
              rel="noopener"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 4px", fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--tomato-600)", textDecoration: "none" }}
            >
              Voir le tableau des offres <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 14 }}>
        <Stat icon={<Briefcase size={19} />} label={openCount > 1 ? "offres en ligne" : "offre en ligne"} value={openCount} />
        <Stat icon={<Inbox size={19} />} label={all.length > 1 ? "candidatures reçues" : "candidature reçue"} value={all.length} />
        <Stat icon={<Sparkles size={19} />} label={newCount > 1 ? "nouvelles depuis ta dernière visite" : "nouvelle depuis ta dernière visite"} value={newCount} />
      </div>

      {composing && (
        <div ref={formRef} style={{ scrollMarginTop: 16 }}>
          <Card padding="md">
            <h2 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", fontSize: 20, textTransform: "uppercase", color: "var(--ink-900)" }}>Nouvelle offre</h2>
            <p style={{ margin: "0 0 20px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
              Pré-remplie avec les infos de {pizzeriaName}. Vérifie l&apos;adresse et ajoute le salaire : c&apos;est ce que les candidats regardent en premier.
            </p>
            <OfferForm
              mode="create"
              context="dashboard"
              initial={prefill}
              onCancel={() => setComposing(false)}
              onDone={() => {
                setComposing(false);
                router.refresh();
              }}
            />
          </Card>
        </div>
      )}

      {offers.length > 0 ? (
        <MyOffers offers={offers} applications={applications} editHref={recruterPath} />
      ) : (
        !composing && (
          <Card padding="lg" style={{ textAlign: "center" }}>
            <p style={{ margin: "0 0 6px", fontFamily: "var(--font-display)", fontSize: 20, textTransform: "uppercase", color: "var(--ink-900)" }}>Aucune offre pour l&apos;instant</p>
            <p style={{ margin: "0 auto 18px", maxWidth: 520, fontFamily: "var(--font-text)", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-muted)" }}>
              Pizzaiolo, commis, livreur, extra pour l&apos;été : décris le poste en quelques lignes, on s&apos;occupe de le rendre visible.
            </p>
            <Button size="lg" iconLeft={<Plus size={17} />} onClick={openForm}>
              Publier ma première offre
            </Button>
          </Card>
        )
      )}
    </div>
  );
}

/** Modifier une offre sans quitter le back-office. */
export function RecruterEditOffer({ offerId, slug, initial }: { offerId: string; slug: string; initial: OfferInput }) {
  const router = useRouter();
  const back = () => {
    router.push("/dashboard/recruter");
    router.refresh();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Link href="/dashboard/recruter" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--text-muted)", textDecoration: "none" }}>
          <ArrowLeft size={15} /> Mes offres
        </Link>
        <a href={offerPath(slug)} target="_blank" rel="noopener" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--tomato-600)", textDecoration: "none" }}>
          Voir l&apos;offre publiée <ExternalLink size={14} />
        </a>
      </div>
      <Card padding="md">
        <p style={{ margin: "0 0 20px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-muted)" }}>
          L&apos;adresse de l&apos;offre ne change pas : les candidats qui ont déjà le lien le gardent.
        </p>
        <OfferForm mode="edit" offerId={offerId} initial={initial} onDone={back} onCancel={back} />
      </Card>
    </div>
  );
}
