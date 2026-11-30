import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import type { NextConfig } from "next";

// Local secrets live in one .env.local at the repo root, shared with the
// db scripts. Next only looks in the app folder, so load the root as well.
loadDotenv({ path: fileURLToPath(new URL("../../.env.local", import.meta.url)), quiet: true });

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them with the app.
  transpilePackages: ["@offstreet/api", "@offstreet/db", "@offstreet/domain"],
  serverExternalPackages: ["mysql2"],
  poweredByHeader: false,
  // Linting runs as its own Turborepo task; no need to repeat it in the build.
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default nextConfig;
