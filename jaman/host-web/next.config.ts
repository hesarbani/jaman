import type { NextConfig } from "next";
const config: NextConfig = {
  ...(process.env.JAMAN_STANDALONE === "1" ? {output: "standalone" as const} : {}),
  devIndicators: false,
  agentRules: false,
  poweredByHeader: false,
  webpack(config, { dev }) {
    // Limit local disk writes when running all three portals simultaneously.
    if (dev && process.env.JAMAN_DISK_CACHE !== "1") config.cache = { type: "memory", maxGenerations: 2 };
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
          },
        ],
      },
      ...["/properties/new", "/properties/:stayId/edit"].map((source) => ({
        source,
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" }],
      })),
    ];
  },
};
export default config;
