import clsx from "clsx";
import { NavLink } from "react-router-dom";

const navItems = [
  { to: "/", label: "Home" },
  { to: "/library", label: "Library" },
  { to: "/search", label: "Search" },
  { to: "/settings", label: "Settings" }
];

function Sidebar() {
  return (
    <aside className="border-b border-slate-800 bg-panel/80 px-4 py-5 lg:min-h-screen lg:border-b-0 lg:border-r lg:px-5 lg:py-7">
      <div className="mb-6 flex items-center gap-3 lg:mb-8">
        <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-accent to-cyan-300" />
        <div>
          <h1 className="text-xl font-bold tracking-tight">SumanCND</h1>
          <p className="text-xs text-slate-400">Telegram Media Server</p>
        </div>
      </div>

      <nav className="grid grid-cols-2 gap-2 lg:grid-cols-1">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              clsx(
                "rounded-lg px-3 py-2 text-sm font-medium transition",
                isActive
                  ? "bg-accent text-slate-950"
                  : "bg-panelAlt text-slate-200 hover:border hover:border-accent/50"
              )
            }
          >
            {item.label}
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

