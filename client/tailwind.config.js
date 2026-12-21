/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ivory: {
          DEFAULT: '#F0EFE0',
          50: '#FCFBF6',
          100: '#F7F6EC',
          200: '#F0EFE0',
          300: '#E3E1CC',
          400: '#D1CEB5',
        },
        aqua: {
          DEFAULT: '#83D7EA',
          50: '#EFFAFC',
          100: '#DCF4F9',
          200: '#B8EAF5',
          300: '#83D7EA',
          400: '#53C2DC',
          500: '#2E9FBA',
        },
        steel: {
          DEFAULT: '#4688BD',
          50: '#EFF5FB',
          100: '#DCE9F6',
          200: '#B8D4EC',
          400: '#649ECE',
          500: '#4688BD',
          600: '#3770A1',
        },
        navy: {
          DEFAULT: '#304B8E',
          50: '#EEF2FA',
          100: '#D9E2F4',
          600: '#3A58A3',
          700: '#304B8E',
          800: '#24396E',
          900: '#1A2744',
          950: '#121B31',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(26, 39, 68, 0.04), 0 4px 16px rgba(48, 75, 142, 0.04)',
        lift: '0 2px 6px rgba(26, 39, 68, 0.05), 0 10px 24px rgba(48, 75, 142, 0.07)',
      },
    },
  },
  plugins: [],
};
