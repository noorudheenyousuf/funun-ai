import type { Metadata, Viewport } from 'next';
import { Inter, Amiri, Scheherazade_New, IBM_Plex_Sans_Arabic } from 'next/font/google';
import './globals.css';
import { UIProvider } from '@/components/layout/UIProvider';
import { getServerI18n } from '@/lib/i18n/server';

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

export const viewport: Viewport = {
  themeColor: '#C5A15D',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: 'Funun AI (فنون AI) — Islamic Digital Library & Scholarly Research Platform',
  description:
    'A premium Islamic digital library and scholarly research platform featuring classical Arabic texts with Harakat preservation, exact search, and multi-model AI research.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Funun AI',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { locale, dir } = await getServerI18n();

  return (
    <html
      lang={locale}
      dir={dir}
      suppressHydrationWarning
      className={`${inter.variable} ${ibmArabic.variable} ${amiri.variable} ${scheherazade.variable}`}
    >
      <body
        className={`min-h-screen bg-background text-foreground antialiased ${
          locale === 'ar' ? 'font-arabic' : 'font-sans'
        }`}
      >
        <UIProvider initialLocale={locale}>{children}</UIProvider>
      </body>
    </html>
  );
}
