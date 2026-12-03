"use client";
/**
 * Forneria — le calendrier du planning éditorial, en frise : une ligne par
 * mois (deux en arrière, neuf devant), une colonne par jour du mois. Tout
 * tient sous les stats sans défiler, et on lit d'un coup d'œil les jours
 * publiés, ceux dont le post est prêt et ceux qui restent à faire.
 *
 * Chaque case est cliquable : celles qui portent un post l'ouvrent dans la
 * liste juste en dessous, les autres proposent d'en caler un à cette date.
 *
 * La grille ne décide de rien : la fenêtre de mois et l'état d'un jour
 * viennent de content-schedule.ts (fonctions pures, testées). Seules les
 * couleurs vivent ici — même partage que STATUS_TONE dans ContenuClient.
 */
import * as React from "react";
import { CalendarPlus } from "lucide-react";
import { Button, Card, Select } from "../ui";
import { Tooltip, anchorOf, type TooltipAnchor } from "../Tooltip";
import type { ContentPostRow, ContentPostTypeRow } from "@/lib/forneria/content-types";
import { statusLabel } from "@/lib/forneria/content-types";
import {
  calendarMonths,
  dayCellState,
  isWeekendIso,
  latePostCount,
  monthRowDays,
  planningRunway,
  type ContentDayState,
} from "@/lib/forneria/content-schedule";

/** Le rendu d'un état. Une échelle qui monte du beige au vert — beige « le
 * créneau existe, rien n'est écrit », ambre « ça attend », vert « c'est en
 * ligne » — et le rouge hors échelle, pour ce qui aurait dû être publié. */
const CELL: Record<Exclude<ContentDayState, "vide">, { bg: string; border: string; label: string }> = {
  retard: { bg: "var(--tomato-500)", border: "var(--tomato-600)", label: "En retard" },
  a_faire: { bg: "var(--stone-300)", border: "var(--stone-400)", label: "À faire" },
  pret: { bg: "var(--amber-400)", border: "var(--amber-500)", label: "Prêt" },
  publie: { bg: "var(--basil-500)", border: "var(--basil-600)", label: "Publié" },
  abandonne: { bg: "transparent", border: "var(--border-strong)", label: "Abandonné" },
};

/** Toujours en légende ; les deux autres n'y entrent que s'ils existent. */
const LEGEND_ALWAYS = ["a_faire", "pret", "publie"] as const;
const LEGEND_MAYBE = ["retard", "abandonne"] as const;

/** Les repères de la règle du haut : assez pour situer, pas assez pour charger. */
const TICKS = [1, 5, 10, 15, 20, 25, 30];

const monthFmt = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const shortFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « Lundi 24 août 2026 » — l'en-tête de toutes les bulles. L'année compte :
 * la fenêtre couvre douze mois et franchit un nouvel an. */
const dayHeading = (iso: string) => cap(dayFmt.format(utc(iso)));

/** La frise ne grandit pas avec l'écran : passé cette largeur, des cases de
 * 30 px pour trois posts par semaine seraient du vide étiré. */
const MAX_WIDTH = 620;
const GUTTER = 54;
const gridStyle: React.CSSProperties = {
  flex: 1,
  display: "grid",
  gridTemplateColumns: "repeat(31, 1fr)",
  gap: 2,
};

/** Un jour survolé ou ouvert : sa date, et où la bulle doit se poser. */
type Spot = { iso: string; anchor: TooltipAnchor };

export function ContentCalendar({
  posts,
  types,
  today,
  onPick,
  onCreate,
}: {
  posts: ContentPostRow[];
  types: ContentPostTypeRow[];
  today: string;
  /** Ouvrir le post dans la liste du planning, juste en dessous. */
  onPick: (post: ContentPostRow) => void;
  /** Créer un post vide à cette date, puis l'ouvrir. */
  onCreate: (iso: string, typeId: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [hover, setHover] = React.useState<Spot | null>(null);
  const [creating, setCreating] = React.useState<Spot | null>(null);

  const byDay = React.useMemo(() => {
    const m = new Map<string, ContentPostRow[]>();
    for (const p of posts) m.set(p.scheduledFor, [...(m.get(p.scheduledFor) ?? []), p]);
    return m;
  }, [posts]);

  const typeById = React.useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const months = React.useMemo(() => calendarMonths(today), [today]);

  const legend = [
    ...LEGEND_ALWAYS,
    ...LEGEND_MAYBE.filter((s) =>
      [...byDay].some(([iso, list]) => dayCellState(list.map((p) => p.status), iso, today) === s),
    ),
  ];

  if (!posts.length) return null;

  const openCreate = (spot: Spot) => {
    setHover(null);
    setCreating(spot);
  };

  return (
    <Card padding="md" style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 14, flexWrap: "wrap", marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontFamily: "var(--font-display)", textTransform: "uppercase", fontSize: 15, color: "var(--ink-900)" }}>
          Calendrier
        </h3>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {legend.map((s) => (
            <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)" }}>
              <span aria-hidden style={{ width: 11, height: 11, borderRadius: 3, background: CELL[s].bg, border: `1px solid ${CELL[s].border}`, boxSizing: "border-box" }} />
              {CELL[s].label}
            </span>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "flex-start", gap: 26, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 420px", maxWidth: MAX_WIDTH }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }} aria-hidden>
          <span style={{ width: GUTTER, flex: "none" }} />
          <div style={gridStyle}>
            {Array.from({ length: 31 }, (_, i) => (
              <span key={i} style={{ textAlign: "center", fontFamily: "var(--font-text)", fontSize: 9, color: "var(--text-subtle)", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>
                {TICKS.includes(i + 1) ? i + 1 : ""}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {months.map(({ year, month }, i) => (
            <MonthRow
              key={`${year}-${month}`}
              year={year}
              month={month}
              withYear={i === 0 || month === 1}
              byDay={byDay}
              today={today}
              onPick={onPick}
              onCreate={openCreate}
              onHover={setHover}
            />
          ))}
        </div>
      </div>

        <SideStats posts={posts} today={today} />
      </div>

      {creating && (
        <Tooltip key={creating.iso} anchor={creating.anchor} tone="card" interactive onDismiss={() => setCreating(null)}>
          <CreateDay
            iso={creating.iso}
            types={types}
            onCreate={onCreate}
            onDone={() => setCreating(null)}
          />
        </Tooltip>
      )}

      {hover && !creating && (
        <Tooltip key={hover.iso} anchor={hover.anchor}>
          <DayTip iso={hover.iso} list={byDay.get(hover.iso) ?? []} today={today} typeById={typeById} />
        </Tooltip>
      )}
    </Card>
  );
}

/* -------------------------------------------------------- Les deux stats */

const TONE = {
  tomato: "var(--tomato-500)",
  amber: "var(--amber-400)",
  basil: "var(--basil-500)",
  neutral: "var(--stone-300)",
} as const;

/**
 * Ce que les quatre tuiles du haut ne disent pas : ce qui est passé sans
 * partir, et combien de temps il reste avant que la frise se vide. Elles
 * occupent la place laissée à droite de la frise, et passent dessous quand
 * l'écran ne la donne plus.
 */
function SideStats({ posts, today }: { posts: ContentPostRow[]; today: string }) {
  const late = latePostCount(posts, today);
  const runway = planningRunway(posts.map((p) => p.scheduledFor), today);

  return (
    <div style={{ flex: "1 1 190px", minWidth: 176, maxWidth: 300, display: "flex", flexDirection: "column", gap: 16 }}>
      <MiniStat
        label="En retard"
        value={late ? `${late} post${late > 1 ? "s" : ""}` : "Aucun"}
        note={late ? "à rattraper ou à classer" : "rien n'est resté en plan"}
        tone={late ? "tomato" : "basil"}
      />
      <MiniStat
        label="Planifié jusqu'au"
        value={runway.last ? cap(shortFmt.format(utc(runway.last))) : "—"}
        note={
          runway.days === 0
            ? "le planning est à sec"
            : `${runway.days} jour${runway.days > 1 ? "s" : ""} d'avance`
        }
        // Sous une semaine d'avance, générer le mois suivant devient urgent —
        // le bouton qui le fait est juste sous la frise.
        tone={runway.days === 0 ? "tomato" : runway.days < 7 ? "amber" : "neutral"}
      />
    </div>
  );
}

function MiniStat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone: keyof typeof TONE;
}) {
  return (
    <div style={{ borderLeft: `3px solid ${TONE[tone]}`, paddingLeft: 12 }}>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
        {label}
      </div>
      <div style={{ fontFamily: "var(--font-display)", fontSize: 23, fontWeight: 700, color: "var(--ink-900)", lineHeight: 1.15, marginTop: 3 }}>
        {value}
      </div>
      <div style={{ fontFamily: "var(--font-text)", fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}>{note}</div>
    </div>
  );
}

/* ------------------------------------------------------------ Les bulles */

/** Le contenu de l'infobulle : la date en tête, puis chaque post du jour. Le
 * retard est dit en toutes lettres — c'est ce que la couleur annonce, il ne
 * doit pas falloir le deviner en lisant « À faire » sur fond tomate. */
function DayTip({
  iso,
  list,
  today,
  typeById,
}: {
  iso: string;
  list: ContentPostRow[];
  today: string;
  typeById: Map<string, ContentPostTypeRow>;
}) {
  const late = dayCellState(list.map((p) => p.status), iso, today) === "retard";
  return (
    <>
      <div style={{ fontWeight: 700 }}>{dayHeading(iso)}</div>
      {!list.length && (
        <div style={{ color: "var(--stone-300)", marginTop: 2 }}>Aucun post — cliquer pour en caler un.</div>
      )}
      {list.map((p, i) => (
        <div key={p.id} style={{ marginTop: i === 0 ? 4 : 8 }}>
          <div style={{ color: "var(--stone-300)" }}>
            {statusLabel(p.status)}
            {late && p.status === "a_faire" && " · en retard"}
            {typeById.get(p.typeId) && ` · ${typeById.get(p.typeId)!.label}`}
            {(p.publishState === "queued" || p.publishState === "sending") && " · envoi programmé"}
            {p.publishState === "failed" && " · envoi en échec"}
          </div>
          <div>{p.headline || "Phrase à écrire"}</div>
        </div>
      ))}
    </>
  );
}

/** Le panneau d'un jour libre. Le type est demandé plutôt que deviné : c'est
 * lui qui porte la structure, les règles et la planche du post. */
function CreateDay({
  iso,
  types,
  onCreate,
  onDone,
}: {
  iso: string;
  types: ContentPostTypeRow[];
  onCreate: (iso: string, typeId: string) => Promise<{ ok: boolean; error?: string }>;
  onDone: () => void;
}) {
  const [typeId, setTypeId] = React.useState(types[0]?.id ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const res = await onCreate(iso, typeId);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "La création a échoué.");
      return;
    }
    onDone();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9, minWidth: 210 }}>
      <div>
        <div style={{ fontWeight: 700, color: "var(--ink-900)" }}>{dayHeading(iso)}</div>
        <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Aucun post ce jour-là.</div>
      </div>
      <Select
        aria-label="Type du post à créer"
        value={typeId}
        disabled={busy || !types.length}
        onChange={(e) => setTypeId(e.target.value)}
        // Le Select du dashboard est taillé pour un formulaire pleine page :
        // dans une bulle de 210 px, il écraserait le bouton.
        style={{ padding: "8px 34px 8px 11px", fontSize: 13.5 }}
      >
        {types.map((t) => (
          <option key={t.id} value={t.id}>{t.label}</option>
        ))}
      </Select>
      <Button
        size="sm"
        iconLeft={<CalendarPlus size={15} />}
        loading={busy}
        disabled={!typeId}
        onClick={() => void submit()}
      >
        Créer le post
      </Button>
      {error && <span style={{ color: "var(--tomato-600)", fontSize: 12 }}>{error}</span>}
    </div>
  );
}

/* ------------------------------------------------------------- La frise */

function MonthRow({
  year,
  month,
  withYear,
  byDay,
  today,
  onPick,
  onCreate,
  onHover,
}: {
  year: number;
  month: number;
  withYear: boolean;
  byDay: Map<string, ContentPostRow[]>;
  today: string;
  onPick: (post: ContentPostRow) => void;
  onCreate: (spot: Spot) => void;
  onHover: (spot: Spot | null) => void;
}) {
  const days = React.useMemo(() => monthRowDays(year, month), [year, month]);
  const isCurrent = today.startsWith(`${year}-${String(month).padStart(2, "0")}`);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        // Le mois en cours est posé sur une bande, pas repeint : les couleurs
        // de statut restent les seules à porter de l'information.
        background: isCurrent ? "var(--cream-100)" : undefined,
        borderRadius: "var(--radius-sm)",
        margin: isCurrent ? "1px -6px" : undefined,
        padding: isCurrent ? "3px 6px" : undefined,
      }}
    >
      <span
        style={{
          width: GUTTER,
          flex: "none",
          textAlign: "right",
          fontFamily: "var(--font-text)",
          fontSize: 11,
          fontWeight: isCurrent ? 700 : 500,
          color: isCurrent ? "var(--tomato-600)" : "var(--text-muted)",
          whiteSpace: "nowrap",
        }}
      >
        {cap(monthFmt.format(new Date(Date.UTC(year, month - 1, 1))))}
        {withYear && <span style={{ marginLeft: 3, color: "var(--text-subtle)" }}>{String(year).slice(2)}</span>}
      </span>
      <div style={gridStyle}>
        {days.map((iso, i) =>
          iso ? (
            <DayCell
              key={iso}
              iso={iso}
              list={byDay.get(iso) ?? []}
              today={today}
              onPick={onPick}
              onCreate={onCreate}
              onHover={onHover}
            />
          ) : (
            <span key={`x${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

function DayCell({
  iso,
  list,
  today,
  onPick,
  onCreate,
  onHover,
}: {
  iso: string;
  list: ContentPostRow[];
  today: string;
  onPick: (post: ContentPostRow) => void;
  onCreate: (spot: Spot) => void;
  onHover: (spot: Spot | null) => void;
}) {
  const state = dayCellState(list.map((p) => p.status), iso, today);
  const skin = state === "vide" ? null : CELL[state];
  // Un envoi Instagram armé sur ce jour. Marqué par un coin peint plutôt que
  // par une pastille : une case de 12 px ne porte pas d'élément en plus.
  const armed = list.some((p) => p.publishState === "queued" || p.publishState === "sending");

  const label = list.length
    ? `${dayHeading(iso)} — ${list.map((p) => `${statusLabel(p.status)} · ${p.headline || "phrase à écrire"}`).join(" / ")}${armed ? " — publication programmée" : ""}`
    : `${dayHeading(iso)} — aucun post, en caler un`;

  const show = (e: React.SyntheticEvent<HTMLElement>) => onHover({ iso, anchor: anchorOf(e.currentTarget) });

  return (
    <button
      type="button"
      className="forn-cal-day"
      aria-label={label}
      onPointerEnter={show}
      onFocus={show}
      onPointerLeave={() => onHover(null)}
      onBlur={() => onHover(null)}
      onClick={(e) => (list.length ? onPick(list[0]) : onCreate({ iso, anchor: anchorOf(e.currentTarget) }))}
      style={{
        aspectRatio: "1",
        width: "100%",
        padding: 0,
        borderRadius: 3,
        boxSizing: "border-box",
        cursor: "pointer",
        display: "block",
        // Un jour sans post n'est pas vide : c'est le fond de la frise. Le
        // week-end y est plus clair — la trame des semaines se dessine seule.
        background: skin ? skin.bg : isWeekendIso(iso) ? "var(--cream-100)" : "var(--cream-200)",
        backgroundImage: armed ? "linear-gradient(135deg, transparent 60%, var(--ink-900) 60%)" : undefined,
        border: skin ? `1px solid ${skin.border}` : "1px solid transparent",
        // Le jour même est cerclé plutôt que recoloré : son statut reste lisible.
        outline: iso === today ? "1.5px solid var(--ink-900)" : undefined,
        outlineOffset: 1,
      }}
    />
  );
}
