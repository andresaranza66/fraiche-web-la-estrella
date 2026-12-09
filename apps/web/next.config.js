import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Headers that are safe to enforce right away: they cannot break how the site works.
const enforcedHeaders = [
  // Browsers must trust the declared file type (stops "this .png is really a script" tricks).
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Nobody else can put our site inside an <iframe> (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  // Don't send our full page URLs to other sites when someone clicks an outside link.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // We never need these browser features, so switch them off.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

// Content-Security-Policy says exactly which domains the page may load things from.
// It is strict, so it ships in REPORT-ONLY mode: the browser only logs "I would have
// blocked X" in the console and blocks NOTHING. Once the console stays clean while
// you use the whole site (login, admin, chat, catalog), rename the header key below
// to "Content-Security-Policy" to start enforcing it.
const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js needs inline scripts; Clerk loads its login scripts; Cloudflare = bot check.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.accounts.dev https://*.clerk.accounts.dev https://clerk.laestrellafraiche.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  // Perfume photos come from Cloudflare Images; Clerk serves profile pictures.
  "img-src 'self' data: blob: https://imagedelivery.net https://img.clerk.com https://*.convex.cloud",
  "font-src 'self' data:",
  // Convex = our database (https + live websocket); Clerk = login.
  "connect-src 'self' https://*.convex.cloud wss://*.convex.cloud https://*.accounts.dev https://*.clerk.accounts.dev https://clerk.laestrellafraiche.com https://*.clerk.com",
  "frame-src https://challenges.cloudflare.com https://*.accounts.dev",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        // Every page, but not Next's own /_next/ files: in dev, Next serves a script
        // there labelled as JSON, and "nosniff" makes the browser refuse to run it.
        source: "/((?!_next/).*)",
        headers: [
          ...enforcedHeaders,
          { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
        ],
      },
    ];
  },
  turbopack: {
    root: path.resolve(__dirname, "../.."),
  },
  experimental: {
    turbopackFileSystemCacheForDev: false,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "dutiful-ostrich-936.convex.cloud",
        port: "",
        pathname: "/api/storage/**",
        search: "",
      },
      {
        protocol: "https",
        hostname: "imagedelivery.net",
        port: "",
        pathname: "/tNAvkb0cyel-ge71kl1Pog/*/public",
        search: "",
      },
    ],
  },
};

export default nextConfig;