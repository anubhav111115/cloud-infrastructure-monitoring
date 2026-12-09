/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        "sidebar-bg": "#0f172a",
        "content-bg": "#f8fafc",
        "primary": "#0284c7",
        "secondary": "#0d9488",
      },
    },
  },
  plugins: [],
};
