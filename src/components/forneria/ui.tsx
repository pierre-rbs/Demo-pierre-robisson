"use client";
/**
 * Forneria — bibliothèque de composants (port TSX du design system).
 * Source : _ds_bundle.js (projet design « Site de pizzeria »).
 * Styles inline + variables CSS définies dans globals.css.
 */
import * as React from "react";

type CSS = React.CSSProperties;

/* ----------------------------------------------------------------- Card */
export function Card({
  children,
  padding = "md",
  hover = false,
  as: Tag = "div",
  style = {},
  ...rest
}: {
  children?: React.ReactNode;
  padding?: "none" | "sm" | "md" | "lg";
  hover?: boolean;
  as?: React.ElementType;
  style?: CSS;
} & React.HTMLAttributes<HTMLElement>) {
  const pad = { none: 0, sm: 16, md: 24, lg: 32 }[padding] ?? 24;
  return (
    <Tag
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-hair)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-sm)",
        padding: pad,
        transition:
          "transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
        ...style,
      }}
      onMouseEnter={
        hover
          ? (e: React.MouseEvent<HTMLElement>) => {
              e.currentTarget.style.transform = "translateY(-3px)";
              e.currentTarget.style.boxShadow = "var(--shadow-lg)";
            }
          : undefined
      }
      onMouseLeave={
        hover
          ? (e: React.MouseEvent<HTMLElement>) => {
              e.currentTarget.style.transform = "none";
              e.currentTarget.style.boxShadow = "var(--shadow-sm)";
            }
          : undefined
      }
      {...rest}
    >
      {children}
    </Tag>
  );
}

/* ----------------------------------------------------------------- Button */
type ButtonVariant = "primary" | "secondary" | "olive" | "outline" | "ghost";
export function Button({
  children,
  variant = "primary",
  size = "md",
  iconLeft = null,
  iconRight = null,
  fullWidth = false,
  disabled = false,
  loading = false,
  type = "button",
  onClick,
  style = {},
  ...rest
}: {
  children?: React.ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  fullWidth?: boolean;
  /** Action en cours : clics bloqués + balayage lumineux gauche → droite. */
  loading?: boolean;
  style?: CSS;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const sizes = {
    sm: { padding: "8px 16px", fontSize: 13, gap: 7 },
    md: { padding: "12px 22px", fontSize: 15, gap: 9 },
    lg: { padding: "16px 30px", fontSize: 17, gap: 10 },
  };
  const variants: Record<ButtonVariant, CSS> = {
    primary: { background: "var(--tomato-500)", color: "var(--cream-50)", border: "1px solid var(--tomato-500)" },
    secondary: { background: "var(--ink-900)", color: "var(--cream-100)", border: "1px solid var(--ink-900)" },
    olive: { background: "var(--basil-500)", color: "var(--cream-50)", border: "1px solid var(--basil-500)" },
    outline: { background: "transparent", color: "var(--ink-900)", border: "1.5px solid var(--ink-900)" },
    ghost: { background: "transparent", color: "var(--tomato-600)", border: "1px solid transparent" },
  };
  const s = sizes[size] || sizes.md;
  const v = variants[variant] || variants.primary;
  const hoverMap: Partial<Record<ButtonVariant, string>> = {
    primary: "var(--tomato-600)",
    secondary: "var(--ink-800)",
    olive: "var(--basil-600)",
  };
  const baseMap: Partial<Record<ButtonVariant, string>> = {
    primary: "var(--tomato-500)",
    secondary: "var(--ink-900)",
    olive: "var(--basil-500)",
  };
  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      style={{
        position: "relative",
        overflow: "hidden",
        display: fullWidth ? "flex" : "inline-flex",
        width: fullWidth ? "100%" : "auto",
        alignItems: "center",
        justifyContent: "center",
        gap: s.gap,
        fontFamily: "var(--font-display)",
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        fontSize: s.fontSize,
        lineHeight: 1,
        padding: s.padding,
        borderRadius: "var(--radius-sm)",
        cursor: loading ? "wait" : disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.45 : 1,
        transition:
          "transform var(--dur-fast) var(--ease-out), background var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
        boxShadow: baseMap[variant] ? "var(--shadow-sm)" : "none",
        ...v,
        ...style,
      }}
      onMouseDown={(e) => {
        if (!disabled && !loading) e.currentTarget.style.transform = "translateY(1px) scale(0.99)";
      }}
      onMouseUp={(e) => {
        e.currentTarget.style.transform = "none";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "none";
        if (baseMap[variant]) e.currentTarget.style.background = baseMap[variant] as string;
      }}
      onMouseEnter={(e) => {
        if (disabled || loading) return;
        if (hoverMap[variant]) e.currentTarget.style.background = hoverMap[variant] as string;
      }}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden
          className="forn-btn-sweep"
          style={{ background: `linear-gradient(90deg, transparent, ${baseMap[variant] ? "rgba(255,255,255,0.4)" : "rgba(20,18,16,0.1)"}, transparent)` }}
        />
      )}
      {iconLeft}
      {children}
      {iconRight}
    </button>
  );
}

/* ----------------------------------------------------------------- IconButton */
type IconButtonVariant = "soft" | "solid" | "tomato" | "outline" | "ghost";
export function IconButton({
  children,
  variant = "soft",
  size = "md",
  shape = "round",
  label,
  disabled = false,
  onClick,
  style = {},
  ...rest
}: {
  children?: React.ReactNode;
  variant?: IconButtonVariant;
  size?: "sm" | "md" | "lg";
  shape?: "round" | "square";
  label?: string;
  style?: CSS;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const dim = { sm: 32, md: 40, lg: 48 }[size] || 40;
  const variants: Record<IconButtonVariant, CSS> = {
    soft: { background: "var(--cream-200)", color: "var(--ink-800)", border: "1px solid transparent" },
    solid: { background: "var(--ink-900)", color: "var(--cream-100)", border: "1px solid var(--ink-900)" },
    tomato: { background: "var(--tomato-500)", color: "var(--cream-50)", border: "1px solid var(--tomato-500)" },
    outline: { background: "var(--surface-card)", color: "var(--ink-800)", border: "1px solid var(--border-strong)" },
    ghost: { background: "transparent", color: "var(--ink-700)", border: "1px solid transparent" },
  };
  const v = variants[variant] || variants.soft;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: dim,
        height: dim,
        borderRadius: shape === "round" ? "var(--radius-pill)" : "var(--radius-sm)",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.45 : 1,
        transition: "transform var(--dur-fast) var(--ease-out), background var(--dur-base) var(--ease-out)",
        ...v,
        ...style,
      }}
      onMouseDown={(e) => {
        if (!disabled) e.currentTarget.style.transform = "scale(0.92)";
      }}
      onMouseUp={(e) => {
        e.currentTarget.style.transform = "none";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "none";
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ----------------------------------------------------------------- Badge */
type Tone = "neutral" | "tomato" | "basil" | "amber";
export function Badge({
  children,
  tone = "neutral",
  solid = false,
  dot = false,
  style = {},
  ...rest
}: {
  children?: React.ReactNode;
  tone?: Tone;
  solid?: boolean;
  dot?: boolean;
  style?: CSS;
} & React.HTMLAttributes<HTMLSpanElement>) {
  const tones: Record<Tone, { bg: string; fg: string; solidBg: string; solidFg: string }> = {
    neutral: { bg: "var(--cream-200)", fg: "var(--ink-700)", solidBg: "var(--ink-900)", solidFg: "var(--cream-100)" },
    tomato: { bg: "var(--tomato-50)", fg: "var(--tomato-700)", solidBg: "var(--tomato-500)", solidFg: "var(--cream-50)" },
    basil: { bg: "var(--basil-50)", fg: "var(--basil-700)", solidBg: "var(--basil-500)", solidFg: "var(--cream-50)" },
    amber: { bg: "var(--amber-100)", fg: "var(--amber-500)", solidBg: "var(--amber-400)", solidFg: "var(--ink-900)" },
  };
  const t = tones[tone] || tones.neutral;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontFamily: "var(--font-display)",
        fontWeight: 600,
        fontSize: 11.5,
        textTransform: "uppercase",
        letterSpacing: "0.07em",
        padding: "4px 9px",
        borderRadius: "var(--radius-xs)",
        background: solid ? t.solidBg : t.bg,
        color: solid ? t.solidFg : t.fg,
        ...style,
      }}
      {...rest}
    >
      {dot && (
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor", display: "inline-block" }} />
      )}
      {children}
    </span>
  );
}

/* ----------------------------------------------------------------- Tag */
export function Tag({
  children,
  selected = false,
  icon = null,
  onClick,
  style = {},
  ...rest
}: {
  children?: React.ReactNode;
  selected?: boolean;
  icon?: React.ReactNode;
  style?: CSS;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const clickable = typeof onClick === "function";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={clickable ? selected : undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        fontFamily: "var(--font-text)",
        fontWeight: 600,
        fontSize: 14,
        lineHeight: 1,
        padding: "9px 15px",
        borderRadius: "var(--radius-pill)",
        cursor: clickable ? "pointer" : "default",
        background: selected ? "var(--ink-900)" : "var(--surface-card)",
        color: selected ? "var(--cream-100)" : "var(--ink-700)",
        border: selected ? "1px solid var(--ink-900)" : "1px solid var(--border-strong)",
        transition: "background var(--dur-base) var(--ease-out), color var(--dur-base) var(--ease-out)",
        ...style,
      }}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

/* ----------------------------------------------------------------- Avatar */
export function Avatar({
  src,
  name = "",
  size = "md",
  ring = false,
  style = {},
  ...rest
}: {
  src?: string | null;
  name?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  ring?: boolean;
  style?: CSS;
} & React.HTMLAttributes<HTMLSpanElement>) {
  const dim = { xs: 24, sm: 32, md: 44, lg: 60, xl: 88 }[size] || 44;
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: dim,
        height: dim,
        borderRadius: "50%",
        overflow: "hidden",
        background: "var(--basil-500)",
        color: "var(--cream-50)",
        fontFamily: "var(--font-display)",
        fontWeight: 600,
        fontSize: dim * 0.4,
        letterSpacing: "0.02em",
        flex: "none",
        boxShadow: ring ? "0 0 0 2px var(--surface-card), 0 0 0 4px var(--tomato-500)" : "none",
        ...style,
      }}
      {...rest}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        initials || "·"
      )}
    </span>
  );
}

/* ----------------------------------------------------------------- Rating */
export function Rating({
  value = 0,
  count = null,
  size = 16,
  showValue = false,
  style = {},
  ...rest
}: {
  value?: number;
  count?: number | null;
  size?: number;
  showValue?: boolean;
  style?: CSS;
} & React.HTMLAttributes<HTMLSpanElement>) {
  const full = Math.round(value * 2) / 2;
  const stars = [1, 2, 3, 4, 5].map((i) => {
    const fill = full >= i ? 1 : full >= i - 0.5 ? 0.5 : 0;
    return (
      <span key={i} style={{ position: "relative", width: size, height: size, display: "inline-block", lineHeight: 0 }}>
        <span style={{ position: "absolute", inset: 0, color: "var(--stone-300)", fontSize: size, lineHeight: 1 }}>★</span>
        <span
          style={{
            position: "absolute",
            inset: 0,
            overflow: "hidden",
            width: `${fill * 100}%`,
            color: "var(--tomato-500)",
            fontSize: size,
            lineHeight: 1,
          }}
        >
          ★
        </span>
      </span>
    );
  });
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, ...style }} {...rest}>
      <span style={{ display: "inline-flex", gap: 2 }}>{stars}</span>
      {showValue && (
        <span style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: size * 0.85, color: "var(--ink-800)" }}>
          {value.toFixed(1)}
        </span>
      )}
      {count != null && (
        <span style={{ fontFamily: "var(--font-text)", fontSize: size * 0.82, color: "var(--text-muted)" }}>({count})</span>
      )}
    </span>
  );
}

/* ----------------------------------------------------------------- PriceTag */
const fmtNum = (n: number | string) =>
  typeof n === "number" ? n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n;
export function PriceTag({
  amount,
  was = null,
  currency = "€",
  size = "md",
  color = "var(--ink-900)",
  style = {},
  ...rest
}: {
  amount: number | string;
  was?: number | string | null;
  currency?: string;
  size?: "sm" | "md" | "lg" | "xl";
  /** Couleur du montant (crème sur fond encre, par exemple). */
  color?: string;
  style?: CSS;
} & React.HTMLAttributes<HTMLSpanElement>) {
  const fontSize = { sm: 16, md: 22, lg: 32, xl: 44 }[size] || 22;
  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", gap: 8, ...style }} {...rest}>
      {was != null && (
        <span
          style={{
            fontFamily: "var(--font-text)",
            fontSize: fontSize * 0.6,
            color: "var(--text-subtle)",
            textDecoration: "line-through",
            fontWeight: 500,
          }}
        >
          {fmtNum(was)}
          {currency}
        </span>
      )}
      <span
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          fontSize,
          lineHeight: 1,
          color,
          letterSpacing: "0.01em",
        }}
      >
        {fmtNum(amount)}
        <span style={{ fontSize: fontSize * 0.62, marginLeft: 2 }}>{currency}</span>
      </span>
    </span>
  );
}

/* ----------------------------------------------------------------- QuantityStepper */
export function QuantityStepper({
  value = 1,
  min = 1,
  max = 99,
  onChange,
  size = "md",
  style = {},
  ...rest
}: {
  value?: number;
  min?: number;
  max?: number;
  onChange?: (n: number) => void;
  size?: "sm" | "md";
  style?: CSS;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "onChange">) {
  const dim = { sm: 30, md: 38 }[size] || 38;
  const set = (n: number) => {
    const c = Math.max(min, Math.min(max, n));
    onChange?.(c);
  };
  const btn = (content: string, onClick: () => void, disabled: boolean) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        width: dim,
        height: dim,
        border: "none",
        background: "transparent",
        color: disabled ? "var(--text-subtle)" : "var(--ink-800)",
        fontFamily: "var(--font-display)",
        fontSize: dim * 0.5,
        lineHeight: 1,
        cursor: disabled ? "not-allowed" : "pointer",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {content}
    </button>
  );
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        border: "1.5px solid var(--border-strong)",
        borderRadius: "var(--radius-pill)",
        background: "var(--surface-card)",
        overflow: "hidden",
        ...style,
      }}
      {...rest}
    >
      {btn("–", () => set(value - 1), value <= min)}
      <span
        style={{
          minWidth: dim * 0.7,
          textAlign: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          fontSize: dim * 0.42,
          color: "var(--ink-900)",
        }}
      >
        {value}
      </span>
      {btn("+", () => set(value + 1), value >= max)}
    </div>
  );
}

/* ----------------------------------------------------------------- SectionHeader */
export function SectionHeader({
  eyebrow,
  title,
  intro,
  action,
  align = "left",
  style = {},
  ...rest
}: {
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  intro?: React.ReactNode;
  action?: React.ReactNode;
  align?: "left" | "center";
  style?: CSS;
} & React.HTMLAttributes<HTMLDivElement>) {
  const centered = align === "center";
  return (
    <div
      style={{
        display: "flex",
        flexDirection: centered ? "column" : "row",
        alignItems: centered ? "center" : "flex-end",
        justifyContent: "space-between",
        textAlign: centered ? "center" : "left",
        gap: 16,
        ...style,
      }}
      {...rest}
    >
      <div style={{ maxWidth: centered ? 640 : 720 }}>
        {eyebrow && (
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 500,
              textTransform: "uppercase",
              letterSpacing: "0.18em",
              fontSize: 13,
              color: "var(--tomato-500)",
              marginBottom: 10,
            }}
          >
            {eyebrow}
          </div>
        )}
        {title && (
          <h2
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "-0.01em",
              lineHeight: 1.04,
              fontSize: "clamp(30px, 3.4vw, 46px)",
              color: "var(--ink-900)",
            }}
          >
            {title}
          </h2>
        )}
        {intro && (
          <p
            style={{
              margin: "14px 0 0",
              fontFamily: "var(--font-text)",
              fontSize: 17,
              lineHeight: 1.6,
              color: "var(--text-body)",
            }}
          >
            {intro}
          </p>
        )}
      </div>
      {action && <div style={{ flex: "none" }}>{action}</div>}
    </div>
  );
}

/* ----------------------------------------------------------------- Tabs */
export function Tabs({
  items = [],
  value,
  onChange,
  style = {},
  className,
  ...rest
}: {
  items?: { value: string; label: React.ReactNode }[];
  value?: string;
  onChange?: (v: string) => void;
  style?: CSS;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "onChange">) {
  return (
    <div
      role="tablist"
      className={className ? `forn-scroll-x ${className}` : "forn-scroll-x"}
      style={{
        display: "inline-flex",
        maxWidth: "100%",
        gap: 4,
        background: "var(--cream-200)",
        padding: 4,
        borderRadius: "var(--radius-pill)",
        ...style,
      }}
      {...rest}
    >
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(it.value)}
            style={{
              border: "none",
              cursor: "pointer",
              flex: "none",
              whiteSpace: "nowrap",
              fontFamily: "var(--font-display)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              fontSize: 13.5,
              padding: "9px 18px",
              borderRadius: "var(--radius-pill)",
              background: active ? "var(--surface-card)" : "transparent",
              color: active ? "var(--ink-900)" : "var(--text-muted)",
              boxShadow: active ? "var(--shadow-sm)" : "none",
              transition: "background var(--dur-base) var(--ease-out), color var(--dur-base) var(--ease-out)",
            }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- Input */
export function Input({
  label,
  hint,
  error,
  iconLeft = null,
  iconRight = null,
  id,
  style = {},
  containerStyle = {},
  ...rest
}: {
  label?: string;
  hint?: string;
  error?: string;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  style?: CSS;
  containerStyle?: CSS;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const inputId = id || (label ? `fr-${label.replace(/\s+/g, "-").toLowerCase()}` : undefined);
  // Le message sous le champ est lu avec lui par les lecteurs d'écran.
  const messageId = inputId && (hint || error) ? `${inputId}-message` : undefined;
  const borderColor = error ? "var(--tomato-500)" : "var(--border-strong)";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, ...containerStyle }}>
      {label && (
        <label htmlFor={inputId} style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
          {label}
          {rest.required && (
            <span aria-hidden style={{ color: "var(--tomato-600)" }}>
              {" "}*
            </span>
          )}
        </label>
      )}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 9,
          background: "var(--surface-card)",
          border: `1.5px solid ${borderColor}`,
          borderRadius: "var(--radius-sm)",
          padding: "0 14px",
          transition: "border-color var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
        }}
        onFocusCapture={(e) => {
          e.currentTarget.style.borderColor = "var(--tomato-500)";
          e.currentTarget.style.boxShadow = "var(--shadow-ring)";
        }}
        onBlurCapture={(e) => {
          e.currentTarget.style.borderColor = borderColor;
          e.currentTarget.style.boxShadow = "none";
        }}
      >
        {iconLeft && <span style={{ color: "var(--text-muted)", display: "inline-flex" }}>{iconLeft}</span>}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={messageId}
          style={{
            flex: 1,
            border: "none",
            outline: "none",
            background: "transparent",
            fontFamily: "var(--font-text)",
            fontSize: 15,
            color: "var(--ink-900)",
            padding: "12px 0",
            minWidth: 0,
            ...style,
          }}
          {...rest}
        />
        {iconRight && <span style={{ color: "var(--text-muted)", display: "inline-flex" }}>{iconRight}</span>}
      </div>
      {(hint || error) && (
        <span id={messageId} style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: error ? "var(--tomato-600)" : "var(--text-muted)" }}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- Textarea */
export function Textarea({
  label,
  hint,
  error,
  id,
  style = {},
  containerStyle = {},
  rows = 3,
  onFocus,
  onBlur,
  ...rest
}: {
  label?: string;
  hint?: string;
  error?: string;
  style?: CSS;
  containerStyle?: CSS;
} & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const inputId = id || (label ? `fr-${label.replace(/\s+/g, "-").toLowerCase()}` : undefined);
  const borderColor = error ? "var(--tomato-500)" : "var(--border-strong)";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, ...containerStyle }}>
      {label && (
        <label htmlFor={inputId} style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        rows={rows}
        {...rest}
        onFocus={(e) => {
          e.currentTarget.style.borderColor = "var(--tomato-500)";
          e.currentTarget.style.boxShadow = "var(--shadow-ring)";
          onFocus?.(e);
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = borderColor;
          e.currentTarget.style.boxShadow = "none";
          onBlur?.(e);
        }}
        style={{
          border: `1.5px solid ${borderColor}`,
          borderRadius: "var(--radius-sm)",
          background: "var(--surface-card)",
          fontFamily: "var(--font-text)",
          fontSize: 15,
          color: "var(--ink-900)",
          padding: "12px 14px",
          resize: "vertical",
          outline: "none",
          minWidth: 0,
          transition: "border-color var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out)",
          ...style,
        }}
      />
      {(hint || error) && (
        <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: error ? "var(--tomato-600)" : "var(--text-muted)" }}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- Select */
export function Select({
  label,
  hint,
  error,
  children,
  id,
  style = {},
  containerStyle = {},
  ...rest
}: {
  label?: string;
  hint?: string;
  error?: string;
  children?: React.ReactNode;
  style?: CSS;
  containerStyle?: CSS;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const selId = id || (label ? `fr-sel-${label.replace(/\s+/g, "-").toLowerCase()}` : undefined);
  const borderColor = error ? "var(--tomato-500)" : "var(--border-strong)";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, ...containerStyle }}>
      {label && (
        <label htmlFor={selId} style={{ fontFamily: "var(--font-text)", fontWeight: 600, fontSize: 13.5, color: "var(--ink-800)" }}>
          {label}
        </label>
      )}
      <div style={{ position: "relative" }}>
        <select
          id={selId}
          style={{
            appearance: "none",
            WebkitAppearance: "none",
            width: "100%",
            border: `1.5px solid ${borderColor}`,
            borderRadius: "var(--radius-sm)",
            background: "var(--surface-card)",
            fontFamily: "var(--font-text)",
            fontSize: 15,
            color: "var(--ink-900)",
            padding: "13px 40px 13px 14px",
            cursor: "pointer",
            outline: "none",
            ...style,
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = "var(--tomato-500)";
            e.currentTarget.style.boxShadow = "var(--shadow-ring)";
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = borderColor;
            e.currentTarget.style.boxShadow = "none";
          }}
          {...rest}
        >
          {children}
        </select>
        <span
          style={{
            position: "absolute",
            right: 14,
            top: "50%",
            transform: "translateY(-50%)",
            pointerEvents: "none",
            color: "var(--text-muted)",
            fontSize: 12,
          }}
        >
          ▼
        </span>
      </div>
      {(hint || error) && (
        <span style={{ fontFamily: "var(--font-text)", fontSize: 12.5, color: error ? "var(--tomato-600)" : "var(--text-muted)" }}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- Checkbox */
export function Checkbox({
  label,
  checked = false,
  onChange,
  disabled = false,
  style = {},
  ...rest
}: {
  label?: React.ReactNode;
  style?: CSS;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 11,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        fontFamily: "var(--font-text)",
        fontSize: 15,
        color: "var(--ink-800)",
        ...style,
      }}
    >
      <span
        style={{
          width: 22,
          height: 22,
          borderRadius: "var(--radius-xs)",
          border: checked ? "1.5px solid var(--tomato-500)" : "1.5px solid var(--border-strong)",
          background: checked ? "var(--tomato-500)" : "var(--surface-card)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          transition: "background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out)",
        }}
      >
        {checked && (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--cream-50)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        )}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        style={{ position: "absolute", opacity: 0, width: 0, height: 0 }}
        {...rest}
      />
      {label}
    </label>
  );
}

/* ----------------------------------------------------------------- Radio */
export function Radio({
  label,
  checked = false,
  onChange,
  name,
  value,
  disabled = false,
  style = {},
  ...rest
}: {
  label?: React.ReactNode;
  style?: CSS;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 11,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        fontFamily: "var(--font-text)",
        fontSize: 15,
        color: "var(--ink-800)",
        ...style,
      }}
    >
      <span
        style={{
          width: 22,
          height: 22,
          borderRadius: "50%",
          border: checked ? "1.5px solid var(--tomato-500)" : "1.5px solid var(--border-strong)",
          background: "var(--surface-card)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          transition: "border-color var(--dur-fast) var(--ease-out)",
        }}
      >
        {checked && <span style={{ width: 11, height: 11, borderRadius: "50%", background: "var(--tomato-500)" }} />}
      </span>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        style={{ position: "absolute", opacity: 0, width: 0, height: 0 }}
        {...rest}
      />
      {label}
    </label>
  );
}

/* ----------------------------------------------------------------- Switch */
export function Switch({
  checked = false,
  onChange,
  label,
  disabled = false,
  style = {},
}: {
  checked?: boolean;
  onChange?: (v: boolean) => void;
  label?: React.ReactNode;
  disabled?: boolean;
  style?: CSS;
}) {
  const toggle = () => {
    if (!disabled) onChange?.(!checked);
  };
  return (
    <label
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        fontFamily: "var(--font-text)",
        fontSize: 14.5,
        color: "var(--ink-800)",
        ...style,
      }}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={toggle}
        disabled={disabled}
        style={{
          position: "relative",
          width: 44,
          height: 26,
          flex: "none",
          borderRadius: "var(--radius-pill)",
          border: "none",
          cursor: disabled ? "not-allowed" : "pointer",
          background: checked ? "var(--basil-500)" : "var(--stone-300)",
          transition: "background var(--dur-base) var(--ease-out)",
          padding: 0,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 3,
            left: checked ? 21 : 3,
            width: 20,
            height: 20,
            borderRadius: "50%",
            background: "var(--cream-50)",
            boxShadow: "var(--shadow-sm)",
            transition: "left var(--dur-base) var(--ease-out)",
          }}
        />
      </button>
      {label}
    </label>
  );
}
