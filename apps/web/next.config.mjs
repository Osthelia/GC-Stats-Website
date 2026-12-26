import { fileURLToPath } from "node:url";
import path from "node:path";
import createNextIntlPlugin from "next-intl/plugin";
import { withOsthelia } from "@osthelia/auth/next";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone server bundle for Docker: copies only the traced
  // node_modules subset into .next/standalone, no need to ship the whole
  // monorepo node_modules into the runtime image.
  output: "standalone",
  // Tag invalidations shared between the pods (REDIS_CACHE_URL), see cache-handler.js
  cacheHandler: path.join(__dirname, "cache-handler.js"),
  // Monorepo: trace file dependencies from the repo root (two levels up),
  // not just apps/web, so npm workspace hoisted deps resolve correctly.
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // @gc-stats/db and @gc-stats/storage ship raw .ts source (no build step) —
  // Next.js otherwise skips transpiling anything resolved from
  // node_modules/workspace symlinks.
  transpilePackages: ["@gc-stats/db", "@gc-stats/storage"],
  // sharp ships native (.node) bindings — must stay a real require() on the
  // server, not get pulled into a webpack/turbopack bundle.
  serverExternalPackages: ["sharp", "satori"],
  // The alert image renderer reads font files at runtime, which the tracer cannot see.
  // The package.json files are needed too, fonts.ts locates each package through them.
  outputFileTracingIncludes: {
    "/**": ["../../node_modules/@fontsource/*/package.json", "../../node_modules/@fontsource/*/files/*-latin-{400,700}-normal.woff"],
  },
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  // Build-time CDN host for /_next/static (a pull zone whose origin is the app). Unset = served by the app.
  assetPrefix: process.env.ASSET_PREFIX || undefined,
  async redirects() {
    return [{ source: "/.well-known/change-password", destination: "/settings/account", permanent: false }];
  },
  async headers() {
    return [
      // Fonts and chunks fetched cross-origin from the CDN host need CORS.
      ...(process.env.ASSET_PREFIX ? [{ source: "/_next/static/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }] : []),
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
      {
        // Anti clickjacking everywhere (OAuth consent, admin, dashboard).
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
  // The public API used to live at /api/v1... before the games existed: those URLs are Valorant.
  async rewrites() {
    return ["v1", "v2", "v3", "calendar", "widgets", "search", "match-poster"].map((segment) => ({
      source: `/api/${segment}/:path*`,
      destination: `/api/valorant/${segment}/:path*`,
    }));
  },
  experimental: {
    // Enables the forbidden()/unauthorized() functions and their
    // forbidden.tsx/unauthorized.tsx pages.
    authInterrupts: true,
    // Default is 1 MB; image uploads accept up to 10 MB (MAX_IMAGE_BYTES) plus multipart overhead.
    serverActions: { bodySizeLimit: "11mb" },
  },
};

// Forwards /o-id to Osthelia ID. Rewrites are fixed at build time, so the URL is needed there too.
const internalUrl = process.env.OSTHELIA_ID_INTERNAL_URL;

export default withNextIntl(internalUrl ? withOsthelia(nextConfig, { internalUrl }) : nextConfig);
