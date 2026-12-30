import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Los datos de objetos van comprimidos en lib/data y se leen con fs.
  outputFileTracingIncludes: {
    "/api/ranking": ["./lib/data/items.gz.b64"],
    "/api/study": ["./lib/data/items.gz.b64"],
    "/api/routes": ["./lib/data/world.json.gz.b64"],
  },
};

export default nextConfig;
