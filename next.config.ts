import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  images: {
    // Thumbnails are resized from files streamed by our own route handler.
    // The `v` query carries the file's ETag so a replaced file gets a new thumbnail.
    localPatterns: [{ pathname: "/api/files/**" }],
  },
  redirects() {
    return [{ source: "/", destination: "/files", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
