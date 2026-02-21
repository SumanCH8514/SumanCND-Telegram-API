import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Sidebar from "./components/Sidebar";

const HomePage = lazy(() => import("./pages/HomePage"));
const LibraryPage = lazy(() => import("./pages/LibraryPage"));
const WatchPage = lazy(() => import("./pages/WatchPage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const CatalogPage = lazy(() => import("./pages/CatalogPage"));

function App() {
  return (
    <div className="min-h-screen bg-canvas bg-mesh-gradient text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col lg:grid lg:grid-cols-[292px_1fr]">
        <Sidebar />
        <main className="flex-1 px-3 pb-4 pt-3 sm:px-4 sm:pb-6 sm:pt-4 md:px-6 md:pb-8 md:pt-5 lg:p-8">
          <Suspense fallback={<div className="rounded-xl bg-panel p-8 text-slate-300">Loading...</div>}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/library" element={<LibraryPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/movies" element={<CatalogPage mode="movies" />} />
              <Route path="/tv-series" element={<CatalogPage mode="tv" />} />
              <Route path="/anime" element={<CatalogPage mode="anime" />} />
              <Route path="/watch/:chatId/:messageId" element={<WatchPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default App;
