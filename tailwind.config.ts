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
            50: '#FBF7EE',
            100: '#F5EBD6',
            200: '#E9D4AA',
            300: '#DBBA7B',
            400: '#CFA65E',
            500: '#C49A52', // Primary Antique Gold
            600: '#A87F3B',
            700: '#8A652C',
            800: '#6E4F23',
            900: '#563D1C',
          },
          emerald: {
            50: '#EEF6F4',
            100: '#D4E9E3',
            200: '#A9D3C8',
            300: '#76B5A5',
            400: '#469280',
            500: '#277362',
            600: '#1D594B',
            700: '#17483D',
            800: '#123C32', // Supporting Deep Emerald
            900: '#0E2D26',
            950: '#091E19',
          },
          ivory: {
            50: '#FFFFFF',
            100: '#FBF9F4',
            200: '#F7F5EF', // Supporting Warm Ivory
            300: '#EFECE3',
            400: '#E5DFD2',
          },
          charcoal: {
            700: '#35453F',
            800: '#26332F', // Supporting Charcoal Green
            850: '#1A2622',
            900: '#14211C',
            950: '#0E1714',
          },
        },
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        surface: 'var(--surface)',
        'surface-elevated': 'var(--surface-elevated)',
        border: 'var(--border)',
        emerald: {
          brand: 'var(--emerald)',
        },
        primary: {
          DEFAULT: 'var(--primary)',
          strong: 'var(--primary-strong)',
          hover: 'var(--primary-hover)',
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
