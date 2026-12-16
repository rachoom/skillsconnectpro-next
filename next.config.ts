import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
    ] }, ...['/business/property/:path*', '/business/tenant', '/api/business/property/:path*', '/customer-checkout', '/customer-payment-result', '/api/payments/:path*', '/sign-in', '/auth/callback', '/api/admin/:path*', '/api/cron/:path*', '/api/projects/:path*', '/api/provider-opportunities/:path*', '/project/:path*', '/provider-opportunity/:path*'].map(source => ({
      source, headers: [{ key: 'Cache-Control', value: 'private, no-store, max-age=0' }],
    }))];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'vnpafurjyexvmghuwemm.supabase.co',
        port: '',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.pexels.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  async redirects() {
    return [
      {source:'/plumber-springs.html',destination:'/services/plumbers/springs',permanent:true},
      {source:'/electrician-boksburg.html',destination:'/services/electricians/boksburg',permanent:true},
      {source:'/builder-benoni.html',destination:'/services/builders/benoni',permanent:true},
      {source:'/painter-brakpan.html',destination:'/services/painters/brakpan',permanent:true},
      {source:'/general%20contractor-tsakane.html',destination:'/services/contractors/tsakane',permanent:true},
      {
        source: '/quick-join',
        destination: '/join',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
