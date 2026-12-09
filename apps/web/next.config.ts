import { loadEnvFiles } from '@virtuaops/config';
import type { NextConfig } from 'next';

// Load the repository-root `.env` so NEXT_PUBLIC_* values are inlined for
// LAN clients too, not just processes started from the package directory.
loadEnvFiles();

function lanDevOrigin(): string | undefined {
  const webUrl = process.env.WEB_URL;
  if (!webUrl) return undefined;
  try {
    const { hostname } = new URL(webUrl);
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
      return undefined;
    }
    return hostname;
  } catch {
    return undefined;
  }
}

const devOrigin = lanDevOrigin();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: devOrigin ? [devOrigin] : undefined,
  transpilePackages: ['@virtuaops/shared', '@virtuaops/validation'],
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
};

export default nextConfig;
