import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useMemo, useState } from "react";

import { EventFeed } from "@/components/EventFeed";
import { getEvents } from "@/lib/api";
import type { EventRecord } from "@/lib/protocol";

export const Route = createFileRoute("/_console/timeline")({
  component: TimelinePage,
});

function exportCsv(events: EventRecord[]) {
  const header = "id,timestamp_iso,label,confidence,duration_s,peak_db,movement_state,bearing_deg,range_m";
  const rows = events.map((event) =>
    [
      event.id,
      new Date(event.timestamp * 1000).toISOString(),
      event.label,
      event.confidence.toFixed(3),
      event.duration.toFixed(1),
      event.peak_db.toFixed(1),
      event.movement_state,
      event.metadata?.bearing_deg ?? "",
      event.metadata?.range_m ?? "",
    ].join(","),
  );
  const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `eko-events-${new Date().toISOString().slice(0, 19)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function TimelinePage() {
  const [search, setSearch] = useState("");
  const [label, setLabel] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["events", search, label],
    queryFn: () =>
      getEvents({
        search: search || undefined,
        label: label ?? undefined,
        limit: 200,
      }),
    refetchInterval: 5000,
  });

  // Unfiltered counts for the distribution chips
  const allQuery = useQuery({
    queryKey: ["events", "all-counts"],
    queryFn: () => getEvents({ limit: 500 }),
    refetchInterval: 10000,
  });

  const events = useMemo(() => query.data?.events ?? [], [query.data]);

  const distribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of allQuery.data?.events ?? []) {
      counts.set(event.label, (counts.get(event.label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [allQuery.data]);

  return (
    <div className="panel flex h-full min-h-[calc(100vh-4.5rem)] flex-col">
      <div className="panel-header">
        <span>Event timeline</span>
        <span className="mono text-eko-text-secondary">{query.data?.total ?? 0} records</span>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-b border-eko-border p-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search events ( / )"
          className="min-w-[220px] flex-1 rounded-[2px] border border-eko-border bg-eko-bg px-3 py-2 text-sm text-eko-text outline-none placeholder:text-eko-text-muted focus:border-eko-accent"
        />
        <button
          type="button"
          onClick={() => exportCsv(events)}
          disabled={!events.length}
          className="mono flex items-center gap-2 rounded-[2px] border border-eko-border px-3 py-2 text-[11px] uppercase tracking-[0.12em] text-eko-text-secondary transition-colors hover:border-eko-accent hover:text-eko-accent disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      </div>

      {distribution.length ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-eko-border px-3 py-2.5">
          <span className="mono text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">
            Distribution
          </span>
          {distribution.map(([cls, count]) => {
            const active = label === cls;
            return (
              <button
                key={cls}
                type="button"
                onClick={() => setLabel(active ? null : cls)}
                className={`mono rounded-[2px] border px-2 py-1 text-[10px] uppercase tracking-[0.1em] transition-colors ${
                  active
                    ? "border-eko-accent bg-eko-accent/10 text-eko-accent"
                    : "border-eko-border text-eko-text-secondary hover:border-eko-text-muted"
                }`}
              >
                {cls} <span className={active ? "" : "text-eko-text"}>{count}</span>
              </button>
            );
          })}
          {label ? (
            <button
              type="button"
              onClick={() => setLabel(null)}
              className="mono text-[10px] uppercase tracking-[0.1em] text-eko-text-muted underline-offset-2 hover:text-eko-text hover:underline"
            >
              Clear filter
            </button>
          ) : null}
        </div>
      ) : null}

      <EventFeed events={events} emptyText="NO EVENTS RECORDED — START CAPTURE IN SENSOR SETUP" />
    </div>
  );
}
