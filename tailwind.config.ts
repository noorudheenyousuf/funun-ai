import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        funun: {
          gold: {
            50: '#FBF8F1',
            100: '#F2E8D3', // Soft Gold
            200: '#E5D3AC',
            300: '#D6B875', // Secondary Gold
            400: '#C5A15D', // Primary Gold
            500: '#B38E49',
            600: '#9E7C3B',
            700: '#7D602C',
            800: '#5E4720',
            900: '#423216',
          },
          ivory: {
            50: '#FFFFFF', // Pure White
            100: '#F7F6F2', // Warm Ivory
            200: '#F1F1EF', // Light Grey
            300: '#E6E4DE',
            400: '#D4D1C8',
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
        sans: ['var(--font-inter)', 'var(--font-ibm-arabic)', 'system-ui', 'sans-serif'],
        arabic: ['var(--font-ibm-arabic)', 'var(--font-amiri)', 'sans-serif'],
        classical: ['var(--font-amiri)', 'var(--font-scheherazade)', 'serif'],
      },
    },
  },
  plugins: [],
};

export default config;
