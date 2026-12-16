import type { Metadata, Viewport } from 'next';
import {
  Inter,
  Amiri,
  Scheherazade_New,
  Noto_Naskh_Arabic,
  Markazi_Text,
  Lateef,
  IBM_Plex_Sans_Arabic,
  Playfair_Display,
} from 'next/font/google';
import './globals.css';
import { UIProvider } from '@/components/layout/UIProvider';
import { getServerI18n } from '@/lib/i18n/server';
import { getShowBookEnglishNames } from '@/lib/admin/displaySettings';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const ibmArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-arabic',
  display: 'swap',
});

const amiri = Amiri({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-amiri',
  display: 'swap',
});

const scheherazade = Scheherazade_New({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-scheherazade',
  display: 'swap',
});

const notoNaskh = Noto_Naskh_Arabic({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-noto-naskh',
  display: 'swap',
});

const markazi = Markazi_Text({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-markazi',
  display: 'swap',
});

const lateef = Lateef({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-lateef',
  display: 'swap',
});

const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-playfair',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#C49A3A',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'Funun AI',
  description:
    'A premium Islamic digital library and scholarly research platform featuring classical Arabic texts with Harakat preservation, exact search, and multi-model AI research.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Funun AI',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ locale, dir }, { enabled: showBookEnglishNames }] = await Promise.all([
    getServerI18n(),
    getShowBookEnglishNames(),
  ]);

  return (
    <html
      lang={locale}
      dir={dir}
      suppressHydrationWarning
      className={`${inter.variable} ${ibmArabic.variable} ${amiri.variable} ${scheherazade.variable} ${notoNaskh.variable} ${markazi.variable} ${lateef.variable} ${playfair.variable}`}
    >
      <body
        className={`min-h-screen bg-background text-foreground antialiased ${
          locale === 'ar' ? 'font-arabic' : 'font-sans'
        }`}
      >
        <UIProvider
          initialLocale={locale}
          initialShowBookEnglishNames={showBookEnglishNames}
        >
          {children}
        </UIProvider>
      </body>
    </html>
  );
}
