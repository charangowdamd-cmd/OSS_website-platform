import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev only: lets the hosted preview (e.g. 3000-<id>.e2b.app) load dev JS/HMR assets.
  // Without this Next.js returns 403 for those requests, so the client never hydrates.
  allowedDevOrigins: ["*.e2b.app"],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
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
