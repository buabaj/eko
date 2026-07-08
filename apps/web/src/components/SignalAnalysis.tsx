import { useRef } from "react";

import type { DetectionMessage } from "@/lib/protocol";

type Props = {
  detection: DetectionMessage | null;
  latencyMs: number;
};

const BANDS: Array<{ key: string; label: string; range: string }> = [
  { key: "low", label: "LOW", range: "20–250 Hz" },
  { key: "rotor", label: "ROTOR", range: "120–500 Hz" },
  { key: "mid", label: "MID", range: "250 Hz–2 kHz" },
  { key: "high", label: "HIGH", range: "2–8 kHz" },
];

const DB_MIN = -70;
const DB_MAX = 0;

function meterPercent(db: number): number {
  return Math.max(0, Math.min(100, ((db - DB_MIN) / (DB_MAX - DB_MIN)) * 100));
}

function snrGrade(snr: number): { label: string; tone: string } {
  if (snr >= 18) return { label: "STRONG", tone: "text-eko-accent" };
  if (snr >= 10) return { label: "MODERATE", tone: "text-eko-accent" };
  if (snr >= 5) return { label: "WEAK", tone: "text-eko-amber" };
  return { label: "AT FLOOR", tone: "text-eko-text-muted" };
}

export function SignalAnalysis({ detection, latencyMs }: Props) {
  const bands = detection?.band_energy ?? {};
  const timings = detection?.timings_ms ?? {};
  const totalMs = Object.values(timings).reduce((sum, v) => sum + v, 0);

  const snr = detection ? detection.rms_db - detection.noise_floor_db : 0;
  const grade = snrGrade(snr);

  // Peak-hold markers: decay ~1.2 dB per update so transients stay readable
  const peaksRef = useRef<Record<string, number>>({});
  if (detection) {
    for (const band of BANDS) {
      const value = bands[band.key] ?? DB_MIN;
      const prev = peaksRef.current[band.key] ?? DB_MIN;
      peaksRef.current[band.key] = Math.max(value, prev - 1.2);
    }
  }

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="mono flex items-baseline justify-between gap-2 whitespace-nowrap border-b border-eko-border pb-1.5 text-[11px]">
        <span className="uppercase tracking-[0.14em] text-eko-text-muted">SNR</span>
        <span className="flex items-baseline gap-2">
          <span className={`text-base leading-none ${grade.tone}`}>
            {detection ? `${snr.toFixed(1)} dB` : "—"}
          </span>
          <span className={`text-[9px] tracking-[0.1em] ${grade.tone}`}>
            {detection ? grade.label : ""}
          </span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {BANDS.map((band) => {
          const value = bands[band.key] ?? DB_MIN;
          const peak = peaksRef.current[band.key] ?? DB_MIN;
          return (
            <div key={band.key}>
              <div className="mono flex items-center justify-between gap-2 whitespace-nowrap text-[10px]">
                <span className="truncate text-eko-text-secondary">
                  {band.label}{" "}
                  <span className="hidden text-eko-text-muted xl:inline">{band.range}</span>
                </span>
                <span className="text-eko-text">{value.toFixed(1)}</span>
              </div>
              <div className="relative mt-0.5 h-1 bg-eko-bg">
                <div
                  className="meter-bar h-full bg-eko-accent/70"
                  style={{ width: `${meterPercent(value)}%` }}
                />
                <div
                  className="absolute top-0 h-full w-px bg-eko-text-secondary"
                  style={{ left: `${meterPercent(peak)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        <ScoreMeter
          label="Rotor"
          value={(detection?.rotor_score ?? 0) * 100}
          active={(detection?.rotor_score ?? 0) > 0.35}
          tone="amber"
        />
        <ScoreMeter
          label="Wind"
          value={(detection?.wind_score ?? 0) * 100}
          active={(detection?.wind_score ?? 0) > 0.4}
          tone="muted"
          badge={detection?.wind_filtered ? "HPF" : undefined}
        />
      </div>

      <div className="mono flex items-center justify-between gap-2 border-t border-eko-border pt-1.5 text-[9px] whitespace-nowrap">
        <LatencyStat label="DSP" value={timings.dsp ?? 0} />
        <LatencyStat label="INF" value={timings.inference ?? 0} />
        <LatencyStat label="TOTAL" value={totalMs} strong />
        <LatencyStat label="WS" value={latencyMs} />
      </div>
    </div>
  );
}

function ScoreMeter({
  label,
  value,
  active,
  tone,
  badge,
}: {
  label: string;
  value: number;
  active: boolean;
  tone: "amber" | "muted";
  badge?: string;
}) {
  const barClass = tone === "amber" ? "bg-eko-amber/80" : "bg-eko-text-secondary/70";
  const textClass = active
    ? tone === "amber"
      ? "text-eko-amber"
      : "text-eko-amber"
    : "text-eko-text";

  return (
    <div>
      <div className="mono flex items-center justify-between gap-2 whitespace-nowrap text-[10px]">
        <span className="flex min-w-0 items-center gap-1 truncate uppercase tracking-[0.1em] text-eko-text-secondary">
          {label}
          {badge ? (
            <span className="rounded-[2px] border border-eko-accent/50 px-1 py-px text-[8px] tracking-[0.08em] text-eko-accent">
              {badge}
            </span>
          ) : null}
        </span>
        <span className={textClass}>{value.toFixed(0)}%</span>
      </div>
      <div className="mt-0.5 h-1 bg-eko-bg">
        <div className={`meter-bar h-full ${barClass}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function LatencyStat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <span className={`min-w-0 truncate ${strong ? "text-eko-accent" : "text-eko-text"}`}>
      <span className="text-eko-text-muted">{label}</span> {value.toFixed(1)}ms
    </span>
  );
}
