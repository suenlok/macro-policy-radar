/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: v('bg'),
        surface: v('surface'),
        sunken: v('sunken'),
        line: v('line'),
        ink: { DEFAULT: v('ink'), 2: v('ink-2'), 3: v('ink-3') },
        navy: v('navy'),
        accent: v('accent'),
        up: v('up'),
        down: v('down'),
        warn: v('warn'),
      },
      fontFamily: {
        sans: ['"Inter Variable"', '"PingFang SC"', '"HarmonyOS Sans SC"', 'MiSans', '"Noto Sans CJK SC"', '"Source Han Sans SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['10px', { lineHeight: '14px', letterSpacing: '0.02em' }],
        hero: ['44px', { lineHeight: '48px', letterSpacing: '-0.03em' }],
      },
      boxShadow: {
        card: '0 1px 0 rgb(var(--c-shadow) / 0.04), 0 1px 3px rgb(var(--c-shadow) / 0.06)',
        lift: '0 10px 30px -12px rgb(var(--c-shadow) / 0.28)',
      },
      borderRadius: {
        card: '14px',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(6px)' }, '100%': { opacity: 1, transform: 'none' } },
        'sheet-in': { '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'none' } },
        'fade-in': { '0%': { opacity: 0 }, '100%': { opacity: 1 } },
        'slide-in': { '0%': { transform: 'translateX(100%)' }, '100%': { transform: 'none' } },
        spin: { to: { transform: 'rotate(360deg)' } },
      },
      animation: {
        'fade-up': 'fade-up .35s cubic-bezier(.2,.7,.2,1) both',
        'sheet-in': 'sheet-in .32s cubic-bezier(.2,.8,.2,1) both',
        'fade-in': 'fade-in .2s ease-out both',
        'slide-in': 'slide-in .3s cubic-bezier(.2,.8,.2,1) both',
      },
    },
  },
  plugins: [],
};
