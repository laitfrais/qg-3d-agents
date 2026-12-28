import type { NextConfig } from "next";

const buildId =
  process.env.QG_BUILD_ID?.trim() ||
  process.env.CURSOR_BUILD_ID?.trim() ||
  `build-${Date.now()}`;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1"],
  env: {
    QG_BUILD_ID: buildId,
  },
  transpilePackages: ["three"],
};

export default nextConfig;
