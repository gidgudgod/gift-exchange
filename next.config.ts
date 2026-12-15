import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === 'default' ? undefined : 'standalone',
};

export default nextConfig;
