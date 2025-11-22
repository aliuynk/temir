/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  transpilePackages: ['@ac/api-client', '@ac/types', '@ac/schemas'],
  experimental: {
    externalDir: true,
  },
};

export default nextConfig;
