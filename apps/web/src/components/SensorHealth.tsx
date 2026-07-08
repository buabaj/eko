import type { SensorStatusMessage } from "@/lib/protocol";

type Props = {
  sensor: SensorStatusMessage | null;
};

export function SensorHealth({ sensor }: Props) {
  const level = sensor?.level_db ?? -60;
  const meter = Math.max(0, Math.min(100, ((level + 60) / 60) * 100));

  return (
    <div className="grid grid-cols-4 gap-3 p-3 text-[11px]">
      <Metric label="Device" value={sensor?.device_name || "—"} />
      <Metric
        label="Format"
        value={sensor ? `${sensor.sample_rate} Hz · ${sensor.channels === 1 ? "mono" : `${sensor.channels}ch`}` : "—"}
      />
      <Metric
        label="Input level"
        value={sensor ? `${sensor.level_db.toFixed(1)} dB` : "—"}
        extra={
          <div className="mt-2 h-1.5 bg-eko-bg">
            <div className="meter-bar h-full bg-eko-accent" style={{ width: `${meter}%` }} />
          </div>
        }
      />
      <Metric
        label="Status"
        value={sensor?.streaming ? "STREAMING" : "STANDBY"}
        tone={sensor?.clipping ? "warn" : sensor?.streaming ? "live" : "muted"}
        extra={
          sensor ? (
            <div className="mono mt-1 text-eko-text-muted">
              uptime {sensor.uptime_seconds.toFixed(0)}s
              {sensor.clipping ? " · CLIPPING" : ""}
            </div>
          ) : null
        }
      />
    </div>
  );
}

function Metric({
  label,
  value,
  extra,
  tone = "default",
}: {
  label: string;
  value: string;
  extra?: React.ReactNode;
  tone?: "default" | "live" | "warn" | "muted";
}) {
  const toneClass =
    tone === "live"
      ? "text-eko-accent"
      : tone === "warn"
        ? "text-eko-amber"
        : tone === "muted"
          ? "text-eko-text-muted"
          : "text-eko-text";

  return (
    <div className="rounded-[2px] border border-eko-border bg-eko-raised p-3">
      <div className="text-[10px] uppercase tracking-[0.14em] text-eko-text-muted">{label}</div>
      <div className={`mono mt-2 text-sm ${toneClass}`}>{value}</div>
      {extra}
    </div>
  );
}
