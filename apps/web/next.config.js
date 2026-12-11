/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  reactStrictMode: true,
  transpilePackages: ['@auctionos/shared', '@auctionos/auction-engine'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**'
      },
      {
        protocol: 'http',
        hostname: '**'
      }
    ]
  },
  async rewrites() {
    const apiTarget = (
      process.env.INTERNAL_API_URL ||
      process.env.NEXT_PUBLIC_SOCKET_URL ||
      'http://127.0.0.1:4000'
    ).replace(/\/+$/, '');
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiTarget}/api/v1/:path*`
      },
      {
        source: '/socket.io/:path*',
        destination: `${apiTarget}/socket.io/:path*`
      }
    ];
  }
};

module.exports = nextConfig;
