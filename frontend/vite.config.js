import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function normalizeBasePath(value) {
  const raw = String(value || "/").trim();
  if (!raw || raw === "/") {
    return "/";
  }
  const withLeading = raw.startsWith("/") ? raw : `/${raw}`;
  const noTrailing = withLeading.replace(/\/+$/, "");
  return noTrailing || "/";
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const defaultBasePath = mode === "production" ? "/SumanCND" : "/";
  const appBasePath = normalizeBasePath(env.VITE_APP_BASE_PATH || defaultBasePath);
  const apiPrefix = appBasePath === "/" ? "/api" : `${appBasePath}/api`;

  return {
    base: appBasePath === "/" ? "/" : `${appBasePath}/`,
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: "http://localhost:4000",
          changeOrigin: true
        },
        [apiPrefix]: {
          target: "http://localhost:4000",
          changeOrigin: true,
          rewrite: (p) => p.slice(appBasePath.length) || "/"
        }
      }
    },
    build: {
      sourcemap: false,
      target: "es2022"
    }
  };
});
