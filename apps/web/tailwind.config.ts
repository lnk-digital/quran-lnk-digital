import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Cairo"', '"Noto Sans Arabic"', "system-ui", "sans-serif"],
        quran: ['"Amiri"', '"Cairo"', "serif"],
      },
      colors: {
        emerald: {
          750: "#065F46",
          850: "#044E3A",
        },
        gold: {
          500: "#D97706",
          600: "#B45309",
        },
        cream: "#FDFBF7",
      },
    },
  },
  plugins: [],
};

export default config;
