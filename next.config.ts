import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The mission instructions are read from disk at run time, so they must be
  // shipped with every server route that can run a mission.
  outputFileTracingIncludes: {
    "/*": ["./lib/agent/missions/*.md"],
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
