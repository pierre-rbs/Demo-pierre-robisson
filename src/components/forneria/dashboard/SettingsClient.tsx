"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Plus, X } from "lucide-react";
import { Badge, Button, Card, IconButton, Input, Select, Switch, Tabs, Textarea } from "../ui";
import { AdminBadge, AdminBanner } from "../AdminMark";
import { DAYS } from "@/lib/forneria/defaults";
import { getSchedule, isOpenNow } from "@/lib/forneria/availability";
import { dateKeyDiffDays } from "@/lib/forneria/time";
import { updatePizzeriaConfig, type ConfigPatch } from "@/lib/forneria/actions/config";
import { completeTourStep, resetTour } from "@/lib/forneria/actions/onboarding-tour";
import { isTourActive } from "@/lib/forneria/onboarding-tour";
import { INTRO_SEEN_KEY } from "./OnboardingChecklist";
import { TourHint } from "./TourHint";
import { useAutoSave, useServerRebase } from "@/hooks/useAutoSave";
import { diffPatch } from "@/lib/forneria/config-patch";
import { parseClosures } from "@/lib/forneria/closures";
import { ClosuresEditor } from "./ClosuresEditor";
import { HoursEditor, timeStyle } from "./HoursEditor";
import type { DeviceSession, MenuItem, PizzeriaConfig, ReservationService, RoomPlan, WeekSchedule } from "@/lib/forneria/types";
import { RoomPlanEditor } from "./salle/RoomPlanEditor";
import { updateZone } from "@/lib/forneria/actions/salle";
import { bookableCapacity, hasBookableTables } from "@/lib/forneria/salle/reservation-view";
import type { PendingOwnerTransfer } from "@/lib/forneria/owner-transfer";
import { SaveStatus } from "./SaveStatus";
import { DevicesSettings } from "./DevicesSettings";
import { DomainSettings } from "./DomainSettings";
import { StancerSettings, type StancerOnboardingInfo } from "./StancerSettings";
import { LegalGapsNotice } from "./LegalGapsNotice";
import { storefrontLegalGaps } from "@/lib/forneria/legal";
import { ConsumerInfoNotice } from "./AllergenReview";
import { consumerInfoGaps, DEFAULT_ALLERGEN_NOTICE, MEAT_FAMILIES, parseMeatOrigins, priceNotice } from "@/lib/forneria/allergens";
import { PosSettings } from "./PosSettings";
import { SumupSettings } from "./SumupSettings";
import { InstagramSettings } from "./InstagramSettings";
import { TransferSettings } from "./TransferSettings";
import { OwnerTransferSettings } from "./OwnerTransferSettings";
import { DeletePizzeriaSettings } from "./DeletePizzeriaSettings";
import { ProspectKitSettings } from "./ProspectKitSettings";
import { CUISINES, CUISINE_META, vocab, type Cuisine } from "@/lib/forneria/cuisines";
import { isOwnerOnlySettingsTab } from "@/lib/forneria/sections";
import { StaffSettings } from "./StaffSettings";
import { SubscriptionSettings } from "./SubscriptionSettings";
import { pricingLabels, type Subscription, type SubscriptionAccess } from "@/lib/forneria/subscription";
import type { SubscriptionPayment } from "@/lib/forneria/subscription-store";
import type { StaffMember } from "@/lib/forneria/staff";

/** Ce que l'autosave des Réglages persiste d'un brouillon, sous la forme que le
 * serveur stocke (origines assainies, mention bornée comme dans
 * updatePizzeriaConfig) : sinon l'écho d'une sauvegarde passerait pour un
 * changement venu d'ailleurs, et l'espace qu'on vient de taper disparaîtrait. */
function settingsPatch(d: PizzeriaConfig): ConfigPatch {
  // Adresses par jour vides (ou switch coupé) : la clé ne part pas en DB.
  const cleanSchedule = d.schedule
    ? Object.fromEntries(
        Object.entries(d.schedule).map(([k, day]) => {
          const { address, ...rest } = day;
          return [k, address?.trim() ? { ...rest, address: address.trim() } : rest];
        }),
      )
    : d.schedule;
  const o = d.locationOverride;
  return {
    name: d.name,
    address: d.address,
    phone: d.phone,
    email: d.email,
    legalName: d.legalName,
    siret: d.siret,
    vatNumber: d.vatNumber,
    meatOrigins: parseMeatOrigins(d.meatOrigins),
    allergenNotice: (d.allergenNotice ?? "").trim().slice(0, 600),
    schedule: cleanSchedule,
    forceClosed: d.forceClosed,
    locationOverride: o && (o.address.trim() || o.note.trim()) ? o : null,
    closures: parseClosures(d.closures),
    modes: d.modes,
    deliveryFee: d.deliveryFee,
    minOrder: d.minOrder,
    deliveryRadius: d.deliveryRadius,
    deliveryZones: d.deliveryZones,
    payments: d.payments,
    slots: d.slots,
    orderHorizonDays: d.orderHorizonDays,
    reservation: d.reservation,
  };
}

/** Horizon de commande : jusqu'à quel jour la vitrine, le standard et « Ajouter » proposent un créneau. */
const HORIZON_OPTIONS: { value: number; label: string; sentence: string }[] = [
  { value: 0, label: "Aujourd'hui seulement", sentence: "pour aujourd'hui seulement" },
  { value: 1, label: "Demain (J+1)", sentence: "jusqu'à demain" },
  { value: 2, label: "Après-demain (J+2)", sentence: "jusqu'à après-demain" },
  { value: 3, label: "3 jours (J+3)", sentence: "jusqu'à 3 jours à l'avance" },
  { value: 5, label: "5 jours (J+5)", sentence: "jusqu'à 5 jours à l'avance" },
  { value: 7, label: "Une semaine (J+7)", sentence: "jusqu'à une semaine à l'avance" },
  { value: 10, label: "10 jours (J+10)", sentence: "jusqu'à 10 jours à l'avance" },
  { value: 14, label: "Deux semaines (J+14)", sentence: "jusqu'à deux semaines à l'avance" },
];

const SUB = [
  { value: "infos", label: "Infos & horaires" },
  { value: "service", label: "Retrait & livraison" },
  { value: "reservation", label: "Réservation" },
  { value: "salle", label: "Plan de salle" },
  { value: "paiement", label: "Paiement" },
  { value: "caisse", label: "Caisse & cuisine" },
  { value: "instagram", label: "Instagram" },
  { value: "appareils", label: "Appareils" },
  { value: "equipe", label: "Collaborateurs" },
  { value: "domaine", label: "Domaine perso" },
  { value: "abo", label: "Abonnement" },
];
function Block({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{title}</h3>
      {desc && <p style={{ margin: "0 0 18px", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>{desc}</p>}
      {children}
    </Card>
  );
}
/**
 * Type de resto : bascule tout l'univers par défaut (couleurs, polices,
 * textes, libellés, catalogues) à chaud — les défauts sont des fallbacks à la
 * lecture. Les personnalisations du tenant (couleurs choisies, pages
 * ENREGISTRÉES dans « Mes pages ») sont conservées telles quelles : seules
 * les pages jamais sauvegardées prennent les nouveaux textes.
 */
function CuisineBlock({ current }: { current: Cuisine }) {
  const router = useRouter();
  const [value, setValue] = React.useState<Cuisine>(current);
  const [busy, setBusy] = React.useState(false);

  const pick = async (c: Cuisine) => {
    if (c === value || busy) return;
    const prev = value;
    setValue(c);
    setBusy(true);
    const res = await updatePizzeriaConfig({ cuisine: c });
    setBusy(false);
    if (!res.ok) {
      setValue(prev);
      toast.error(res.error ?? "Le changement a échoué, réessaie.");
      return;
    }
    toast.success(`Univers « ${CUISINE_META[c].label} » appliqué à ta vitrine.`);
    router.refresh();
  };

  return (
    <Block
      title="Type de resto"
      desc="Il pilote l'univers de ta vitrine : couleurs, typographie, textes par défaut et vocabulaire. Tes personnalisations (couleurs choisies, textes enregistrés) sont conservées."
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10 }}>
        {CUISINES.map((c) => {
          const m = CUISINE_META[c];
          const active = c === value;
          return (
            <button
              key={c}
              type="button"
              onClick={() => pick(c)}
              disabled={busy}
              style={{
                textAlign: "left",
                border: active ? "2px solid var(--ink-900)" : "1px solid var(--border-strong)",
                borderRadius: "var(--radius-sm)",
                background: "var(--surface-card)",
                padding: "12px 14px",
                cursor: active || busy ? "default" : "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 6,
                opacity: busy && !active ? 0.6 : 1,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontFamily: "var(--font-text)", fontWeight: 700, fontSize: 14, color: "var(--ink-900)" }}>
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: `linear-gradient(135deg, ${m.brand.secondary}, ${m.brand.primary})`, flex: "none" }} />
                {m.label}
                {active && <Badge tone="basil">Actif</Badge>}
              </span>
              <span style={{ fontFamily: "var(--font-text)", fontSize: 12, lineHeight: 1.45, color: "var(--text-muted)" }}>{m.description}</span>
            </button>
          );
        })}
      </div>
    </Block>
  );
}

function SwitchRow({ label, sub, checked, onChange }: { label: string; sub?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "14px 0", borderTop: "1px solid var(--border-hair)" }}>
      <div>
        <div style={{ fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--ink-900)" }}>{label}</div>
        {sub && <div style={{ fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)" }}>{sub}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} />
    </div>
  );
}

export function SettingsClient({
  config,
  posApiKey = null,
  siteUrl = "",
  sumupConfigured = false,
  instagramConfigured = false,
  stancerPartnerConfigured = false,
  stancerTestKeysAllowed = false,
  stancerOnboarding = null,
  sessions = [],
  isPlatformAdmin = false,
  hasStandardSection = false,
  prospectInviteUrl = null,
  pendingInviteEmail = null,
  pendingOwnerTransfer = null,
  staff = [],
  role = "owner",
  roomPlan,
  menu = [],
  subscription = null,
  subscriptionAccess = null,
  subscriptionPayments = [],
  billingConfigured = false,
  billingMode = null,
  pricing = pricingLabels(null, 0),
  subscriptionOutcome = null,
}: {
  config: PizzeriaConfig;
  posApiKey?: string | null;
  siteUrl?: string;
  sumupConfigured?: boolean;
  instagramConfigured?: boolean;
  stancerPartnerConfigured?: boolean;
  stancerTestKeysAllowed?: boolean;
  stancerOnboarding?: StancerOnboardingInfo | null;
  sessions?: DeviceSession[];
  isPlatformAdmin?: boolean;
  /** Le compte voit la section « standard » : on lui montre le lien vers sa page. */
  hasStandardSection?: boolean;
  prospectInviteUrl?: string | null;
  /** Le client attendu par l'invitation (bandeau ou transfert admin), pas encore inscrit. */
  pendingInviteEmail?: { email: string; submittedAt: string | null } | null;
  pendingOwnerTransfer?: PendingOwnerTransfer | null;
  /** L'équipe de l'établissement — vide et inutilisée pour un collaborateur. */
  staff?: StaffMember[];
  /** Un collaborateur n'a que les réglages du service (cf. OWNER_ONLY_SETTINGS_TABS). */
  role?: "owner" | "member";
  /** Le plan de salle, dessiné dans l'onglet du même nom. */
  roomPlan: RoomPlan;
  /** La carte : compte les articles dont les allergènes attendent une relecture. */
  menu?: MenuItem[];
  /** L'abonnement (onglet réservé au patron) : null pour un collaborateur. */
  subscription?: Subscription | null;
  subscriptionAccess?: SubscriptionAccess | null;
  subscriptionPayments?: SubscriptionPayment[];
  billingConfigured?: boolean;
  billingMode?: "test" | "live" | null;
  pricing?: { htLabel: string; totalLabel: string; vatMention: string; vatRate: number };
  /** Issue du dernier passage chez Stancer (?sub=…). */
  subscriptionOutcome?: string | null;
}) {
  const router = useRouter();
  // L'onglet vit dans l'URL (?tab=paiement) : elle se copie pour partager un
  // onglet précis, et un lien interne vers un autre onglet (bandeau
  // d'abonnement, assistant) bascule même quand on est déjà sur la page.
  // replaceState : pas de rechargement, et le retour arrière quitte les réglages
  // au lieu de rejouer chaque onglet. Les retours ponctuels (?sub=, ?sumup=,
  // ?instagram=) tombent au passage : ils ne se partagent pas.
  const tab = useSearchParams().get("tab") || "infos";
  const setTab = (next: string) => window.history.replaceState(null, "", `?tab=${encodeURIComponent(next)}`);
  // Un salarié ayant la section « réglages » gère le service courant ; l'argent,
  // le domaine, les appareils, l'abonnement et les accès de ses collègues
  // restent au patron. Masquage cosmétique : les server actions correspondantes
  // exigent toutes getOwnerContext("owner").
  const allowed = role === "owner" ? SUB : SUB.filter((t) => !isOwnerOnlySettingsTab(t.value));
  const tabs = isPlatformAdmin
    ? [
        ...allowed,
        {
          value: "transfert",
          label: (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              Transfert <AdminBadge compact title="" />
            </span>
          ),
        },
      ]
    : allowed;
  // Un ?tab= inconnu — ou fermé à ce rôle — retombe sur le premier onglet
  // permis : mieux vaut les Infos qu'un écran vide.
  const active = tabs.some((t) => t.value === tab) ? tab : tabs[0].value;
  const [draft, setDraft] = React.useState<PizzeriaConfig>(config);
  const [mobileSpot, setMobileSpot] = React.useState(() => DAYS.some(([k]) => !!config.schedule?.[k]?.address?.trim()));

  const up = (patch: Partial<PizzeriaConfig>) => setDraft((d) => ({ ...d, ...patch }));
  const num = (v: string) => parseFloat(v.replace(",", ".")) || 0;
  const intOf = (v: string) => parseInt(v.replace(/\D/g, ""), 10) || 0;

  const autosave = useAutoSave(
    draft,
    config,
    (d, base) => {
      // Seules les clés modifiées partent : un changement fait ailleurs (bandeau,
      // assistant) n'est pas écrasé, et un collaborateur n'envoie que ce qu'il touche.
      const patch = diffPatch(settingsPatch(base), settingsPatch(d));
      return Object.keys(patch).length ? updatePizzeriaConfig(patch) : Promise.resolve({ ok: true });
    },
    () => router.refresh(),
  );
  const { saveState, persist } = autosave;
  useServerRebase(config, autosave, setDraft, settingsPatch);

  const schedule = getSchedule(draft);
  const modes = draft.modes;
  const pays = draft.payments;
  const slots = draft.slots;
  const resa = draft.reservation;
  const setSvc = (i: number, f: keyof ReservationService, v: string) => up({ reservation: { ...resa, services: resa.services.map((s, si) => (si === i ? { ...s, [f]: v } : s)) } });
  const addSvc = () => up({ reservation: { ...resa, services: [...resa.services, { name: "Service", start: "12:00", end: "14:00" }] } });
  const rmSvc = (i: number) => up({ reservation: { ...resa, services: resa.services.filter((_, si) => si !== i) } });

  // Tuto « Bien démarrer » : arriver sur les réglages coche « Découvrir tes
  // réglages » ; la vérification coordonnées/horaires se coche côté serveur,
  // à la première sauvegarde depuis cet écran.
  const tour = config.onboardingTour ?? null;
  const tourActive = isTourActive(tour);
  const settingsSeenPending = tourActive && !tour.steps.settings_seen;
  React.useEffect(() => {
    if (!settingsSeenPending) return;
    completeTourStep("settings_seen").then(() => router.refresh());
  }, [settingsSeenPending, router]);

  // Les espaces ouverts à la réservation vivent sur le plan (room_zone), pas
  // dans la config : chaque interrupteur écrit tout de suite, hors autosave.
  const [zoneBookable, setZoneBookable] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => setZoneBookable(Object.fromEntries(roomPlan.zones.map((z) => [z.id, z.bookable]))), [roomPlan]);
  const toggleZone = async (id: string, v: boolean) => {
    setZoneBookable((s) => ({ ...s, [id]: v }));
    const res = await updateZone(id, { bookable: v });
    if (!res.ok) {
      setZoneBookable((s) => ({ ...s, [id]: !v }));
      toast.error(res.error);
      return;
    }
    router.refresh();
  };
  const livePlan = { ...roomPlan, zones: roomPlan.zones.map((z) => ({ ...z, bookable: zoneBookable[z.id] ?? z.bookable })) };
  const planDrawn = roomPlan.tables.length > 0;
  const capacity = bookableCapacity(livePlan);

  const [tourResetting, setTourResetting] = React.useState(false);
  const relaunchTour = async () => {
    setTourResetting(true);
    await resetTour();
    try {
      // Le guide se rouvre tout seul, comme à la première visite.
      localStorage.removeItem(INTRO_SEEN_KEY);
    } catch {
      /* localStorage indisponible : le guide réapparaît replié. */
    }
    setTourResetting(false);
    toast.success("Guide relancé — retrouve-le en bas de l'écran.");
    router.refresh();
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 18, gap: 16, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 24, color: "var(--ink-900)" }}>Réglages</h2>
          <p style={{ margin: "4px 0 0", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-muted)" }}>Tout ce qui pilote ta vitrine et tes commandes.</p>
        </div>
        {!["domaine", "caisse", "appareils", "transfert", "salle"].includes(active) && <SaveStatus state={saveState} onRetry={persist} />}
      </div>
      <div style={{ marginBottom: 22 }}>
        <Tabs items={tabs} value={active} onChange={setTab} />
      </div>

      <div>
        {active === "infos" && (
          <>
            {tourActive && !tour.steps.settings_saved && (
              <div style={{ marginBottom: 18 }}>
                <TourHint>Vérifie tes coordonnées et tes horaires — ta vitrine ouvre et ferme toute seule selon eux ⏰</TourHint>
              </div>
            )}
            <CuisineBlock current={config.cuisine} />
            <Block title="Coordonnées" desc="Affichées sur ta vitrine (header, footer, page Nous trouver).">
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <Input label="Nom de la pizzeria" value={draft.name} onChange={(e) => up({ name: e.target.value })} />
                <Input label="Adresse" value={draft.address} onChange={(e) => up({ address: e.target.value })} />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
                  <Input label="Téléphone" value={draft.phone} onChange={(e) => up({ phone: e.target.value })} />
                  <Input label="Email" type="email" value={draft.email} onChange={(e) => up({ email: e.target.value })} />
                </div>
              </div>
            </Block>
            <Block
              title="Mentions légales"
              desc="Elles s'impriment en tête de tes tickets de caisse et s'affichent sur la page Mentions légales de ta vitrine, obligatoire pour tout site qui vend en ligne."
            >
              <LegalGapsNotice
                gaps={storefrontLegalGaps(draft)}
                action={
                  <a href={`/${config.slug}/mentions-legales`} target="_blank" rel="noopener" style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
                    Voir la page de ma vitrine
                  </a>
                }
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <Input
                  label="Raison sociale"
                  hint="Le nom de ton entreprise tel qu'il figure sur ton KBIS ou ton avis de situation INSEE : « SARL La Planque », « Jean Dupont EI »…"
                  value={draft.legalName}
                  onChange={(e) => up({ legalName: e.target.value })}
                />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
                  <Input label="SIRET" value={draft.siret} onChange={(e) => up({ siret: e.target.value })} placeholder="123 456 789 00012" />
                  <Input
                    label="TVA intracommunautaire"
                    hint="Facultative sur un ticket, attendue sur une facture."
                    value={draft.vatNumber}
                    onChange={(e) => up({ vatNumber: e.target.value })}
                    placeholder="FR12345678900"
                  />
                </div>
              </div>
            </Block>
            {/* Information du consommateur : ce que la loi demande à une carte en
                ligne (allergènes INCO, origine des viandes, prix TTC). Les
                allergènes se relisent article par article dans « Ma carte » ;
                ici, ce qui vaut pour toute la maison. */}
            <Block
              title="Informations consommateur"
              desc="Ce que la loi demande à une carte en ligne — ta vitrine l'affiche pour toi, sous la carte et sur sa page « Allergènes & informations »."
            >
              <ConsumerInfoNotice
                gaps={consumerInfoGaps(draft, menu)}
                action={
                  <a href={`/${config.slug}/allergenes`} target="_blank" rel="noopener" style={{ color: "var(--tomato-600)", fontWeight: 600 }}>
                    Voir la page de ma vitrine
                  </a>
                }
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Prix affichés</div>
                  <div style={{ fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-900)" }}>{priceNotice(draft)}</div>
                  <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                    Suit ton mode « Sur place » (onglet Retrait &amp; livraison) : avec du service en salle, la mention « service compris » s&apos;ajoute.
                  </p>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>Origine des viandes</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14 }}>
                    {MEAT_FAMILIES.map((f) => (
                      <Input
                        key={f.key}
                        label={f.label}
                        hint={f.hint}
                        placeholder="France, UE, né et élevé en France…"
                        value={draft.meatOrigins?.[f.key] ?? ""}
                        onChange={(e) => up({ meatOrigins: { ...(draft.meatOrigins ?? {}), [f.key]: e.target.value } })}
                      />
                    ))}
                  </div>
                  <p style={{ margin: 0, fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>
                    Obligatoire pour chaque viande servie — bœuf comme porc, volaille ou agneau. Laisse vide ce que tu ne sers pas.
                  </p>
                </div>
                <Textarea
                  label="Traces et allergies"
                  hint="Affiché tel quel sous ta carte et sur la page Allergènes. Vide : on affiche la phrase proposée."
                  rows={3}
                  placeholder={DEFAULT_ALLERGEN_NOTICE}
                  value={draft.allergenNotice}
                  onChange={(e) => up({ allergenNotice: e.target.value })}
                />
              </div>
            </Block>
            <Block title="Horaires d'ouverture" desc="Le site ouvre et ferme tout seul selon ces horaires — pas besoin d'y penser.">
              <SwitchRow
                label="Mon emplacement change selon les jours"
                sub="Food truck, marchés… indique où tu es chaque jour. Sans adresse, c'est l'adresse principale qui s'affiche."
                checked={mobileSpot}
                onChange={(v) => {
                  setMobileSpot(v);
                  if (!v)
                    up({
                      schedule: Object.fromEntries(
                        Object.entries(schedule).map(([k, d]) => {
                          const { address: _a, ...rest } = d;
                          return [k, rest];
                        }),
                      ),
                    });
                }}
              />
              <HoursEditor schedule={schedule} onChange={(s) => up({ schedule: s })} showAddresses={mobileSpot} />
            </Block>
            <Block title="Disponibilité">
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 12px", borderRadius: "var(--radius-pill)", background: isOpenNow(draft) ? "var(--basil-50)" : "var(--cream-200)", color: isOpenNow(draft) ? "var(--basil-600)" : "var(--stone-600)", fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: isOpenNow(draft) ? "var(--basil-500)" : "var(--stone-400)" }} />
                  {isOpenNow(draft) ? "Ouvert maintenant" : "Fermé maintenant"} · auto
                </span>
              </div>
              <SwitchRow label="Fermeture exceptionnelle" sub="Coupe la prise de commande tout de suite, même pendant tes horaires." checked={!!draft.forceClosed} onChange={(v) => up({ forceClosed: v })} />
            </Block>
            <Block title="Congés et fermetures" desc="Des jours entiers sans commande ni réservation en ligne. Ta vitrine prévient tes clients, puis rouvre toute seule le lendemain.">
              <ClosuresEditor
                closures={draft.closures ?? []}
                timezone={draft.timezone}
                onChange={(closures) => {
                  autosave.markImmediate();
                  up({ closures });
                }}
              />
            </Block>
            <Block title="Localisation ponctuelle" desc="Une annonce pour une date précise, affichée en bandeau sur tout ton site. Elle disparaît toute seule le lendemain.">
              {!draft.locationOverride ? (
                <Button variant="outline" size="sm" onClick={() => up({ locationOverride: { date: new Date().toLocaleDateString("fr-CA"), address: "", note: "" } })}>
                  Annoncer un emplacement
                </Button>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
                    <Input label="Date" type="date" value={draft.locationOverride.date} onChange={(e) => up({ locationOverride: { ...draft.locationOverride!, date: e.target.value } })} />
                    {dateKeyDiffDays(draft.locationOverride.date, new Date().toLocaleDateString("fr-CA")) > 0 && (
                      <Badge tone="neutral" style={{ marginBottom: 8 }}>
                        Annonce expirée
                      </Badge>
                    )}
                  </div>
                  <Input
                    label="Adresse du jour"
                    placeholder="Marché de Laurens, place de la Mairie"
                    value={draft.locationOverride.address}
                    onChange={(e) => up({ locationOverride: { ...draft.locationOverride!, address: e.target.value } })}
                    hint="Le bandeau propose un itinéraire Google Maps vers cette adresse."
                  />
                  <div>
                    <label style={{ display: "block", fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600, color: "var(--ink-800)", marginBottom: 6 }}>Message (optionnel)</label>
                    <textarea
                      rows={2}
                      value={draft.locationOverride.note}
                      onChange={(e) => up({ locationOverride: { ...draft.locationOverride!, note: e.target.value } })}
                      placeholder="Ce soir on n'est pas à Autignac, retrouvez-nous au marché de Laurens !"
                      style={{ width: "100%", boxSizing: "border-box", fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--ink-900)", background: "var(--surface-card)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", padding: "10px 12px", resize: "vertical", lineHeight: 1.5 }}
                    />
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => up({ locationOverride: null })} style={{ alignSelf: "flex-start" }}>
                    Retirer l&apos;annonce
                  </Button>
                </div>
              )}
            </Block>
            <Block title="Guide de démarrage" desc="Le pas-à-pas « Bien démarrer » : ta carte, ton premier article, sa photo et son visuel IA.">
              <Button variant="outline" size="sm" onClick={relaunchTour} disabled={tourResetting}>
                {tourResetting ? "Réinitialisation…" : "Réinitialiser le guide"}
              </Button>
            </Block>
          </>
        )}

        {active === "service" && (
          <>
            <Block title="Modes de commande" desc="Ce que le client peut choisir pour commander en ligne.">
              <SwitchRow label="À emporter" sub="Le client vient chercher sa commande au créneau choisi." checked={modes.emporter !== false} onChange={(v) => up({ modes: { ...modes, emporter: v } })} />
              <SwitchRow label="Livraison" sub="Dans ta zone de livraison." checked={modes.livraison !== false} onChange={(v) => up({ modes: { ...modes, livraison: v } })} />
            </Block>
            <Block title="Créneaux de retrait" desc={`On découpe tes horaires en créneaux et on limite le nombre de ${vocab(config.cuisine).items} par créneau.`}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 14 }}>
                <Select label="Durée d'un créneau" value={String(slots.interval || 15)} onChange={(e) => up({ slots: { ...slots, interval: parseInt(e.target.value, 10) } })}>
                  <option value="10">10 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="20">20 minutes</option>
                  <option value="30">30 minutes</option>
                </Select>
                <Input label={vocab(config.cuisine).capacityLabel} value={String(slots.capacity ?? "")} onChange={(e) => up({ slots: { ...slots, capacity: intOf(e.target.value) } })} hint={vocab(config.cuisine).capacityHint} />
                <Input label="Délai mini (min)" value={String(slots.lead ?? "")} onChange={(e) => up({ slots: { ...slots, lead: intOf(e.target.value) } })} hint="Avant le 1er créneau dispo" />
                <Select label="Commandes à l'avance jusqu'à" value={String(HORIZON_OPTIONS.some((o) => o.value === draft.orderHorizonDays) ? draft.orderHorizonDays : 3)} onChange={(e) => up({ orderHorizonDays: parseInt(e.target.value, 10) })} hint="Vitrine, standard et « Ajouter »">
                  {HORIZON_OPTIONS.map((o) => (
                    <option key={o.value} value={String(o.value)}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div style={{ marginTop: 14, padding: "12px 14px", background: "var(--cream-200)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-text)", fontSize: 13.5, color: "var(--text-body)" }}>
                à plein régime : ~<strong>{Math.round((slots.capacity || 8) * (60 / (slots.interval || 15)))}</strong> {vocab(config.cuisine).items}/heure.
              </div>
              <p style={{ margin: "10px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5 }}>
                Tes clients peuvent commander {(HORIZON_OPTIONS.find((o) => o.value === draft.orderHorizonDays) ?? HORIZON_OPTIONS[3]).sentence} — choisis un délai que ton four peut tenir, le standard téléphonique s&apos;y tient aussi.
              </p>
            </Block>
            <Block title="Livraison" desc="Visible seulement si la livraison est activée.">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 14, marginBottom: 14 }}>
                <Input label="Frais de livraison (€)" value={String(draft.deliveryFee ?? "")} onChange={(e) => up({ deliveryFee: num(e.target.value) })} />
                <Input label="Commande min. (€)" value={String(draft.minOrder ?? "")} onChange={(e) => up({ minOrder: num(e.target.value) })} />
                <Input label="Rayon (km)" value={String(draft.deliveryRadius ?? "")} onChange={(e) => up({ deliveryRadius: num(e.target.value) })} />
              </div>
              <Input label="Quartiers livrés" value={draft.deliveryZones} onChange={(e) => up({ deliveryZones: e.target.value })} />
            </Block>
            {hasStandardSection && (
              <Block title="Standard téléphonique" desc="Le standard répond quand tu ne peux pas : il prend commandes et réservations avec tes créneaux et ta carte. Ses consignes et sa voix se règlent sur sa page.">
                <Button variant="outline" size="sm" onClick={() => router.push("/dashboard/standard?setup=1")}>
                  Ouvrir le standard
                </Button>
              </Block>
            )}
          </>
        )}

        {active === "salle" && (
          <>
            <p style={{ margin: "0 0 16px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-body)", lineHeight: 1.6, maxWidth: 640 }}>
              Dessine ta salle : des zones, des tables nommées, du décor à l&apos;échelle. Tout s&apos;enregistre au fur et à mesure et alimente directement le
              poste de <strong>Salle &amp; caisse</strong> — une table tapée là-bas, c&apos;est une table dessinée ici.
            </p>
            <RoomPlanEditor plan={roomPlan} />
          </>
        )}

        {active === "reservation" && (
          <>
            <Block title="Réservation de table" desc="Laisse tes clients réserver en ligne. Le créneau se ferme quand plus aucune table ne convient.">
              <SwitchRow label="Réservation activée" sub="Ajoute une page « Réserver » au site." checked={resa.enabled !== false} onChange={(v) => up({ reservation: { ...resa, enabled: v } })} />
            </Block>
            <Block
              title="Espaces ouverts à la réservation"
              desc="Les tables réservables de ces espaces sont attribuées automatiquement. Ferme un espace pour le retirer des réservations — le reste du plan continue de tourner."
            >
              {roomPlan.zones.length === 0 ? (
                <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <p style={{ margin: 0, flex: "1 1 260px", fontFamily: "var(--font-text)", fontSize: 14, color: "var(--text-body)", lineHeight: 1.55 }}>
                    Dessine ta salle pour attribuer les tables automatiquement — en attendant, la capacité en couverts fait foi.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setTab("salle")}>
                    Dessiner ma salle
                  </Button>
                </div>
              ) : (
                <>
                  {roomPlan.zones.map((z) => {
                    const ts = roomPlan.tables.filter((t) => t.zoneId === z.id && t.bookable);
                    const seats = ts.reduce((n, t) => n + t.seats, 0);
                    return (
                      <SwitchRow
                        key={z.id}
                        label={z.name}
                        sub={ts.length ? `${ts.length} table${ts.length > 1 ? "s" : ""} réservable${ts.length > 1 ? "s" : ""} · ${seats} couverts` : "Aucune table réservable — coche « Réservable en ligne » sur les tables du plan."}
                        checked={zoneBookable[z.id] ?? z.bookable}
                        onChange={(v) => void toggleZone(z.id, v)}
                      />
                    );
                  })}
                  {planDrawn && !hasBookableTables(livePlan) && (
                    <p style={{ margin: "12px 0 0", padding: "10px 12px", borderRadius: "var(--radius-sm)", background: "var(--amber-100)", color: "var(--amber-500)", fontFamily: "var(--font-text)", fontSize: 13.5, fontWeight: 600 }}>
                      Aucune table n&apos;est réservable : la réservation en ligne est complète tant qu&apos;un espace n&apos;est pas rouvert.
                    </p>
                  )}
                </>
              )}
            </Block>
            <Block title="Capacité de la salle">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 14 }}>
                {planDrawn ? (
                  <div>
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--ink-800)", marginBottom: 6 }}>Capacité calculée</div>
                    <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 26, color: "var(--ink-900)", lineHeight: 1 }}>{capacity.seats} couverts</div>
                    <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>
                      {capacity.tables} table{capacity.tables > 1 ? "s" : ""} réservable{capacity.tables > 1 ? "s" : ""} · elle vient de ton plan de salle.
                    </div>
                  </div>
                ) : (
                  <Input label="Couverts max (salle)" hint="Utilisée tant que ta salle n'est pas dessinée." value={String(resa.seats ?? "")} onChange={(e) => up({ reservation: { ...resa, seats: intOf(e.target.value) } })} />
                )}
                <Input label="Couverts max / résa" value={String(resa.maxParty ?? "")} onChange={(e) => up({ reservation: { ...resa, maxParty: intOf(e.target.value) } })} />
                <Input label="Durée d'une table (min)" value={String(resa.duration ?? "")} onChange={(e) => up({ reservation: { ...resa, duration: intOf(e.target.value) } })} />
              </div>
            </Block>
            <Block title="Créneaux de réservation">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 14 }}>
                <Select label="Pas entre créneaux" value={String(resa.interval || 30)} onChange={(e) => up({ reservation: { ...resa, interval: parseInt(e.target.value, 10) } })}>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">1 heure</option>
                </Select>
                <Input label="Délai mini (min)" value={String(resa.lead ?? "")} onChange={(e) => up({ reservation: { ...resa, lead: intOf(e.target.value) } })} />
                <Input label="Plan figé (min avant le service)" value={String(resa.freeze ?? 60)} onChange={(e) => up({ reservation: { ...resa, freeze: intOf(e.target.value) } })} />
              </div>
              <p style={{ margin: "12px 0 0", fontFamily: "var(--font-text)", fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55 }}>
                Jusque-là, le système peut déplacer des réservations d&apos;une table à l&apos;autre pour caser une grande tablée. Passé ce délai avant le début du
                service, plus rien ne bouge sans toi.
              </p>
            </Block>
            <Block title="Services" desc="Les plages où tu acceptes des tables (midi, soir…).">
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {resa.services.map((svc, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <input value={svc.name} onChange={(e) => setSvc(i, "name", e.target.value)} style={{ ...timeStyle, width: 120, fontVariantNumeric: "normal" }} />
                    <input type="time" value={svc.start} onChange={(e) => setSvc(i, "start", e.target.value)} style={timeStyle} />
                    <span style={{ color: "var(--text-muted)" }}>–</span>
                    <input type="time" value={svc.end} onChange={(e) => setSvc(i, "end", e.target.value)} style={timeStyle} />
                    <IconButton variant="ghost" size="sm" label="Retirer le service" onClick={() => rmSvc(i)}>
                      <X size={15} />
                    </IconButton>
                  </div>
                ))}
                <button onClick={addSvc} style={{ alignSelf: "flex-start", background: "none", border: "none", cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: 5, color: "var(--tomato-600)", fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600 }}>
                  <Plus size={14} /> Ajouter un service
                </button>
              </div>
            </Block>
          </>
        )}

        {active === "paiement" && (
          <>
            <StancerSettings
              config={config}
              partnerConfigured={stancerPartnerConfigured}
              testKeysAllowed={stancerTestKeysAllowed}
              onboarding={stancerOnboarding}
              onEditLegal={() => setTab("infos")}
            />
            <Block title="Moyens de paiement acceptés sur place" desc="Affichés sur ta vitrine, encaissés à l'enlèvement ou la livraison.">
              <SwitchRow label="Carte bancaire" sub="Visa, Mastercard sur place (TPE)." checked={pays.cb !== false} onChange={(v) => up({ payments: { ...pays, cb: v } })} />
              <SwitchRow label="Apple Pay / Google Pay" sub="Paiement express sur place." checked={pays.applepay !== false} onChange={(v) => up({ payments: { ...pays, applepay: v } })} />
              <SwitchRow label="Espèces" sub="À la remise de la commande." checked={pays.especes !== false} onChange={(v) => up({ payments: { ...pays, especes: v } })} />
              <SwitchRow label="Titres-restaurant" sub="Carte et papier, sur place." checked={pays.tickets === true} onChange={(v) => up({ payments: { ...pays, tickets: v } })} />
            </Block>
          </>
        )}

        {active === "caisse" && (
          <>
            <PosSettings config={config} posApiKey={posApiKey} siteUrl={siteUrl} />
            <SumupSettings config={config} sumupConfigured={sumupConfigured} />
          </>
        )}

        {active === "instagram" && <InstagramSettings config={config} instagramConfigured={instagramConfigured} />}

        {active === "appareils" && <DevicesSettings sessions={sessions} />}
        {active === "equipe" && <StaffSettings members={staff} />}

        {active === "domaine" && <DomainSettings config={config} />}

        {active === "transfert" && isPlatformAdmin && (
          <>
            <AdminBanner>Onglet réservé à l&apos;administration plateforme : kit prospect, transfert de propriété, suppression.</AdminBanner>
            <ProspectKitSettings config={config} initialInviteUrl={prospectInviteUrl} />
            <TransferSettings config={config} pendingInvite={pendingInviteEmail} />
            <DeletePizzeriaSettings config={config} />
          </>
        )}

        {active === "abo" && (
          <>
            {subscriptionAccess && (
              <SubscriptionSettings
                subscription={subscription}
                access={subscriptionAccess}
                payments={subscriptionPayments}
                billingConfigured={billingConfigured}
                mode={billingMode}
                pricing={pricing}
                outcome={subscriptionOutcome}
              />
            )}
            <OwnerTransferSettings config={config} pendingTransfer={pendingOwnerTransfer} />
          </>
        )}
      </div>
    </div>
  );
}
