"use client";
/**
 * Réglages › Caisse & cuisine — les bons de commande en cuisine.
 *
 * D'abord ce qu'on veut (un bon par commande, le mode ticket papier, un essai),
 * ensuite comment l'imprimante est reliée : le guide animé « Relier ton
 * imprimante » (PrinterGuide), qui fait choisir entre le PC du comptoir, une
 * Epson ou une Star en réseau — ou les trouve par trois questions — et pose
 * les réglages au fil de ses étapes. Cette carte garde l'état (impression,
 * clé, poste) et le lui prête.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Printer, Tv, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Badge, Button, Card, Switch } from "../ui";
import { generatePosKey, printTestTicket, revokePosKey, setPaperMode, setPrintEnabled } from "@/lib/forneria/actions/pos";
import { usePrintStation } from "./PrintStation";
import { PrinterGuide } from "./PrinterGuide";
import type { PizzeriaConfig } from "@/lib/forneria/types";

const text: React.CSSProperties = { margin: 0, fontFamily: "var(--font-text)", fontSize: 13.5, lineHeight: 1.55, color: "var(--text-muted)" };
const label: React.CSSProperties = { fontFamily: "var(--font-text)", fontSize: 15, fontWeight: 600, color: "var(--ink-900)" };

function Block({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <Card padding="lg" style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 18, color: "var(--ink-900)" }}>{title}</h3>
      {desc && <p style={{ ...text, margin: "0 0 18px" }}>{desc}</p>}
      {children}
    </Card>
  );
}

function ToggleRow({ title, desc, checked, onChange, disabled }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "14px 0", borderTop: "1px solid var(--border-hair)", opacity: disabled ? 0.55 : 1 }}>
      <div>
        <div style={label}>{title}</div>
        <div style={{ ...text, fontSize: 13 }}>{desc}</div>
      </div>
      <Switch checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}



export function PosSettings({ config, posApiKey, siteUrl }: { config: PizzeriaConfig; posApiKey: string | null; siteUrl: string }) {
  const router = useRouter();
  const [key, setKey] = React.useState<string | null>(posApiKey);
  const [print, setPrint] = React.useState(config.posPrint);
  const [paper, setPaper] = React.useState(config.kitchenPaperMode === true);
  const [station, setStation] = usePrintStation(config.id);
  const [busy, setBusy] = React.useState<"" | "gen" | "revoke" | "toggle" | "paper" | "test">("");
  const [error, setError] = React.useState<string | null>(null);
  const [testSent, setTestSent] = React.useState(false);

  const cloudprntUrl = key ? `${siteUrl}/api/pos/cloudprnt/${config.id}?key=${key}` : "";
  const epsonUrl = key ? `${siteUrl}/api/pos/epson/${config.id}?key=${key}` : "";

  const act = async (kind: typeof busy, fn: () => Promise<{ ok: true } | { ok: false; error: string }>, rollback?: () => void) => {
    setBusy(kind);
    setError(null);
    const res = await fn();
    setBusy("");
    if (!res.ok) {
      rollback?.();
      setError(res.error);
      return false;
    }
    router.refresh();
    return true;
  };

  const onTogglePrint = (v: boolean) => {
    setPrint(v);
    if (!v) setPaper(false);
    void act("toggle", () => setPrintEnabled(v), () => setPrint(!v));
  };
  const onTogglePaper = (v: boolean) => {
    setPaper(v);
    void act("paper", () => setPaperMode(v), () => setPaper(!v));
  };
  const onTest = async () => {
    setTestSent(false);
    if (await act("test", printTestTicket)) setTestSent(true);
  };
  const onGenerate = async () => {
    setBusy("gen");
    setError(null);
    const res = await generatePosKey();
    setBusy("");
    if (!res.ok) return setError(res.error);
    setKey(res.key);
    router.refresh();
  };
  const onRevoke = async () => {
    if (!confirm("Révoquer la clé d'accès ? Les imprimantes réseau cesseront de recevoir les bons.")) return;
    if (await act("revoke", revokePosKey)) {
      setKey(null);
      setPrint(false);
      setPaper(false);
    }
  };

  const status = !print ? (
    <Badge tone="neutral">Impression coupée</Badge>
  ) : paper ? (
    <Badge tone="basil" solid>
      Ticket papier
    </Badge>
  ) : (
    <Badge tone="basil" solid>
      Impression active
    </Badge>
  );

  return (
    <>
      <Block
        title="Bons de commande en cuisine"
        desc="Chaque commande — en ligne, téléphone, standard, comptoir — sort en bon dès qu'elle arrive : la cuisine travaille au papier, sans écran."
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <Printer size={18} color="var(--text-muted)" />
          {status}
        </div>
        <ToggleRow title="Imprimer un bon pour chaque commande" desc="Et un bon « SUITE » pour chaque nouvel envoi d'une table." checked={print} onChange={onTogglePrint} disabled={busy === "toggle"} />
        <ToggleRow
          title="Mode ticket papier"
          desc="Le bon imprimé vaut acceptation : la commande passe directement en préparation, puis quitte l'écran 30 min après son heure de retrait. Il ne reste qu'à encaisser."
          checked={paper}
          onChange={onTogglePaper}
          disabled={!print || busy === "paper"}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", paddingTop: 14, borderTop: "1px solid var(--border-hair)" }}>
          <Button variant="outline" size="sm" iconLeft={<Printer size={15} />} onClick={onTest} loading={busy === "test"} disabled={!print || busy !== ""}>
            Imprimer un bon de test
          </Button>
          {testSent && <span style={{ ...text, fontSize: 13, color: "var(--basil-600)" }}>Envoyé : il sort sur l&apos;imprimante reliée dans les secondes qui suivent.</span>}
        </div>
        {error && <p style={{ ...text, margin: "14px 0 0", color: "var(--tomato-600)" }}>{error}</p>}
      </Block>

      <Card padding="lg" style={{ marginBottom: 18 }}>
        <PrinterGuide
          print={print}
          onTogglePrint={onTogglePrint}
          station={station}
          setStation={setStation}
          keyValue={key}
          onGenerateKey={onGenerate}
          epsonUrl={epsonUrl}
          cloudprntUrl={cloudprntUrl}
          busy={busy}
          seenAt={config.printerSeenAt ?? null}
          seenVia={config.printerSeenVia ?? null}
        />
        {key && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border-hair)" }}>
            <span style={{ ...text, fontSize: 12.5 }}>Une adresse d&apos;imprimante réseau est active. Elle donne accès à tes bons : révoque-la si elle a pu fuiter.</span>
            <Button variant="ghost" size="sm" onClick={onRevoke} disabled={busy !== ""}>
              Révoquer l&apos;adresse
            </Button>
          </div>
        )}
        {error && <p style={{ ...text, margin: "14px 0 0", color: "var(--tomato-600)" }}>{error}</p>}
      </Card>

      <Block title="Écran cuisine (KDS)" desc="Tu préfères un écran ? Affiche les commandes en direct sur n'importe quelle tablette posée en cuisine. Rien à installer.">
        <Link href="/kds" target="_blank" rel="noopener" style={{ textDecoration: "none" }}>
          <Button variant="outline" iconLeft={<Tv size={16} />} iconRight={<ExternalLink size={14} />}>
            Ouvrir l&apos;écran cuisine
          </Button>
        </Link>
      </Block>
    </>
  );
}
