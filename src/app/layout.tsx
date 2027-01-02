import { CAPTURE_INSTALL_PROMPT } from '@/lib/device/install';
import type { Metadata, Viewport } from 'next';
import {
  Inter,
  Amiri,
  Scheherazade_New,
  Noto_Naskh_Arabic,
  IBM_Plex_Sans_Arabic,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Noto_Sans_Malayalam,
  Aref_Ruqaa,
} from 'next/font/google';
import './globals.css';
import { UIProvider } from '@/components/layout/UIProvider';
import { AppLaunchCover } from '@/components/layout/AppLaunchCover';
import { PhonePortraitLock } from '@/components/layout/PhonePortraitLock';
import { getServerI18n } from '@/lib/i18n/server';
import { getDisplaySettings } from '@/lib/admin/displaySettings';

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
  weight: ['400', '500', '600', '700'],
  variable: '--font-scheherazade',
  display: 'swap',
});

const notoNaskh = Noto_Naskh_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-naskh',
  display: 'swap',
});

const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-playfair',
  display: 'swap',
});

// Not preloaded: the browser fetches it only when Malayalam text is on the page.
const malayalam = Noto_Sans_Malayalam({
  subsets: ['malayalam'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-malayalam',
  display: 'swap',
  preload: false,
});

// The phone design's own face (.ui-v2 pages)
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
  preload: false,
});

// The 'ruqaa' book card font and the wordmark lettering
const ruqaa = Aref_Ruqaa({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-ruqaa',
  display: 'swap',
  preload: false,
});

export const viewport: Viewport = {
  themeColor: '#B99A4B',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'Funoon AI',
  description:
    'A premium Islamic digital library and scholarly research platform featuring classical Arabic texts with Harakat preservation, exact search, and multi-model AI research.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Funoon AI',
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
  const [{ locale, dir }, display] = await Promise.all([getServerI18n(), getDisplaySettings()]);

  return (
    <html
      lang={locale}
      dir={dir}
      data-card-font={display.cardFont}
      data-category-font={display.categoryFont}
      suppressHydrationWarning
      className={`${inter.variable} ${ibmArabic.variable} ${amiri.variable} ${scheherazade.variable} ${notoNaskh.variable} ${playfair.variable} ${malayalam.variable} ${ruqaa.variable} ${jakarta.variable}`}
    >
      <body
        className={`min-h-screen bg-background text-foreground antialiased ${
          locale === 'ar' ? 'font-arabic' : 'font-sans'
        }`}
      >
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_INSTALL_PROMPT }} />
        <PhonePortraitLock />
        <UIProvider
          initialLocale={locale}
          showBookEnglishNames={display.showBookEnglishNames}
          showCategoryLocalNames={display.showCategoryLocalNames}
          disciplineColours={display.disciplineColours}
        >
          {children}
          <AppLaunchCover />
        </UIProvider>
      </body>
    </html>
  );
}
