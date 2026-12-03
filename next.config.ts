import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "bcryptjs"],
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
};

export default nextConfig;
