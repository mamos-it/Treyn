import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The network and route-matching APIs read the rail overview from disk at runtime.
  // Serverless hosts (Vercel) only ship traced files, so include it explicitly.
  outputFileTracingIncludes: {
    "/api/network": ["./public/data/rail-overview.geojson"],
    "/api/trains/*": ["./public/data/rail-overview.geojson"],
  },
};
export default nextConfig;
