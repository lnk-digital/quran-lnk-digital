import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Cairo"', '"Noto Sans Arabic"', "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
