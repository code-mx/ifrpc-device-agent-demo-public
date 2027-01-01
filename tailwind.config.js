/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        panel: "rgba(8, 18, 39, 0.74)",
        cyanGlow: "#43e6ff",
        amberGlow: "#ffb84d"
      }
    }
  },
  plugins: []
};
