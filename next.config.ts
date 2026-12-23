import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // ffmpeg converts Dolby/DTS audio for the browser; keep its binary as a file next to the server code
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/audio/[id]": ["./node_modules/ffmpeg-static/ffmpeg*"],
    "/api/thumb/[id]": ["./node_modules/ffmpeg-static/ffmpeg*"],
  },
  // never ship local secrets inside the server bundle
  outputFileTracingExcludes: {
    "*": ["./service-account*.json", "./.env*"],
  },
};

export default nextConfig;
