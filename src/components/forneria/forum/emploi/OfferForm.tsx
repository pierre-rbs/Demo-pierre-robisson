"use client";
/**
 * Forneria — déposer ou modifier une offre d'emploi, en quatre blocs : le
 * poste, la pizzeria, le salaire, comment postuler. La description s'écrit en
 * texte brut (paragraphes, listes en « - ») et part en HTML minimal ; un
 * aperçu de la carte telle qu'elle paraîtra dans la liste suit la saisie.
 * Les mêmes règles que le serveur sont vérifiées avant l'envoi, pour
 * que l'erreur arrive à côté du champ et pas après un aller-retour.
 */
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ImagePlus, Sparkles, X } from "lucide-react";
import { publishJobOffer, publishJobOfferFromDashboard, updateJobOffer } from "@/lib/forneria/actions/forum-jobs";
import type { OfferInput } from "@/lib/forneria/forum-jobs-store";
import { JOB_CONTRACTS, JOB_ROLES, SALARY_PERIODS, jobsPath, myOffersPath, offerPath } from "@/lib/forneria/forum-jobs-content";
import { Button, Checkbox, Input, Radio, Select, Textarea } from "@/components/forneria/ui";
import { LogoDisc } from "./LogoDisc";
import { OfferCard } from "./OfferCard";
import { htmlToText, plainLength, textToHtml } from "./offer-text";

const DEFAULTS: OfferInput = {
  title: "",
  role: "pizzaiolo",
  contract: "cdi",
  workTime: "",
  salaryMin: null,
  salaryMax: null,
  salaryPeriod: "month",
  salaryGross: true,
  pizzeriaName: "",
  pizzeriaWebsite: "",
  logoUrl: null,
  addressLine: "",
  city: "",
  postalCode: "",
  descriptionHtml: "",
  startsAt: null,
  contactMode: "form",
  contactPhone: "",
  contactEmail: "",
};

const CONTACT_MODES: { value: string; label: string; hint: string }[] = [
  { value: "form", label: "Par le formulaire Forneria", hint: "Les candidatures arrivent par email, avec le CV, et dans « Mes annonces »." },
  { value: "both", label: "Formulaire et téléphone", hint: "Le formulaire, et ton numéro affiché pour ceux qui préfèrent appeler." },
  { value: "phone", label: "Par téléphone seulement", hint: "Ton numéro est affiché, pas de formulaire." },
  { value: "email", label: "Par email seulement", hint: "Ton email est affiché, pas de formulaire." },
];

function validate(v: OfferInput, description: string): string | null {
  const title = v.title.trim().replace(/\s+/g, " ");
  if (title.length < 8 || title.length > 120) return "L'intitulé fait entre 8 et 120 caractères.";
  if (v.pizzeriaName.trim().length < 2) return "Le nom de la pizzeria est obligatoire.";
  if (!/^[0-9]{5}$/.test(v.postalCode.trim())) return "Le code postal fait cinq chiffres.";
  if (!v.city.trim()) return "La ville est obligatoire : Google n'affiche pas une offre sans lieu.";
  const site = v.pizzeriaWebsite.trim();
  if (site && !/^https?:\/\/\S+$/i.test(site)) return "L'adresse du site doit commencer par http:// ou https://.";
  if (v.salaryMin != null && v.salaryMax != null && v.salaryMin > v.salaryMax) return "Le salaire minimum dépasse le maximum.";
  if (plainLength(description) < 80) return "Décris le poste en quelques lignes (80 caractères au moins) : c'est ce que le candidat lit.";
  if ((v.contactMode === "phone" || v.contactMode === "both") && !v.contactPhone.trim()) {
    return "Indique un téléphone, ou choisis « par le formulaire ».";
  }
  const email = v.contactEmail.trim();
  if (v.contactMode === "email" && !email) return "Indique un email de contact, ou choisis « par le formulaire ».";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "L'email de contact n'est pas valide.";
  return null;
}

function Block({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-md)",
        padding: "22px 22px 24px",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <h2
        style={{
          margin: 0,
          display: "flex",
          alignItems: "center",
          gap: 10,
          fontFamily: "var(--font-display)",
          fontWeight: 600,
          fontSize: 16,
          lineHeight: 1.2,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          color: "var(--ink-900)",
        }}
      >
        <span
          aria-hidden
          style={{
            width: 26,
            height: 26,
            borderRadius: "50%",
            background: "var(--cream-200)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 13,
            fontWeight: 500,
            flex: "none",
          }}
        >
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function OfferForm({
  mode,
  offerId,
  initial,
  context = "forum",
  onDone,
  onCancel,
}: {
  mode: "create" | "edit";
  offerId?: string;
  initial?: Partial<OfferInput> | null;
  /** « dashboard » : publié depuis la section Recruter du back-office (la
   *  fiche membre se crée au nom de la pizzeria si besoin). */
  context?: "forum" | "dashboard";
  /** Après enregistrement ; sans lui, on ouvre l'offre publique. */
  onDone?: (slug: string) => void;
  /** Remplace le lien « Annuler » par un bouton (formulaire replié en place). */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [v, setV] = React.useState<OfferInput>(() => {
    const clean = Object.fromEntries(Object.entries(initial ?? {}).filter(([, val]) => val !== undefined)) as Partial<OfferInput>;
    return { ...DEFAULTS, ...clean };
  });
  const [description, setDescription] = React.useState(() => (initial?.descriptionHtml ? htmlToText(initial.descriptionHtml) : ""));
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const logoRef = React.useRef<HTMLInputElement>(null);
  const [previewDate] = React.useState(() => new Date().toISOString());

  const set = <K extends keyof OfferInput>(key: K, value: OfferInput[K]) => setV((cur) => ({ ...cur, [key]: value }));

  const uploadLogo = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/forum/upload", { method: "POST", body: fd });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
      if (!res.ok || !body?.ok || !body.url) {
        toast.error(body?.error || "Impossible d'envoyer le logo.");
        return;
      }
      set("logoUrl", body.url);
    } catch {
      toast.error("Impossible d'envoyer le logo.");
    } finally {
      setUploading(false);
      if (logoRef.current) logoRef.current.value = "";
    }
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;
    const problem = validate(v, description);
    if (problem) {
      setError(problem);
      toast.error(problem);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const input: OfferInput = {
        ...v,
        title: v.title.trim().replace(/\s+/g, " "),
        descriptionHtml: textToHtml(description),
        startsAt: v.startsAt || null,
        logoUrl: v.logoUrl || null,
      };
      const res =
        mode === "edit"
          ? await updateJobOffer(offerId as string, input)
          : context === "dashboard"
            ? await publishJobOfferFromDashboard(input)
            : await publishJobOffer(input);
      if (!res.ok) {
        if (res.code === "needs_login") {
          router.push(`/forum/connexion?redirectTo=${encodeURIComponent(pathname)}`);
          return;
        }
        if (res.code === "needs_member") {
          router.push(`/forum/bienvenue?next=${encodeURIComponent(pathname)}`);
          return;
        }
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(mode === "create" ? "Ton offre est en ligne" : "Offre mise à jour");
      if (onDone) onDone(res.slug);
      else router.push(offerPath(res.slug));
    } catch {
      const msg = "Impossible d'enregistrer l'offre. Réessaie dans un instant.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const descLen = plainLength(description);
  const showPhone = v.contactMode === "phone" || v.contactMode === "both";
  const showEmail = v.contactMode === "email" || v.contactMode === "both";
  const periodLabel = (label: string) => (v.salaryGross ? label : label.replace("brut", "net"));

  return (
    <form onSubmit={onSubmit} className="jobs-form-layout">
      <div style={{ display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
        <Block step={1} title="Le poste">
          <Input
            label="Intitulé du poste"
            value={v.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="Pizzaiolo confirmé (H/F)"
            maxLength={120}
            required
            hint="Comme tu le dirais à un candidat. Entre 8 et 120 caractères."
          />
          <div className="jobs-2col">
            <Select label="Poste" value={v.role} onChange={(e) => set("role", e.target.value)}>
              {JOB_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
            <Select label="Contrat" value={v.contract} onChange={(e) => set("contract", e.target.value)}>
              {JOB_CONTRACTS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="jobs-2col">
            <Input
              label="Temps de travail"
              value={v.workTime}
              onChange={(e) => set("workTime", e.target.value)}
              placeholder="39 h / semaine, soirs et week-ends"
              maxLength={80}
              hint="Facultatif. Écris « temps partiel » si c'en est un : Google le reprend."
            />
            <Input
              label="Prise de poste"
              type="date"
              value={v.startsAt ?? ""}
              onChange={(e) => set("startsAt", e.target.value || null)}
              hint="Laisse vide pour « dès que possible »."
            />
          </div>
          <Textarea
            label="Description du poste"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={11}
            placeholder={
              "Le four, la carte, l'équipe, le rythme du service. Ce que tu attends, ce que tu offres.\n\n- 2 ans minimum au four, dont du feu de bois\n- Deux jours de repos consécutifs\n- Repas sur place, mutuelle"
            }
            hint={`${descLen} caractère${descLen > 1 ? "s" : ""} — 80 au minimum. Une ligne vide sépare deux paragraphes ; commence une ligne par « - » pour une liste.`}
            error={descLen > 0 && descLen < 80 ? "Encore quelques lignes : 80 caractères au moins." : undefined}
            style={{ lineHeight: 1.55 }}
          />
        </Block>

        <Block step={2} title="La pizzeria">
          <Input
            label="Nom de la pizzeria"
            value={v.pizzeriaName}
            onChange={(e) => set("pizzeriaName", e.target.value)}
            placeholder="La Bella Napoli"
            maxLength={120}
            required
          />
          <Input
            label="Site web"
            type="url"
            value={v.pizzeriaWebsite}
            onChange={(e) => set("pizzeriaWebsite", e.target.value)}
            placeholder="https://labellanapoli.fr"
            hint="Facultatif. Le candidat ira voir la carte et les photos."
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Logo</span>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <LogoDisc name={v.pizzeriaName || "?"} logoUrl={v.logoUrl} size={56} />
              <input
                ref={logoRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={(e) => uploadLogo(e.target.files?.[0] ?? null)}
                style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
                tabIndex={-1}
                aria-hidden
              />
              <Button type="button" variant="outline" size="sm" loading={uploading} iconLeft={<ImagePlus size={15} />} onClick={() => logoRef.current?.click()}>
                {v.logoUrl ? "Changer" : "Ajouter un logo"}
              </Button>
              {v.logoUrl ? (
                <Button type="button" variant="ghost" size="sm" iconLeft={<X size={15} />} onClick={() => set("logoUrl", null)}>
                  Retirer
                </Button>
              ) : null}
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", flexBasis: "100%" }}>
                Facultatif. Sans logo, tes initiales sur une pastille.
              </span>
            </div>
          </div>
          <Input
            label="Adresse"
            value={v.addressLine}
            onChange={(e) => set("addressLine", e.target.value)}
            placeholder="12 rue de la République"
            maxLength={160}
            autoComplete="street-address"
            hint="Facultatif. Le code postal et la ville, eux, sont obligatoires."
          />
          <div className="jobs-2col">
            <Input
              label="Code postal"
              value={v.postalCode}
              onChange={(e) => set("postalCode", e.target.value.replace(/\D/g, "").slice(0, 5))}
              inputMode="numeric"
              placeholder="83000"
              maxLength={5}
              autoComplete="postal-code"
              required
            />
            <Input
              label="Ville"
              value={v.city}
              onChange={(e) => set("city", e.target.value)}
              placeholder="Toulon"
              maxLength={120}
              autoComplete="address-level2"
              required
            />
          </div>
        </Block>

        <Block step={3} title="Le salaire">
          <p
            style={{
              margin: 0,
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontFamily: "var(--font-text)",
              fontSize: 14,
              color: "var(--basil-700)",
              background: "var(--basil-50)",
              border: "1px solid var(--basil-100)",
              borderRadius: "var(--radius-sm)",
              padding: "10px 12px",
            }}
          >
            <Sparkles size={16} style={{ flex: "none", color: "var(--basil-600)" }} />
            Google affiche le salaire : c&apos;est ce qui fait postuler.
          </p>
          <div className="jobs-2col">
            <Input
              label="Minimum"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={v.salaryMin ?? ""}
              onChange={(e) => set("salaryMin", e.target.value === "" ? null : Number(e.target.value))}
              placeholder="2 200"
              iconRight={<span style={{ fontSize: 14 }}>€</span>}
            />
            <Input
              label="Maximum"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={v.salaryMax ?? ""}
              onChange={(e) => set("salaryMax", e.target.value === "" ? null : Number(e.target.value))}
              placeholder="2 500"
              iconRight={<span style={{ fontSize: 14 }}>€</span>}
            />
          </div>
          <div className="jobs-2col" style={{ alignItems: "end" }}>
            <Select label="Période" value={v.salaryPeriod} onChange={(e) => set("salaryPeriod", e.target.value)}>
              {SALARY_PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {periodLabel(p.label)}
                </option>
              ))}
            </Select>
            <Checkbox label="Montant brut" checked={v.salaryGross} onChange={(e) => set("salaryGross", e.target.checked)} style={{ padding: "12px 0" }} />
          </div>
          <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
            Un seul montant suffit (« à partir de » ou « jusqu&apos;à »). Laisse vide si tu préfères en parler de vive voix.
          </span>
        </Block>

        <Block step={4} title="Comment postuler">
          <div role="radiogroup" aria-label="Mode de contact" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {CONTACT_MODES.map((m) => (
              <div key={m.value} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <Radio name="contactMode" value={m.value} checked={v.contactMode === m.value} onChange={() => set("contactMode", m.value)} label={m.label} />
                <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", paddingLeft: 33 }}>{m.hint}</span>
              </div>
            ))}
          </div>
          {showPhone || showEmail ? (
            <div className="jobs-2col">
              {showPhone ? (
                <Input
                  label="Téléphone"
                  type="tel"
                  value={v.contactPhone}
                  onChange={(e) => set("contactPhone", e.target.value)}
                  placeholder="04 94 00 00 00"
                  maxLength={30}
                  autoComplete="tel"
                  required
                />
              ) : null}
              {showEmail ? (
                <Input
                  label="Email de contact"
                  type="email"
                  value={v.contactEmail}
                  onChange={(e) => set("contactEmail", e.target.value)}
                  placeholder="recrutement@labellanapoli.fr"
                  maxLength={160}
                  autoComplete="email"
                  required={v.contactMode === "email"}
                />
              ) : null}
            </div>
          ) : null}
        </Block>

        {error ? (
          <p role="alert" style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 14, color: "var(--tomato-600)" }}>
            {error}
          </p>
        ) : null}

        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <Button type="submit" size="lg" loading={saving}>
            {mode === "create" ? "Publier l'offre" : "Enregistrer les modifications"}
          </Button>
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              style={{ background: "none", border: 0, padding: 0, cursor: "pointer", fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--text-muted)" }}
            >
              Annuler
            </button>
          ) : (
            <Link
              href={mode === "create" ? jobsPath() : myOffersPath()}
              style={{ fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600, color: "var(--text-muted)", textDecoration: "none" }}
            >
              Annuler
            </Link>
          )}
        </div>
      </div>

      <aside className="jobs-form-preview" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 500,
            fontSize: 13,
            textTransform: "uppercase",
            letterSpacing: "0.18em",
            color: "var(--text-muted)",
          }}
        >
          Aperçu dans la liste
        </span>
        <OfferCard
          preview
          offer={{
            slug: "",
            title: v.title,
            contract: v.contract,
            city: v.city,
            department: v.postalCode.length >= 2 ? v.postalCode.slice(0, 2) : null,
            salary_min: v.salaryMin,
            salary_max: v.salaryMax,
            salary_period: v.salaryPeriod,
            salary_gross: v.salaryGross,
            published_at: previewDate,
            pizzeria_name: v.pizzeriaName,
            logo_url: v.logoUrl,
          }}
        />
        <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 13, lineHeight: 1.5, color: "var(--text-muted)" }}>
          Gratuit. Visible 30 jours, renouvelable en un clic, balisée pour l&apos;encart emploi de Google.
        </p>
      </aside>
    </form>
  );
}
