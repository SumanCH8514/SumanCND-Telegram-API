import clsx from "clsx";
import { NavLink } from "react-router-dom";
import {
  AnimeIcon,
  HomeIcon,
  LibraryIcon,
  MovieIcon,
  SearchIcon,
  SettingsIcon,
  TvIcon
} from "./Icons";

const navItems = [
  { to: "/", label: "Home", Icon: HomeIcon },
  { to: "/library", label: "Library", Icon: LibraryIcon },
  { to: "/search", label: "Search", Icon: SearchIcon },
  { to: "/movies", label: "Movies", Icon: MovieIcon },
  { to: "/tv-series", label: "TV Series", Icon: TvIcon },
  { to: "/anime", label: "Anime", Icon: AnimeIcon },
  { to: "/settings", label: "Settings", Icon: SettingsIcon }
];

function Sidebar() {
  const logoSrc = `${import.meta.env.BASE_URL}SumanCND-logo.png`;

  return (
    <aside className="relative z-30 border-b border-slate-800 bg-panel/95 px-3 py-3 backdrop-blur-md lg:sticky lg:top-0 lg:min-h-screen lg:border-b-0 lg:border-r lg:bg-panel/80 lg:px-5 lg:py-7 lg:backdrop-blur-0">
      <div className="mb-3 flex items-center justify-between gap-3 lg:mb-8 lg:justify-start">
        <div className="relative h-10 w-[170px] overflow-hidden rounded-md border border-accent/35 bg-slate-950/80 shadow-[0_0_20px_rgba(0,214,255,0.18)] sm:h-11 sm:w-[190px] lg:h-12 lg:w-[220px]">
          <img
            src={logoSrc}
            alt="SumanCND"
            className="absolute inset-0 h-full w-full object-contain scale-[4.8] sm:scale-[4.6] lg:scale-[4.2]"
          />
        </div>
        <p className="hidden text-xs text-slate-400 lg:block">Telegram Media Server</p>
      </div>

      <nav className="flex gap-2 overflow-x-auto pb-1 lg:grid lg:grid-cols-1 lg:overflow-visible lg:pb-0">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              clsx(
                "shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition lg:px-3",
                isActive
                  ? "bg-accent text-slate-950"
                  : "bg-panelAlt text-slate-200 hover:border hover:border-accent/50"
              )
            }
          >
            <span className="inline-flex items-center gap-2">
              <item.Icon className="h-4 w-4" />
              {item.label}
            </span>
          </NavLink>
        ))}
      </nav>

      <p className="mt-6 hidden text-xs text-slate-500 lg:block">
        Private by design. No analytics, no cloud sync, no tracking.
      </p>
    </aside>
  );
}

export default Sidebar;

