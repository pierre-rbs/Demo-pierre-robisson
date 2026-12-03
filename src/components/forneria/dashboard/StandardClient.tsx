"use client";
/**
 * Forneria — la page « Standard téléphonique » du back-office.
 *
 * Trois états. Pas activé : le pitch, et « Demander l'activation » (le
 * pilote est activé par la plateforme, pizzeria par pizzeria — l'admin voit
 * ici sa zone pour attribuer un numéro). Activé sans appel : la mise en
 * route — le numéro, le renvoi d'appel à faire sur son propre téléphone
 * (codes copiables), l'appel de test, les consignes, la voix, la validation,
 * les ruptures. En service : les appels, les rappels à faire, les ruptures
 * en raccourci, et les réglages repliés dessous.
 *
 * Le standard est EN PLUS du téléphone du pizzaiolo, jamais à la place :
 * on ne lui dit pas comment tenir sa ligne, on lui donne les codes.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Check, ChevronDown, ChevronUp, Copy, MessageSquare, PhoneCall, PhoneForwarded, PhoneOutgoing, Receipt, RefreshCw, Voicemail } from "lucide-react";
import { Badge, Button, Card, IconButton, Input, Select, Switch, Tabs, Textarea } from "../ui";
import { AdminZone } from "../AdminMark";
import { SaveStatus } from "./SaveStatus";
import { useAutoSave, useServerRebase } from "@/hooks/useAutoSave";
import { diffPatch } from "@/lib/forneria/config-patch";
import { updatePizzeriaConfig } from "@/lib/forneria/actions/config";
import { disableStandard, enableStandard, requestStandardActivation, startTestCall, syncStandardAgentAction } from "@/lib/forneria/actions/standard";
import { STANDARD_VOICES } from "@/lib/forneria/standard/voices";
import type { StandardUsage } from "@/lib/forneria/standard/usage";
import { formatPhoneFR, forwardingCodes, isVerifiedPolyvalentFR } from "@/lib/forneria/standard-ui";
import { dateKeyLabel } from "@/lib/forneria/time";
import { dateKeyInTz } from "@/lib/forneria/time";
import type { MenuItem, PhoneCall as PhoneCallRow, PizzeriaConfig } from "@/lib/forneria/types";
import { RupturesBlock } from "./RupturesBlock";
import { StandardCalls } from "./StandardCalls";

type StandardSettings = Pick<PizzeriaConfig, "standardInstructions" | "standardVoice" | "standardOrderValidation" | "standardSmsRecap">;
const settingsOf = (c: PizzeriaConfig): StandardSettings => ({
  standardInstructions: c.standardInstructions,
  standardVoice: c.standardVoice,
  standardOrderValidation: c.standardOrderValidation,
  standardSmsRecap: c.standardSmsRecap,
});
/** Les réglages tels que le serveur les stocke (consignes rognées et bornées, comme
 * updatePizzeriaConfig) : l'écho d'une sauvegarde ne doit pas passer pour un
 * changement venu d'ailleurs — sinon l'espace qu'on vient de taper disparaîtrait. */
const storedSettings = (s: StandardSettings): StandardSettings => ({
  ...s,
  standardInstructions: (s.standardInstructions ?? "").trim().slice(0, 2000),
});

const h2: React.CSSProperties = { margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.02em", fontSize: 26, color: "var(--ink-900)", lineHeight: 1.1 };
const h3: React.CSSProperties = { margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", letterSpacing: "0.03em", fontSize: 18, color: "var(--ink-900)" };
const body: React.CSSProperties = { margin: 0, fontFamily: "var(--font-text)", fontSize: 14.5, color: "var(--text-body)", lineHeight: 1.6 };
const muted: React.CSSProperties = { ...body, fontSize: 13.5, color: "var(--text-muted)" };
const mono: React.CSSProperties = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 15, fontWeight: 700, letterSpacing: "0.04em", color: "var(--ink-900)" };

function Block({ title, desc, children, extra }: { title: string; desc?: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <Card padding="lg">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: desc ? 6 : 14 }}>
        <h3 style={h3}>{title}</h3>
        {extra}
      </div>
      {desc && <p style={{ ...muted, marginBottom: 14 }}>{desc}</p>}
      {children}
    </Card>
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

function CopyCode({ code, sub }: { code: string; sub?: string }) {
  const copy = () => {
    navigator.clipboard?.writeText(code).then(
      () => toast.success("Code copié"),
      () => toast.error("Copie impossible — note-le à la main."),
    );
  };
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 12px", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)", background: "var(--cream-100)" }}>
      <div>
        <div style={mono}>{code}</div>
        {sub && <div style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: "var(--text-muted)" }}>{sub}</div>}
      </div>
      <IconButton size="sm" label="Copier le code" onClick={copy}>
        <Copy size={15} />
      </IconButton>
    </div>
  );
}

const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;

const OPERATORS: [string, string][] = [
  ["Orange", "https://espace-client.orange.fr"],
  ["SFR", "https://espace-client.sfr.fr"],
  ["Bouygues Telecom", "https://www.bouyguestelecom.fr/mon-compte"],
  ["Free", "https://subscribe.free.fr/login/"],
];

export function StandardClient({
  config,
  calls,
  menu,
  role,
  isPlatformAdmin,
  standardConfigured,
  smsConfigured,
  usage,
  initialSetup = false,
}: {
  config: PizzeriaConfig;
  calls: PhoneCallRow[];
  menu: MenuItem[];
  role: "owner" | "member";
  isPlatformAdmin: boolean;
  standardConfigured: boolean;
  smsConfigured: boolean;
  usage: StandardUsage | null;
  /** ?setup=1 : les réglages s'ouvrent dépliés (lien depuis les Réglages). */
  initialSetup?: boolean;
}) {
  const router = useRouter();
  const enabled = config.standardEnabled;
  const view: "pitch" | "setup" | "running" = !enabled ? "pitch" : calls.length === 0 ? "setup" : "running";
  const [sound, setSound] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(initialSetup);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [testPhone, setTestPhone] = React.useState(config.phone || "");
  const [testCooldown, setTestCooldown] = React.useState(false);
  const [tab, setTab] = React.useState("mobile");

  // Réglages autosauvés : consignes (debounce), voix et interrupteurs (immédiat).
  const [draft, setDraft] = React.useState<StandardSettings>(() => settingsOf(config));
  const initialRef = React.useRef(draft);
  const autosave = useAutoSave(
    draft,
    initialRef.current,
    (d, base) => {
      // Seules les clés modifiées partent : des consignes changées par l'assistant
      // ne sont pas écrasées par l'écran resté ouvert.
      const patch = diffPatch(storedSettings(base), storedSettings(d));
      return Object.keys(patch).length ? updatePizzeriaConfig(patch) : Promise.resolve({ ok: true });
    },
    () => router.refresh(),
  );
  const { saveState, persist, markImmediate } = autosave;
  const serverSettings = React.useMemo(() => settingsOf(config), [config]);
  useServerRebase(serverSettings, autosave, setDraft, storedSettings);
  const up = (patch: Partial<StandardSettings>, immediate = false) => {
    if (immediate) markImmediate();
    setDraft((d) => ({ ...d, ...patch }));
  };

  React.useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => router.refresh(), 20000);
    return () => clearInterval(id);
  }, [enabled, router]);

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, okText?: string) => {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error ?? "Ça n'a pas marché, réessaie.");
      return false;
    }
    if (okText) toast.success(okText);
    router.refresh();
    return true;
  };

  const testCall = async () => {
    const ok = await run("test", () => startTestCall(testPhone), "Ton téléphone va sonner d'ici quelques secondes — décroche et passe une commande d'essai !");
    if (ok) {
      setTestCooldown(true);
      setTimeout(() => setTestCooldown(false), 30000);
    }
  };

  const tz = config.timezone || "Europe/Paris";
  const requestedLabel = config.standardRequestedAt ? dateKeyLabel(dateKeyInTz(new Date(config.standardRequestedAt), tz)) : null;

  /* ------------------------------------------------------------ admin */
  const adminZone = isPlatformAdmin && (
    <AdminZone label="Admin · Pilote standard">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ ...body, fontSize: 14 }}>
          {enabled ? (
            <>
              <strong>Activé</strong> · {formatPhoneFR(config.standardNumber)}
              {usage && (
                <span style={{ color: "var(--text-muted)" }}>
                  {" "}
                  · ce mois : {usage.calls} appel{usage.calls > 1 ? "s" : ""} · {usage.minutes} min · {eur(usage.totalEur ?? usage.costEur)} tout compris (appels {eur(usage.costEur)} · SMS {eur(usage.smsEur ?? 0)} · numéro {eur(usage.numberEur ?? 0)})
                </span>
              )}
            </>
          ) : requestedLabel ? (
            <>
              <strong>Demande reçue</strong> le {requestedLabel}
            </>
          ) : (
            <strong>Non activé</strong>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!enabled ? (
            <Button variant="secondary" size="sm" loading={busy === "enable"} disabled={!standardConfigured} title={standardConfigured ? undefined : "Plateforme téléphonique non configurée sur cet environnement (ElevenLabs / STANDARD_WEBHOOK_SECRET)"} onClick={() => run("enable", () => enableStandard(config.id), "Standard activé.")}>
              {config.standardNumber ? "Réactiver" : "Attribuer un numéro et activer"}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" loading={busy === "disable"} onClick={() => confirm("Désactiver le standard ? Les appels ne sont plus pris ; le numéro reste réservé trente jours.") && run("disable", () => disableStandard(config.id), "Standard désactivé.")}>
              Désactiver
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            iconLeft={<RefreshCw size={14} />}
            loading={busy === "sync"}
            onClick={async () => {
              setBusy("sync");
              const r = await syncStandardAgentAction();
              setBusy(null);
              (r.ok ? toast.success : toast.error)(r.lines.join("\n"), { duration: 8000 });
            }}
          >
            Synchroniser l&apos;agent
          </Button>
        </div>
      </div>
      {!standardConfigured && <p style={{ ...muted, margin: "8px 0 0" }}>Plateforme téléphonique non configurée sur cet environnement (variables ElevenLabs / Twilio) — voir .env.example.</p>}
    </AdminZone>
  );

  /* ------------------------------------------------------------ pitch */
  if (view === "pitch") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 820 }}>
        <div>
          <h2 style={h2}>Standard téléphonique</h2>
          <p style={{ ...muted, marginTop: 4 }}>Il répond quand tu ne peux pas — en plus de ton téléphone, jamais à la place.</p>
        </div>
        {adminZone}
        <Card padding="lg">
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
            <span style={{ width: 46, height: 46, borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--tomato-50)", color: "var(--tomato-600)" }}>
              <PhoneCall size={22} />
            </span>
            <h3 style={{ ...h3, fontSize: 20 }}>Un standard qui décroche à ta place, 24h/24</h3>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
            {[
              [<Receipt key="r" size={16} />, "Il connaît ta carte, tes horaires et tes créneaux : il prend la commande et la pose dans Commandes, comme une commande en ligne."],
              [<MessageSquare key="m" size={16} />, "Il prend les réservations de table et renseigne les clients — adresse, parking, allergènes — avec tes consignes."],
              [<Voicemail key="v" size={16} />, "Tu retrouves chaque appel ici, résumé, avec un « à rappeler » quand il vaut mieux que ce soit toi."],
            ].map(([icon, text], i) => (
              <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <span style={{ color: "var(--basil-600)", marginTop: 3 }}>{icon}</span>
                <p style={body}>{text}</p>
              </div>
            ))}
          </div>
          <p style={{ ...muted, marginBottom: 16 }}>Tu gardes ton numéro et tes habitudes : tu renvoies ta ligne vers le standard seulement quand tu es occupé ou fermé.</p>
          {role === "owner" ? (
            config.standardRequestedAt ? (
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <Badge tone="basil" dot>
                  Demande envoyée{requestedLabel ? ` le ${requestedLabel}` : ""}
                </Badge>
                <span style={muted}>On te rappelle pour l&apos;activer ensemble.</span>
              </div>
            ) : (
              <Button variant="primary" iconLeft={<PhoneForwarded size={16} />} loading={busy === "request"} onClick={() => run("request", requestStandardActivation, "Demande envoyée — on te rappelle pour tout mettre en place.")}>
                Demander l&apos;activation
              </Button>
            )
          ) : (
            <p style={muted}>L&apos;activation se demande par le propriétaire du compte.</p>
          )}
        </Card>
      </div>
    );
  }

  /* --------------------------------------------------------- réglages */
  const codes = forwardingCodes(config.standardNumber || "");
  const numberCard = (
    <Block title="Ton numéro de standard" desc="C'est le numéro vers lequel tu renvoies ta ligne. Tes clients continuent d'appeler ton numéro habituel — rien ne change pour eux.">
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 34, color: "var(--ink-900)", fontVariantNumeric: "tabular-nums", letterSpacing: "0.02em" }}>{formatPhoneFR(config.standardNumber)}</span>
        <IconButton label="Copier le numéro" onClick={() => navigator.clipboard?.writeText(config.standardNumber || "").then(() => toast.success("Numéro copié"))}>
          <Copy size={16} />
        </IconButton>
      </div>
    </Block>
  );
  const forwardingCard = (
    <Block title="Renvoyer ta ligne vers le standard" desc="Depuis ton propre téléphone, une fois. Tu choisis quand le standard répond.">
      <Tabs
        items={[
          { value: "mobile", label: "Téléphone mobile" },
          { value: "fixe", label: "Ligne fixe (box)" },
        ]}
        value={tab}
        onChange={setTab}
        style={{ marginBottom: 14 }}
      />
      {tab === "mobile" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 14 }}>
          <Card padding="md" style={{ borderColor: "var(--basil-500)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
              <strong style={{ fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)" }}>Seulement quand tu ne réponds pas</strong>
              <Badge tone="basil" solid>
                Conseillé
              </Badge>
            </div>
            <p style={{ ...muted, marginBottom: 10 }}>Tu décroches quand tu peux ; le standard prend le reste.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <CopyCode code={codes.noAnswer} sub="pas de réponse" />
              <CopyCode code={codes.busy} sub="ligne occupée" />
            </div>
          </Card>
          <Card padding="md">
            <strong style={{ fontFamily: "var(--font-text)", fontSize: 15, color: "var(--ink-900)", display: "block", marginBottom: 6 }}>Tout renvoyer</strong>
            <p style={{ ...muted, marginBottom: 10 }}>Quand tu es au four, ou fermé : chaque appel va au standard.</p>
            <CopyCode code={codes.unconditional} sub="tous les appels" />
          </Card>
          <div style={{ gridColumn: "1 / -1" }}>
            <p style={{ ...body, marginBottom: 6 }}>
              <strong>1.</strong> Copie le code · <strong>2.</strong> Colle-le dans le clavier de ton téléphone · <strong>3.</strong> Appuie sur Appeler — ton opérateur confirme.
            </p>
            <details>
              <summary style={{ ...muted, cursor: "pointer" }}>Pour arrêter le renvoi</summary>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                <CopyCode code={codes.cancelNoAnswer} sub="stop « pas de réponse »" />
                <CopyCode code={codes.cancelBusy} sub="stop « occupé »" />
                <CopyCode code={codes.cancelAll} sub="stop « tout renvoyer »" />
              </div>
            </details>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {OPERATORS.map(([name, url]) => (
            <div key={name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", border: "1px solid var(--border-hair)", borderRadius: "var(--radius-sm)" }}>
              <span style={body}>
                <strong>{name}</strong> — espace client → Ligne fixe / Téléphone → Renvoi d&apos;appel → vers <span style={mono}>{codes.national}</span>
              </span>
              <a href={url} target="_blank" rel="noopener noreferrer" style={{ fontFamily: "var(--font-text)", fontSize: 13, fontWeight: 600, color: "var(--tomato-600)", whiteSpace: "nowrap" }}>
                Ouvrir
              </a>
            </div>
          ))}
          <p style={{ ...muted, marginTop: 4 }}>Tu n&apos;y arrives pas ? Écris-nous, on le fait avec toi au téléphone.</p>
        </div>
      )}
    </Block>
  );
  // Un 09 ordinaire reçoit mais n'appelle pas (un automate n'a le droit d'émettre que depuis
  // un numéro NPV) : le test se fait alors dans le sens des vrais appels — c'est lui qui appelle.
  const testCard = isVerifiedPolyvalentFR(config.standardNumber) ? (
    <Block title="Tester" desc="Le standard t'appelle : tu entends sa voix, tu passes une commande d'essai. Elle arrive dans Commandes comme une vraie — tu pourras l'annuler.">
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, flexWrap: "wrap" }}>
        <Input label="Ton numéro" type="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} containerStyle={{ minWidth: 220 }} />
        <Button variant="primary" iconLeft={<PhoneOutgoing size={16} />} loading={busy === "test"} disabled={testCooldown} onClick={testCall}>
          {testCooldown ? "Appel en cours…" : "M'appeler pour tester"}
        </Button>
      </div>
    </Block>
  ) : (
    <Block title="Tester" desc="Appelle ton standard depuis ton téléphone : tu entends sa voix, tu passes une commande d'essai. Elle arrive dans Commandes comme une vraie — tu pourras l'annuler.">
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Button
          variant="primary"
          iconLeft={<PhoneCall size={16} />}
          onClick={() => {
            window.location.href = `tel:${config.standardNumber}`;
          }}
        >
          Appeler le {formatPhoneFR(config.standardNumber)}
        </Button>
        <span style={muted}>Sur un ordinateur, compose-le sur ton téléphone.</span>
      </div>
    </Block>
  );
  const consignesCard = (
    <Block title="Consignes au standard" desc="Ce que le standard doit savoir et dire. Une ligne par consigne." extra={<SaveStatus state={saveState} onRetry={persist} />}>
      <Textarea
        rows={5}
        value={draft.standardInstructions}
        onChange={(e) => up({ standardInstructions: e.target.value })}
        placeholder={"On ne fait pas de pâte sans gluten.\nParking gratuit derrière le restaurant.\nPas de livraison le dimanche.\nLes grosses commandes (10 pizzas et plus) : demander à rappeler."}
        style={{ width: "100%", boxSizing: "border-box" }}
      />
      <div style={{ marginTop: 12, maxWidth: 360 }}>
        <Select label="Voix" value={draft.standardVoice} onChange={(e) => up({ standardVoice: e.target.value }, true)}>
          {STANDARD_VOICES.map((v) => (
            <option key={v.key} value={v.key}>
              {v.label}
            </option>
          ))}
        </Select>
      </div>
    </Block>
  );
  const validationCard = (
    <Block title="Commandes prises au standard">
      <SwitchRow
        label="Je confirme moi-même chaque commande prise par le standard"
        sub={smsConfigured ? "La commande arrive « À confirmer » : le client reçoit un SMS dès que tu acceptes ou refuses." : "La commande arrive « À confirmer » : pense à rappeler le client pour confirmer."}
        checked={draft.standardOrderValidation}
        onChange={(v) => up({ standardOrderValidation: v }, true)}
      />
      {smsConfigured && <SwitchRow label="SMS de récapitulatif au client" sub="Après chaque commande prise au standard, le client reçoit le récap et l'heure de retrait." checked={draft.standardSmsRecap} onChange={(v) => up({ standardSmsRecap: v }, true)} />}
    </Block>
  );

  const header = (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
      <div>
        <h2 style={h2}>Standard téléphonique</h2>
        <p style={{ ...muted, marginTop: 4 }}>Il répond quand tu ne peux pas — en plus de ton téléphone, jamais à la place.</p>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Badge tone="basil" solid dot>
          En service · {formatPhoneFR(config.standardNumber)}
        </Badge>
        <Switch checked={sound} onChange={setSound} label="Son" />
      </div>
    </div>
  );

  /* ------------------------------------------------------------ setup */
  if (view === "setup") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 920 }}>
        {header}
        {adminZone}
        {numberCard}
        {forwardingCard}
        {testCard}
        {consignesCard}
        {validationCard}
        <RupturesBlock config={config} menu={menu} variant="full" />
        <Card padding="md">
          <p style={muted}>Aucun appel pour l&apos;instant. Dès que ton renvoi est en place, les appels que tu ne prends pas arrivent ici — avec ce que le client voulait.</p>
        </Card>
      </div>
    );
  }

  /* ---------------------------------------------------------- running */
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {header}
      {adminZone}
      <RupturesBlock config={config} menu={menu} variant="compact" />
      <StandardCalls config={config} calls={calls} sound={sound} />
      <div>
        <button onClick={() => setSettingsOpen((v) => !v)} style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8, border: "1px solid var(--border-strong)", background: "var(--surface-card)", color: "var(--ink-900)", borderRadius: "var(--radius-sm)", padding: "9px 14px", fontFamily: "var(--font-text)", fontSize: 14, fontWeight: 600 }}>
          {settingsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />} Réglages du standard
          {settingsOpen && saveState !== "saved" && <Check size={14} style={{ opacity: 0 }} />}
        </button>
        {settingsOpen && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 14, maxWidth: 920 }}>
            {numberCard}
            {forwardingCard}
            {testCard}
            {consignesCard}
            {validationCard}
          </div>
        )}
      </div>
    </div>
  );
}
