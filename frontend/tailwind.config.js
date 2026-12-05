/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: '#1B3B35',
          50: '#EEF4F2',
          100: '#D5E4DF',
          600: '#254E46',
          700: '#1B3B35',
          800: '#142D28',
          900: '#0E201C',
        },
        clinical: {
          bg: '#F4F7F6',
          border: '#E2E8F0',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
