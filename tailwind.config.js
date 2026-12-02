/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0B0B0B',
        panel: '#141414',
        card: '#1C1C1C',
        gold: { DEFAULT: '#D4AF37', light: '#F5D77A', dim: 'rgba(212,175,55,0.14)' },
        muted: '#A0A0A0',
        line: '#333333',
        ok: '#3FB950',
        warn: '#E3B341',
        bad: '#F85149',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
