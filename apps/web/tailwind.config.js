/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        royal: {
          maroon: '#650F13',
          burgundy: '#3B090D',
          red: '#B51E22',
          gold: '#D99A27',
          antique: '#F0C56C',
          parchment: '#F4D79D',
          cream: '#FFF0CB',
          softCream: '#FFF7E6',
          emerald: '#075C4C',
          forest: '#073D35',
          brown: '#452016',
          borderGold: '#B77B28',
          mutedGold: '#C9A76B',
          success: '#23764C',
          warning: '#D78A16',
          error: '#A91E22',
        },
        brand: {
          50: '#FFF7E6',
          100: '#FFF0CB',
          200: '#F4D79D',
          300: '#F0C56C',
          400: '#D99A27',
          500: '#B51E22', // Royal Cricket Red Primary
          600: '#8E1418',
          700: '#650F13', // Royal Maroon
          800: '#4A0A0E',
          900: '#3B090D', // Deep Burgundy
        },
        admin: {
          bg: '#F4E5C7',
          surface: '#FFF7E6',
          card: '#FFFDF7',
          text: '#452016',
          muted: '#7A5236',
          border: '#D4A762',
          hover: '#FCEFD4',
          primary: '#B51E22',
          secondary: '#075C4C',
          success: '#23764C',
          warning: '#D78A16',
          danger: '#A91E22',
        },
        auction: {
          bg: '#3B090D',
          surface: '#530B10',
          card: '#FFF5DD',
          border: '#B77B28',
          primary: '#D99A27',
          secondary: '#075C4C',
          live: '#23764C',
          sold: '#B51E22',
          unsold: '#A91E22',
          text: '#FFF7E6',
          muted: '#E6C995',
          glow: 'rgba(217, 154, 39, 0.45)',
        },
      },
      fontFamily: {
        sans: ['"Poppins"', '"Inter"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['"Oswald"', '"Bebas Neue"', '"Poppins"', 'sans-serif'],
        serif: ['"Cinzel"', 'Georgia', 'serif'],
      },
      boxShadow: {
        subtle: '0 2px 6px -1px rgba(59, 9, 13, 0.14), 0 1px 3px 0 rgba(59, 9, 13, 0.08)',
        premium: '0 10px 28px -6px rgba(45, 7, 10, 0.35), 0 4px 10px -3px rgba(183, 123, 40, 0.18)',
        parchment: '0 8px 24px -6px rgba(34, 5, 7, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
        'glow-gold': '0 0 24px -4px rgba(240, 197, 108, 0.55)',
        'glow-green': '0 0 24px -4px rgba(35, 118, 76, 0.55)',
        'glow-red': '0 0 24px -4px rgba(181, 30, 34, 0.6)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'fade-in': 'fadeIn 0.2s ease-in-out',
        'scale-up': 'scaleUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleUp: {
          '0%': { transform: 'scale(0.96)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
