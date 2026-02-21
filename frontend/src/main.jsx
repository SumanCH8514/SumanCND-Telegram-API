import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import "./index.css";

function routerBaseFromVite() {
  const base = String(import.meta.env.BASE_URL || "/");
  if (base === "/") {
    return "/";
  }
  return base.endsWith("/") ? base.slice(0, -1) : base;
}

function registerPwaServiceWorker() {
  if (!import.meta.env.PROD) {
    return;
  }
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }

  const baseUrl = String(import.meta.env.BASE_URL || "/");
  const swUrl = `${baseUrl}sw.js`;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register(swUrl, { scope: baseUrl }).catch(() => {
      // Silent fail: app remains fully functional without offline mode.
    });
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter basename={routerBaseFromVite()}>
      <App />
    </BrowserRouter>
  </QueryClientProvider>
);

registerPwaServiceWorker();
