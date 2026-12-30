import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/server/securityHeaders";

// App version comes from the VERSION file at the repo root; inlined at build time.
function readAppVersion(): string {
  try {
    return readFileSync(path.resolve(process.cwd(), "..", "VERSION"), "utf8").trim();
  } catch {
    return "dev";
  }
}

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Set by client/Dockerfile: a server with only the files it needs. `yarn start` can't run one
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
  env: {
    NEXT_PUBLIC_APP_VERSION: readAppVersion(),
  },
  poweredByHeader: false,
  async headers() {
    // The dev server needs eval and its own WebSocket
    if (process.env.NODE_ENV !== "production") return [];
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          siteUrl: process.env.SITE_URL,
          // As in src/lib/api/client-settings/baseUrl.ts
          apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
        }),
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/:role(teacher|student|ta)/course/:path*",
        destination: "/:role/courses/:path*",
      },
    ];
  },
};

export default nextConfig;
