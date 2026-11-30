import type { Config } from "tailwindcss";

/**
 * Persona desain ECC Portal (ecc-core-platform/apps/portal):
 *   primary : oranye (#F97316, skala Tailwind orange)
 *   accent  : kuning (#FBBF24)
 *   netral  : skala neutral (#FAFAFA latar, #171717 teks)
 *   font    : Inter
 * Token lama (navy, ink, cream, line, brand-orange, dst.) tetap ada tapi
 * dipetakan ke palet Portal supaya semua halaman ikut tanpa diubah satu-satu.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#FFF7ED",
          100: "#FFEDD5",
          200: "#FED7AA",
          300: "#FDBA74",
          400: "#FB923C",
          500: "#F97316",
          600: "#EA580C",
          700: "#C2410C",
          800: "#9A3412",
          900: "#7C2D12",
          // ── alias lama ──
          black: "#171717",
          black2: "#262626",
          black3: "#404040",
          orange: { DEFAULT: "#F97316", 2: "#EA580C", soft: "#FFF7ED" },
          yellow: { DEFAULT: "#FBBF24", 2: "#F59E0B", soft: "#FFFBEB" },
        },
        accent: { 400: "#FBBF24", 500: "#F59E0B", 600: "#D97706" },
        idea: { DEFAULT: "#0046FF" },

        // ── alias lama → netral Portal ──
        navy: { DEFAULT: "#171717", 2: "#262626", 3: "#404040" },
        gold: { DEFAULT: "#F97316", 2: "#EA580C" },
        cream: { DEFAULT: "#FAFAFA", 2: "#F5F5F5" },
        ink: { DEFAULT: "#171717", 2: "#525252", 3: "#737373" },
        good: "#16A34A",
        bad: { DEFAULT: "#DC2626", 2: "#EF4444" },
        info: "#2563EB",
        line: "#E5E5E5",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        // Portal tidak memakai serif — judul ikut Inter
        serif: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,0.04)",
      },
    },
  },
  plugins: [],
};

export default config;
