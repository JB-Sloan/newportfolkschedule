/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    // Square corners and no shadows everywhere; see app/press.css.
    borderRadius: { none: "0", sm: "0", DEFAULT: "0", md: "0", lg: "0", xl: "0", "2xl": "0", "3xl": "0", full: "0" },
    boxShadow: { none: "none", sm: "none", DEFAULT: "none", lg: "none", soft: "none" },
    extend: {
      colors: {
        white: "#f0f1ec", // sheet
        ink: "#151715",
        paper: "#dddfd7", // stock, lit
        stock: "#cbcdc4",
        note: "#41443e",
        bay: "#17508f", // the 2020s ink
        quad: "#151715",
        sunset: "#b4b7ac"
      },
      fontFamily: {
        sans: ["var(--font-grotesque)", "Arial", "sans-serif"],
        mono: ["var(--font-liner)", "Courier New", "monospace"]
      }
    }
  },
  plugins: []
};
