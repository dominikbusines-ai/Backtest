import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#080a0d",
        panel: "#0f1217",
        line: "#ffffff15",
        lime: "#b7f34b",
        zinc: { 400: "#b9bdc6", 500: "#a2a7b2", 600: "#989da9", 700: "#8d94a1" },
      },
      borderRadius: { md: "12px", lg: "15px", xl: "18px", "2xl": "22px" },
      boxShadow: {
        glow: "0 0 40px rgba(183, 243, 75, 0.08)",
      },
    },
  },
  plugins: [],
} satisfies Config;
