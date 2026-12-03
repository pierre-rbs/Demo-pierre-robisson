import type { NextConfig } from "next";

/** Le port du Supabase local, lu dans l'URL (54321 par défaut, 54331 ici). */
const LOCAL_SUPABASE_PORT = (() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const m = /^http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/.exec(url);
  return m ? m[1] : '54321';
})();

const nextConfig: NextConfig = {
  /* config options here */
  // Binaires pilotés hors bundler (export-pdf) : webpack casserait Chromium.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://eu-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/array/:path*",
        destination: "https://eu-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://eu.i.posthog.com/:path*",
      },
    ];
  },
  skipTrailingSlashRedirect: true,
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb', // Augmenter la limite pour l'upload de CV
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'tailwindcss.com',
        port: '',
        pathname: '/**',
      },
      // Le Supabase local : le port est choisi par supabase/config.toml et
      // n'est pas toujours 54321 — on le lit dans l'URL plutôt que de le
      // figer, sinon next/image refuse les couvertures en développement.
      {
        protocol: 'http',
        hostname: 'localhost',
        port: LOCAL_SUPABASE_PORT,
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'http',
        hostname: '127.0.0.1',
        port: LOCAL_SUPABASE_PORT,
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: process.env.NEXT_PUBLIC_SUPABASE_URL ? process.env.NEXT_PUBLIC_SUPABASE_URL.replace('https://', '') : '',
        port: '',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: 'bjfettmkwxjjsqjowjnp.supabase.co',
        port: '',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: 'media.licdn.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;