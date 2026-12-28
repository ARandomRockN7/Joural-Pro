import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  agentRules: false,
  devIndicators: false,
};

export default nextConfig;
