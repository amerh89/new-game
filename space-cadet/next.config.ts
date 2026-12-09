import { execSync } from 'node:child_process';
import type { NextConfig } from 'next';
import withSerwistInit from '@serwist/next';

/** Changes on every build so the service worker refreshes the cached pages. */
function buildRevision(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return String(Date.now());
  }
}

const revision = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 8) ?? `${buildRevision()}-${Date.now().toString(36)}`;

const withSerwist = withSerwistInit({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  // The service worker is only useful (and only safe to cache with) in production builds.
  disable: process.env.NODE_ENV !== 'production',
  register: true,
  reloadOnOnline: false,
  cacheOnNavigation: true,
  additionalPrecacheEntries: [
    { url: '/', revision },
    { url: '/debug', revision },
    { url: '/offline', revision },
  ],
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

export default withSerwist(nextConfig);
