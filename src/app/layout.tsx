import type { Metadata, Viewport } from "next";
import { Oswald, Hanken_Grotesk, Playfair_Display, Lora, Poppins, Inter, Bebas_Neue, Work_Sans, Cormorant_Garamond, Karla, Barlow_Condensed, Barlow, Rye, Fraunces, Yellowtail } from "next/font/google";
import { Toaster } from "react-hot-toast";
import "./globals.css";
import { PHProvider } from "./posthog-provider";

// Typographie par défaut (preset « Trattoria ») — préchargée.
const oswald = Oswald({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-oswald",
  display: "swap",
});

const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-hanken",
  display: "swap",
});

// Polices des presets de typographie additionnels — non préchargées
// (chargées uniquement quand une pizzeria les sélectionne).
const playfair = Playfair_Display({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-playfair", display: "swap", preload: false });
const lora = Lora({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-lora", display: "swap", preload: false });
const poppins = Poppins({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-poppins", display: "swap", preload: false });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-inter", display: "swap", preload: false });
const bebas = Bebas_Neue({ subsets: ["latin"], weight: ["400"], variable: "--font-bebas", display: "swap", preload: false });
const workSans = Work_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-work", display: "swap", preload: false });

// Polices réservées aux vitrines sur-mesure (site_theme.font) — jamais
// proposées dans « Mes pages », donc jamais préchargées non plus.
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cormorant", display: "swap", preload: false });
const karla = Karla({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-karla", display: "swap", preload: false });
const barlowCond = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-barlow-cond", display: "swap", preload: false });
const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-barlow", display: "swap", preload: false });
// Bois de western : jamais un preset de typographie (illisible en courant), mais
// une variable qu'un site_theme pose sur le titre d'une vitrine sur-mesure.
const rye = Rye({ subsets: ["latin"], weight: ["400"], variable: "--font-rye", display: "swap", preload: false });
// Serif douce à axe optique (preset sur-mesure « bistrot ») : fichier variable,
// tous les poids de 100 à 900 — les titres pleine page montent jusqu'au 900.
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap", preload: false, axes: ["opsz"] });
// Écriture de réclame : même statut que Rye, une variable pour un nom ou une signature.
const yellowtail = Yellowtail({ subsets: ["latin"], weight: ["400"], variable: "--font-yellowtail", display: "swap", preload: false });

const fontVars = [oswald, hanken, playfair, lora, poppins, inter, bebas, workSans, cormorant, karla, barlowCond, barlow, rye, fraunces, yellowtail]
  .map((f) => f.variable)
  .join(" ");

// viewportFit cover : active env(safe-area-inset-*) sur iOS (encoche / barre home)
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// metadataBase résout en absolu les URLs relatives des metadata (canonical,
// og:image…) — NEXT_PUBLIC_SITE_URL doit valoir https://forneria.fr en prod.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100"),
  title: {
    default: "Forneria — Commande en ligne et site pour pizzeria",
    template: "%s · Forneria",
  },
  description:
    "Forneria permet à chaque pizzeria de créer son site : sa carte, la commande et le paiement en ligne, la réservation de table et des pages sur-mesure.",
  openGraph: {
    siteName: "Forneria",
    locale: "fr_FR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={fontVars}>
      <body className="min-h-screen antialiased">
        <PHProvider>
          {children}
          <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: { background: "var(--ink-900)", color: "var(--cream-50)" },
            success: { style: { background: "var(--basil-500)" } },
            error: { style: { background: "var(--tomato-500)" } },
          }}
        />
        </PHProvider>
      </body>
    </html>
  );
}
