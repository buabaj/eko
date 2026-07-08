import clsx from "clsx";
import { Activity, Clock3, Radio, Settings2, Waves } from "lucide-react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";

import { useLive } from "@/lib/live";

const nav = [
  { to: "/ops", label: "Live Ops", icon: Activity },
  { to: "/timeline", label: "Timeline", icon: Clock3 },
  { to: "/setup", label: "Sensor", icon: Settings2 },
] as const;

function formatClock(date: Date) {
  return {
    utc: date.toISOString().slice(11, 19),
    local: date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
  };
}

export function AppShell() {
  const live = useLive();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const clocks = formatClock(new Date());

  return (
    <div className="flex h-full flex-col bg-eko-bg text-eko-text">
      <header className="flex h-11 items-center justify-between border-b border-eko-border px-4">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2">
            <Waves className="h-4 w-4 text-eko-accent" />
            <span className="text-sm font-semibold tracking-[0.2em]">EKO</span>
          </Link>
          <span className="text-[10px] uppercase tracking-[0.16em] text-eko-text-muted">
            Passive Acoustic Intelligence
          </span>
        </div>
        <div className="flex items-center gap-6 text-[11px] text-eko-text-secondary mono">
          <span>UTC {clocks.utc}</span>
          <span>LOCAL {clocks.local}</span>
          <span>WS {live.latencyMs}ms</span>
          <span className="flex items-center gap-2">
            <span
              className={clsx(
                "inline-flex h-2 w-2 rounded-full",
                live.connected ? "bg-eko-accent live-pulse" : "bg-eko-text-muted",
              )}
            />
            {live.connected ? "LINKED" : "DISCONNECTED"}
          </span>
          <span className="flex items-center gap-2">
            <Radio className="h-3.5 w-3.5" />
            {live.sensor?.streaming ? "STREAMING" : "STANDBY"}
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-16 flex-col items-center gap-2 border-r border-eko-border py-4">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={clsx(
                  "flex w-12 flex-col items-center gap-1 rounded-[2px] px-1 py-2 text-[9px] uppercase tracking-[0.12em]",
                  active
                    ? "bg-eko-raised text-eko-accent"
                    : "text-eko-text-muted hover:bg-eko-panel hover:text-eko-text-secondary",
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <main className="min-h-0 flex-1 overflow-auto p-3">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
