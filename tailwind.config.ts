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
          emerald: {
            50: '#ECFDF5',
            100: '#D1FAE5',
            200: '#A7F3D0',
            300: '#6EE7B7',
            400: '#34D399',
            500: '#10B981',
            600: '#059669', // Primary Mint / Emerald
            700: '#047857',
            800: '#065F46',
            900: '#064E3B',
            950: '#022C22',
          },
          parchment: {
            50: '#FCFBF8',
            100: '#FAF7F2', // Secondary Warm Off-White
            200: '#F4ECD8', // Traditional Sepia Reading Surface
            300: '#E8D9B5',
            400: '#D6BD89',
          },
          charcoal: {
            800: '#262930',
            850: '#1D1F25',
            900: '#181A1F',
            950: '#111215', // Deep Charcoal Dark Mode
          },
        },
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        surface: 'var(--surface)',
        'surface-elevated': 'var(--surface-elevated)',
        border: 'var(--border)',
        primary: {
          DEFAULT: 'var(--primary)',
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
