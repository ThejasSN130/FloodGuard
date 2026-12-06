module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  prefix: 'tw-',
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        abyssal: '#030712',
        surface: '#0F172A',
        hydro: { DEFAULT: '#06B6D4', bright: '#22D3EE' },
        intelligence: '#6366F1',
        safe: '#10B981',
        watch: '#F59E0B',
        critical: '#EF4444'
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace']
      }
    }
  },
  plugins: []
};
