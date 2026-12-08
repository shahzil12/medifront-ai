/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: 'rgb(var(--brand-rgb) / <alpha-value>)',
          hover: 'rgb(var(--brand-hover-rgb) / <alpha-value>)',
        },
        tint: {
          DEFAULT: 'rgb(var(--tint-rgb) / <alpha-value>)',
          soft: 'rgb(245 247 254 / <alpha-value>)',
        },
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        ink: 'rgb(var(--ink-rgb) / <alpha-value>)',
        muted: {
          DEFAULT: 'rgb(var(--muted-rgb) / <alpha-value>)',
          icon: 'rgb(var(--muted-icon-rgb) / <alpha-value>)',
        },
        line: 'rgb(var(--line-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        status: {
          success: '#235347',
          'success-bg': '#CBE3D7',
          'success-border': '#5B967D',
          warning: '#854D0E',
          'warning-bg': '#FCE8A6',
          'warning-border': '#D9A426',
          danger: '#D00018',
          'danger-ink': '#990012',
          'danger-bg': '#FCE3E6',
          'danger-border': '#D00018',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      borderRadius: {
        control: '6px',
        card: '10px',
      },
    },
  },
  plugins: [],
}
