/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Display",
          "SF Pro Text",
          "Inter",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      animation: {
        "eq-1": "eqBar 0.85s ease-in-out infinite alternate",
        "eq-2": "eqBar 0.65s ease-in-out 0.15s infinite alternate",
        "eq-3": "eqBar 0.95s ease-in-out 0.3s infinite alternate",
        "ambient-drift": "ambientDrift 18s ease-in-out infinite alternate",
      },
      keyframes: {
        eqBar: {
          "0%": { transform: "scaleY(0.25)" },
          "100%": { transform: "scaleY(1)" },
        },
        ambientDrift: {
          "0%": { transform: "translate(0%, 0%) scale(1)" },
          "50%": { transform: "translate(2%, -2%) scale(1.04)" },
          "100%": { transform: "translate(-2%, 2%) scale(1.02)" },
        },
      },
    },
  },
  plugins: [],
};
