import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Funun AI (فنون AI) — Islamic Research & Digital Library',
    short_name: 'Funun AI',
    description:
      'AI-Powered Islamic Scholarly Research & Classical Arabic Digital Library Platform.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#059669',
    theme_color: '#059669',
    dir: 'auto',
    lang: 'en',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon.svg',
        sizes: '512x512',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}
