/** @type {import('next').NextConfig} */
const nextConfig = {
  trailingSlash: true,
  async redirects() {
    const redirects = [
      {
        source: '/',
        destination: '/editor/',
        permanent: false,
      },
    ]

    // Keep trial deployments separate from the production domain.
    if (process.env.VERCEL_ENV !== 'preview') {
      redirects.unshift({
        source: '/:path*',
        has: [{ type: 'host', value: 'lyric-data-creator\\.vercel\\.app' }],
        destination: 'https://ldc.kayomodoki.com/:path*',
        permanent: true,
      })
    }

    return redirects
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'img.youtube.com',
        pathname: '/vi/**',
      },
    ],
  },
}

module.exports = nextConfig
