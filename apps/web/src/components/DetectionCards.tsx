import clsx from "clsx";

import type { DetectionMessage } from "@/lib/protocol";

type Props = {
  detection: DetectionMessage | null;
};

const labelMap: Record<string, string> = {
  vehicle: "Vehicle",
  motorcycle: "Motorcycle",
  truck: "Truck",
  rotorcraft: "Rotorcraft",
  alarm: "Siren / Alarm",
  footsteps: "Footsteps",
  shouting: "Shouting",
  construction: "Construction",
  gunshot: "Gunshot",
  "unknown-anomaly": "Unknown Anomaly",
};

const subtypeMap: Record<string, string> = {
  "drone-like": "Drone-like",
  "helo-like": "Helo-like",
};

function formatBearing(deg: number | null): string {
  if (deg == null) return "—";
  const side = deg < -3 ? "L" : deg > 3 ? "R" : "C";
  return `${Math.abs(deg).toFixed(0)}° ${side}`;
}

function formatRange(range: number | null, rangeClass: string): string {
  if (range == null) return "—";
  const value = range >= 1000 ? `${(range / 1000).toFixed(1)}km` : `${range.toFixed(0)}m`;
  return rangeClass ? `${value} ${rangeClass}` : value;
}

export function DetectionCards({ detection }: Props) {
  if (!detection) {
    return (
      <div className="flex h-full items-center justify-center text-[11px] uppercase tracking-[0.14em] text-eko-text-muted">
        Awaiting signal
      </div>
    );
  }

  const snrDb = detection.rms_db - detection.noise_floor_db;
  const active = detection.top_confidence >= 0.2 && snrDb > 6;
  const topScores = detection.scores.slice(0, 4);

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-2">
      <div
        className={clsx(
          "rounded-[2px] border bg-eko-raised p-3",
          active ? "border-eko-accent/40" : "border-eko-border",
        )}
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">
            Primary contact
          </span>
          <span className="flex items-center gap-1.5">
            {detection.locked && active ? (
              <span className="mono rounded-[2px] border border-eko-accent/50 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.1em] text-eko-accent">
                Lock
              </span>
            ) : null}
            {active && detection.subtype ? (
              <span className="mono rounded-[2px] border border-eko-amber/50 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.1em] text-eko-amber">
                {subtypeMap[detection.subtype] ?? detection.subtype}
              </span>
            ) : null}
            {detection.rotor_score > 0.35 && !detection.subtype ? (
              <span className="mono rounded-[2px] border border-eko-amber/50 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.1em] text-eko-amber">
                Rotor harmonics
              </span>
            ) : null}
          </span>
        </div>
        <div className="mt-2 flex items-end justify-between">
          <div className={clsx("text-xl font-medium", active ? "text-eko-text" : "text-eko-text-muted")}>
            {active ? (labelMap[detection.top_label] ?? detection.top_label) : "No contact"}
          </div>
          <div className={clsx("mono text-3xl", active ? "text-eko-accent" : "text-eko-text-muted")}>
            {active ? `${(detection.top_confidence * 100).toFixed(0)}%` : "—"}
          </div>
        </div>

        <div className="mono mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
          <Readout label="BRG" value={formatBearing(detection.bearing_deg)} />
          <Readout label="RNG" value={formatRange(detection.range_m, detection.range_class)} />
          <Readout label="SNR" value={`${snrDb.toFixed(1)} dB`} />
          <Readout label="LVL" value={`${detection.rms_db.toFixed(1)} dB`} />
        </div>
      </div>

      {topScores.map((score) => (
        <div key={score.label} className="rounded-[2px] border border-eko-border px-3 py-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-eko-text-secondary">{labelMap[score.label] ?? score.label}</span>
            <span className="mono text-eko-text">{(score.confidence * 100).toFixed(0)}%</span>
          </div>
          <div className="mt-2 h-1.5 bg-eko-bg">
            <div
              className={clsx(
                "meter-bar h-full",
                score.label === detection.top_label && active ? "bg-eko-accent" : "bg-eko-text-muted",
              )}
              style={{ width: `${Math.max(score.confidence * 100, 2)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 whitespace-nowrap border-b border-eko-border/60 pb-1">
      <span className="text-eko-text-muted">{label}</span>
      <span className="text-eko-text">{value}</span>
    </div>
  );
}
