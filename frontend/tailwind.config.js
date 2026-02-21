/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#0c1117",
        panel: "#131a23",
        panelAlt: "#1b2532",
        accent: "#00b4d8",
        accentWarm: "#f59e0b"
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(0,180,216,0.18), 0 18px 45px rgba(0,0,0,0.28)"
      },
      backgroundImage: {
        "mesh-gradient": "radial-gradient(at 20% 20%, rgba(0,180,216,0.22), transparent 52%), radial-gradient(at 80% 10%, rgba(245,158,11,0.16), transparent 45%), radial-gradient(at 50% 85%, rgba(16,185,129,0.12), transparent 48%)"
      }
    }
  },
  plugins: []
};
