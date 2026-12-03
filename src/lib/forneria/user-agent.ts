/**
 * Parseur user-agent minimal pour l'onglet "Appareils" : on ne cherche pas
 * l'exhaustivité, juste un libellé lisible ("Chrome · macOS") et une icône.
 */
export type ParsedUa = {
  device: "mobile" | "tablet" | "desktop";
  browser: string | null;
  os: string | null;
};

export function parseUserAgent(ua: string | null): ParsedUa {
  if (!ua) return { device: "desktop", browser: null, os: null };

  const device: ParsedUa["device"] = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua)
    ? "tablet"
    : /Mobile|iPhone|Android/i.test(ua)
      ? "mobile"
      : "desktop";

  // L'ordre compte : Edge/Opera embarquent "Chrome/", Chrome embarque "Safari/".
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("OPR/") || ua.includes("Opera")
      ? "Opera"
      : ua.includes("SamsungBrowser/")
        ? "Samsung Internet"
        : ua.includes("Firefox/")
          ? "Firefox"
          : ua.includes("CriOS/") || ua.includes("Chrome/")
            ? "Chrome"
            : ua.includes("Safari/")
              ? "Safari"
              : null;

  const os = /Windows NT/.test(ua)
    ? "Windows"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Android/.test(ua)
          ? "Android"
          : /CrOS/.test(ua)
            ? "ChromeOS"
            : /Linux/.test(ua)
              ? "Linux"
              : null;

  return { device, browser, os };
}

/** "Chrome · macOS", "Safari · iOS"… ou null si rien d'identifiable. */
export function deviceLabel(ua: string | null): string | null {
  const p = parseUserAgent(ua);
  const parts = [p.browser, p.os].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
