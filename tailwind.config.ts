import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        ink: "rgb(var(--color-ink) / <alpha-value>)",
        muted: "rgb(var(--color-muted) / <alpha-value>)",
        paper: "rgb(var(--color-paper) / <alpha-value>)",
        accent: "rgb(var(--color-accent) / <alpha-value>)",
        olive: "rgb(var(--color-olive) / <alpha-value>)",
        mint: "rgb(var(--color-mint) / <alpha-value>)",
        coral: { DEFAULT: "rgb(var(--color-coral) / <alpha-value>)", deep: "rgb(var(--color-danger) / <alpha-value>)" },
        steel: "rgb(var(--color-steel) / <alpha-value>)"
      },
      fontFamily: {
        sans: ["var(--font-body)", "Arial", "sans-serif"],
        display: ["var(--font-heading)", "Georgia", "serif"]
      },
      boxShadow: {
        panel: "0 4px 6px -1px rgba(63, 67, 45, 0.07), 0 2px 4px -2px rgba(63, 67, 45, 0.05)"
      }
    }
  },
  plugins: []
};

export default config;
