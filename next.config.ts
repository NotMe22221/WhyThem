import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Migrations are read from disk at runtime (auto-applied on first DB connection).
  outputFileTracingIncludes: { "/**": ["./drizzle/**/*"], "/api/report/[id]/pdf": ["./lib/pdf/fonts/**/*"] },
  partialPrefetching: true,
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
