/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // GitHub-Dark / Vercel inspired palette
        canvas: { DEFAULT: '#0d1117', subtle: '#161b22', inset: '#010409', overlay: '#1c2128' },
        line: { DEFAULT: '#30363d', muted: '#21262d' },
        fg: { DEFAULT: '#e6edf3', muted: '#8b949e', subtle: '#6e7681' },
        accent: { DEFAULT: '#a371f7', strong: '#8957e5', soft: 'rgba(163,113,247,0.15)' },
        ok: '#3fb950',
        warn: '#d29922',
        danger: '#f85149',
        info: '#58a6ff',
      },
      // System stacks only: nothing is downloaded, so the app also works offline once it has loaded.
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'SF Mono', 'Menlo', 'Consolas', 'Liberation Mono', 'monospace'],
      },
    },
  },
  plugins: [],
};
