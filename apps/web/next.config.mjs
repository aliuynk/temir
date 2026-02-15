/** @type {import('next').NextConfig} */
import { withSentryConfig } from '@sentry/nextjs';

const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: 'upgrade-insecure-requests; block-all-mixed-content',
  },
];

const nextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  transpilePackages: [
    '@temir/api-client',
    '@temir/types',
    '@temir/schemas',
    '@temir/protocol',
    '@temir/ui',
  ],
  // Standalone output for Docker/K8s deployments
  // Creates a self-contained build with all dependencies
  output: 'standalone',
  experimental: {
    externalDir: true,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default withSentryConfig(
  nextConfig,
  {
    silent: true,
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
  },
  {
    hideSourceMaps: true,
    disableLogger: true,
  },
);
