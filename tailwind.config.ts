import type { Config } from "tailwindcss";
import { BRAND } from "./src/lib/brand";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: BRAND.colors.primary,
          dark: BRAND.colors.primaryDark,
        },
        money: {
          positive: BRAND.colors.positive,
          negative: BRAND.colors.negative,
        },
        ink: BRAND.colors.ink,
        surface: BRAND.colors.surface,
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: {
        DEFAULT: "12px",
        xl: "12px",
        "2xl": "16px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)",
        pinned: "0 -2px 12px rgba(0,0,0,0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
