import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  async rewrites() {
    return [
      {
        source: "/:role(teacher|student|ta)/course/:path*",
        destination: "/:role/courses/:path*",
      },
    ];
  },
};

export default nextConfig;
