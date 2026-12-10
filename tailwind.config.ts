import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1f2937",
        muted: "#4b5563",
        paper: "#fafaf0",
        accent: "#b45309",
        olive: "#727960",
        mint: "#d9e7d2",
        coral: { DEFAULT: "#c98e74", deep: "#a34f3c" },
        steel: "#68705c"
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
