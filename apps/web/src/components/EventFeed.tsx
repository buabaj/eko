import { Link } from "@tanstack/react-router";

import type { EventRecord } from "@/lib/protocol";

type Props = {
  events: EventRecord[];
  emptyText?: string;
};

function formatTime(timestamp: number) {
  return new Date(timestamp * 1000).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function EventFeed({ events, emptyText = "AWAITING SIGNAL — NO EVENTS IN WINDOW" }: Props) {
  if (!events.length) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[11px] uppercase tracking-[0.14em] text-eko-text-muted">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-auto">
      {events.map((event) => (
        <Link
          key={event.id}
          to="/events/$id"
          params={{ id: event.id }}
          className="event-enter event-flash border-b border-eko-border px-3 py-2 hover:bg-eko-raised"
        >
          <div className="flex items-center justify-between">
            <span className="mono text-[10px] text-eko-text-muted">{event.id}</span>
            <span className="mono text-[10px] text-eko-text-secondary">{formatTime(event.timestamp)}</span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-sm capitalize text-eko-text">{event.label.replace("-", " ")}</span>
            <span className="mono text-sm text-eko-accent">{(event.confidence * 100).toFixed(0)}%</span>
          </div>
          <div className="mono mt-1 text-[11px] text-eko-text-muted">
            {event.movement_state} · {event.duration.toFixed(1)}s · peak {event.peak_db.toFixed(1)} dB
            {event.metadata?.bearing_deg ? ` · brg ${event.metadata.bearing_deg}°` : ""}
            {event.metadata?.range_m ? ` · rng ${event.metadata.range_m}m` : ""}
          </div>
        </Link>
      ))}
    </div>
  );
}
