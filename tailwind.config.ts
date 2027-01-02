import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      // 700 instead of 768: a Galaxy Tab FE+ held upright is only ~753px wide
      screens: { md: '700px' },
      colors: {
        funun: {
          gold: {
            50: '#FFFDF7',
            100: '#F5EEDB',
            200: '#E8D5A5', // Light Gold
            300: '#D8B96B',
            400: '#C49A3A', // Primary Gold
            500: '#B58B2E',
            600: '#A77D24', // Deep Gold
            700: '#84611B',
            800: '#634814',
            900: '#45320E',
          },
          ivory: {
            50: '#FFFFFF', // Pure White
            100: '#FFFDF7', // Warm Ivory
            200: '#F5F1E6',
            300: '#E8DFC8',
            400: '#D6C9A8',
          },
          charcoal: {
            500: '#737373', // Neutral Grey
            700: '#383838',
            800: '#292929',
            850: '#252525', // Dark Text
            900: '#222222', // Dark Card
            950: '#171717', // Dark Background
          },
        },
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        surface: 'var(--surface)',
        'surface-elevated': 'var(--surface-elevated)',
        border: 'var(--border)',
        primary: {
          DEFAULT: 'var(--primary)',
          strong: 'var(--primary-strong)',
          hover: 'var(--primary-hover)',
          soft: 'var(--primary-soft)',
          foreground: 'var(--primary-foreground)',
        },
        muted: {
          DEFAULT: 'var(--muted)',
          foreground: 'var(--muted-foreground)',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'var(--font-malayalam)', 'var(--font-ibm-arabic)', 'system-ui', 'sans-serif'],
        arabic: ['var(--font-ibm-arabic)', 'var(--font-malayalam)', 'var(--font-amiri)', 'sans-serif'],
        // Arabic on book cards; the admin picks the typeface (html[data-card-font] in globals.css)
        card: ['var(--font-card)'],
        category: ['var(--font-category)'],
        classical: ['var(--font-amiri)', 'var(--font-scheherazade)', 'serif'],
      },
    },
  },
  plugins: [
    // `rdark:` = dark styling driven by the reader's own tone toggle (independent of the app theme).
    plugin(({ addVariant }) => {
      addVariant('rdark', '.reader-is-dark &');
      // `v2:` = the app look on phones and desktop (.ui-v2 whole pages, .ui-head header only; same widths as globals.css)
      addVariant('v2', '@media (max-width: 699px), (min-width: 1024px) { :is(.ui-v2, .ui-head) & }');
    }),
  ],
};

export default config;
