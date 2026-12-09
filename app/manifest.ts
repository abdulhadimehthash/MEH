import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MEH',
    short_name: 'MEH',
    description: 'Private personal manager for documents and passwords.',
    start_url: '/',
    display: 'standalone',
    background_color: '#C9CCD1',
    theme_color: '#0E0E11',
    orientation: 'portrait-primary',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
