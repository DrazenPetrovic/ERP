/** @type {import('tailwindcss').Config} */
// Paleta je definisana SAMO ovdje (vidi CLAUDE.md). U komponentama koristiti
// klase: bg-brand-dark, bg-brand, bg-brand-bg, text-ok, text-danger, ...
// Nijanse za hover/aktivno praviti preko providnosti (npr. hover:bg-brand/90).
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: "#1E3A5F",
          DEFAULT: "#2563EB",
          bg: "#F4F6F9",
        },
        ok: "#16A34A",
        danger: "#DC2626",
        ink: {
          DEFAULT: "#1F2937",
          muted: "#6B7280",
          line: "#D1D5DB",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "Roboto",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
