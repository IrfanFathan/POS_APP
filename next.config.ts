import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingExcludes: {
    "*": ["./design/**", "./Desgin_Time/**"],
  },
};

export default nextConfig;

