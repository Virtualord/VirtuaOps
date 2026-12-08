import { loadEnvFiles } from '@virtuaops/config';
import type { NextConfig } from 'next';

// Load the repository-root `.env` so NEXT_PUBLIC_* values are inlined for
// LAN clients too, not just processes started from the package directory.
loadEnvFiles();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@virtuaops/shared', '@virtuaops/validation'],
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
};

export default nextConfig;
