import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { eventAudioUrl, eventSpectrogramUrl, getEvent } from "@/lib/api";

export const Route = createFileRoute("/_console/events/$id")({
  component: EventDetailPage,
});

function EventDetailPage() {
  const { id } = Route.useParams();
  const { data: event, isLoading } = useQuery({
    queryKey: ["event", id],
    queryFn: () => getEvent(id),
  });

  const confidenceSeries = useMemo(() => {
    const raw = event?.metadata?.confidence_series;
    if (!raw) return [];
    return raw.split(",").map((value, index) => ({
      t: index,
      confidence: Number(value) * 100,
    }));
  }, [event]);

  if (isLoading || !event) {
    return (
      <div className="panel flex h-full min-h-[calc(100vh-4.5rem)] items-center justify-center text-[11px] uppercase tracking-[0.14em] text-eko-text-muted">
        Loading event record
      </div>
    );
  }

  return (
    <div className="grid min-h-[calc(100vh-4.5rem)] grid-cols-12 gap-3">
      <section className="panel col-span-8">
        <div className="panel-header">
          <span>{event.id}</span>
          <Link to="/timeline" className="text-eko-text-secondary hover:text-eko-accent">
            Back to timeline
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 p-3">
          <div className="rounded-[2px] border border-eko-border bg-eko-raised p-3">
            <div className="text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">Label</div>
            <div className="mt-2 text-xl capitalize">{event.label.replace("-", " ")}</div>
          </div>
          <div className="rounded-[2px] border border-eko-border bg-eko-raised p-3">
            <div className="text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">Confidence</div>
            <div className="mono mt-2 text-xl text-eko-accent">{(event.confidence * 100).toFixed(0)}%</div>
          </div>
          <div className="rounded-[2px] border border-eko-border bg-eko-raised p-3">
            <div className="text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">Movement</div>
            <div className="mono mt-2 text-sm">{event.movement_state}</div>
          </div>
          <div className="rounded-[2px] border border-eko-border bg-eko-raised p-3">
            <div className="text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">Duration</div>
            <div className="mono mt-2 text-sm">{event.duration.toFixed(1)}s · peak {event.peak_db.toFixed(1)} dB</div>
          </div>
        </div>

        <div className="border-t border-eko-border p-3">
          <div className="text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">Snippet replay</div>
          <audio controls className="mt-3 w-full" src={eventAudioUrl(event.id)} />
        </div>
      </section>

      <section className="panel col-span-4">
        <div className="panel-header">
          <span>Spectrogram</span>
          <span className="mono text-eko-text-secondary">{event.model_name}</span>
        </div>
        <div className="p-3">
          <img
            src={eventSpectrogramUrl(event.id)}
            alt="Event spectrogram"
            className="w-full rounded-[2px] border border-eko-border bg-eko-bg"
          />
        </div>
      </section>

      <section className="panel col-span-12">
        <div className="panel-header">
          <span>Confidence over time</span>
        </div>
        <div className="h-64 p-3">
          {confidenceSeries.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={confidenceSeries}>
                <CartesianGrid stroke="#26282C" vertical={false} />
                <XAxis dataKey="t" stroke="#5C6167" tick={{ fill: "#9BA1A8", fontSize: 11 }} />
                <YAxis domain={[0, 100]} stroke="#5C6167" tick={{ fill: "#9BA1A8", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: "#111214",
                    border: "1px solid #26282C",
                    borderRadius: 2,
                    color: "#E8EAED",
                    fontFamily: "JetBrains Mono",
                  }}
                />
                <Line type="monotone" dataKey="confidence" stroke="#4ADE80" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-[11px] uppercase tracking-[0.14em] text-eko-text-muted">
              No confidence series captured
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
