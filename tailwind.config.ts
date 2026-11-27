import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ivory: "#F7F6F2",
        navy: {
          DEFAULT: "#172632",
          900: "#0F1A23",
          800: "#172632",
          700: "#223646",
        },
        forest: {
          DEFAULT: "#245B4D",
          700: "#1C473C",
          600: "#245B4D",
          100: "#E8F0ED",
        },
        charcoal: "#24282C",
        muted: "#777F82",
        border: "#E4E5E1",
        amber: {
          accent: "#B46A27",
          bg: "#FBF4EB",
        },
        danger: {
          DEFAULT: "#A63A3A",
          bg: "#FBF0F0",
        },
      },
      fontFamily: {
        serif: ["var(--font-dm-serif)", "Georgia", "serif"],
        sans: ["var(--font-manrope)", "Inter", "system-ui", "sans-serif"],
      },
      borderRadius: {
        sm: "3px",
        DEFAULT: "5px",
        md: "6px",
        lg: "8px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(23, 38, 50, 0.06), 0 1px 2px rgba(23, 38, 50, 0.04)",
        elevated: "0 10px 30px -8px rgba(23, 38, 50, 0.12)",
      },
    },
  },
  plugins: [],
};

export default config;
