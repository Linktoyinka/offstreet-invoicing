import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The API package ships TypeScript source; Next compiles it with the app.
  transpilePackages: ["@offstreet/api"],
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
