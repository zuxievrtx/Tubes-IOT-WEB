import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          // The worker's own fetches (tiles, fonts) obey this policy, so their hosts need connect-src.
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self'; connect-src 'self' https://tile.openstreetmap.org https://fonts.googleapis.com https://fonts.gstatic.com",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
