import os from 'node:os';
import type { NextConfig } from 'next';

function getLocalNetworkIps(): string[] {
  const ips: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
}

const envOrigins = (process.env.ALLOWED_DEV_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: [
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
    '*.local',
    '192.168.*.*',
    '10.*.*.*',
    '172.16.*.*',
    '*.trycloudflare.com',
    '*.ngrok-free.app',
    '*.ngrok.io',
    ...getLocalNetworkIps(),
    ...envOrigins,
  ],
};

export default nextConfig;
