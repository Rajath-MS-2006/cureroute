import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve("."),
  },
  transpilePackages: ["react-leaflet", "leaflet"],
};

export default nextConfig;
