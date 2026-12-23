import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Migrations are read from disk at runtime (auto-applied on first DB connection).
  outputFileTracingIncludes: { "/**": ["./drizzle/**/*"], "/api/report/[id]/pdf": ["./lib/pdf/fonts/**/*"] },
  partialPrefetching: true,
  // The old vercel.app address serves a duplicate site: send people (and search engines) to the real domain.
  // /api/* is excluded so Stripe webhooks and scheduled jobs that still call the old host keep working.
  async redirects() {
    return [
      {
        source: "/:path((?!api/).*)",
        has: [{ type: "host", value: "whythem.vercel.app" }],
        destination: "https://www.whythem.dev/:path",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // Private, token-protected pages: never indexed, and the token never leaks to other sites via the Referer header.
        source: "/(r|t|p)/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  // Local-only embedded Postgres: load from node_modules instead of bundling (bundling breaks its file URLs).
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
