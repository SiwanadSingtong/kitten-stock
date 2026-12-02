import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'KITTEN — Stock & Inventory Management',
    short_name: 'KITTEN Stock',
    description:
      'ระบบจัดการสต็อกสินค้าและคลังสินค้าแบบแยกคลัง รองรับการเชิญสมาชิก และกำหนดสิทธิ์รายข้อ',
    start_url: '/',
    display: 'standalone',
    background_color: '#f7f6f3',
    theme_color: '#141413',
    icons: [
      {
        src: '/icon-48.png?v=3',
        sizes: '48x48',
        type: 'image/png',
      },
      {
        src: '/icon-96.png?v=3',
        sizes: '96x96',
        type: 'image/png',
      },
      {
        src: '/icon-192.png?v=3',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512.png?v=3',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/icon.svg?v=3',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
