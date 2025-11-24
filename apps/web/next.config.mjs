/** @type {import('next').NextConfig} */
import { withSentryConfig } from '@sentry/nextjs';

const nextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  transpilePackages: ['@ac/api-client', '@ac/types', '@ac/schemas'],
  experimental: {
    externalDir: true,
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
