import type { Metadata, Viewport } from 'next';
import { Inter, Amiri, Scheherazade_New, IBM_Plex_Sans_Arabic } from 'next/font/google';
import './globals.css';
import { UIProvider } from '@/components/layout/UIProvider';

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
  themeColor: '#059669',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: 'Funun AI (فنون AI) — AI-Powered Islamic Research & Digital Library',
  description:
    'A mobile-first Islamic scholarly research platform and classical Arabic digital library powered by PostgreSQL, pgvector, and multi-model AI (Gemini, ChatGPT, Claude).',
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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${ibmArabic.variable} ${amiri.variable} ${scheherazade.variable}`}
    >
      <body className="min-h-screen bg-background text-foreground font-sans antialiased">
        <UIProvider>{children}</UIProvider>
      </body>
    </html>
  );
}
