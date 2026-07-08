import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Crosshair, Move3d, Radar, ShieldAlert, Waves } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { classColor, drawClassGlyph, drawLockBrackets } from "@/lib/glyphs";
import { useLive } from "@/lib/live";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

/** Radar scope + drifting waveform interference, drawn live. No images. */
function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Classified contacts drifting across the scope, like the live ops view
    const contacts = [
      { label: "rotorcraft", tag: "DRONE", subtype: "drone-like", angle: -1.1, radius: 0.42, drift: 0.35, period: 9000, locked: true },
      { label: "rotorcraft", tag: "HELO", subtype: "helo-like", angle: 0.6, radius: 0.72, drift: 0.22, period: 13000, locked: false },
      { label: "alarm", tag: "SIREN", subtype: "", angle: 2.4, radius: 0.55, drift: 0.28, period: 11000, locked: false },
      { label: "vehicle", tag: "VEHICLE", subtype: "", angle: 3.6, radius: 0.82, drift: 0.18, period: 15000, locked: false },
    ];

    let raf = 0;
    const render = (t: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(38, 40, 44, 0.5)";
      ctx.lineWidth = 1;
      for (let x = 0.5; x < w; x += 72) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0.5; y < h; y += 72) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Radar scope, anchored right of center
      const cx = w * 0.74;
      const cy = h * 0.5;
      const maxRadius = Math.min(w * 0.3, h * 0.42);

      for (let i = 1; i <= 4; i += 1) {
        ctx.beginPath();
        ctx.strokeStyle = `rgba(74, 222, 128, ${0.05 + i * 0.015})`;
        ctx.arc(cx, cy, (maxRadius / 4) * i, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let deg = 0; deg < 360; deg += 30) {
        const angle = (deg * Math.PI) / 180;
        ctx.beginPath();
        ctx.strokeStyle = "rgba(74, 222, 128, 0.06)";
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * maxRadius, cy + Math.sin(angle) * maxRadius);
        ctx.stroke();
      }

      // Rotating sweep with trailing gradient wedge
      const sweep = (t * 0.0009) % (Math.PI * 2);
      for (let i = 0; i < 24; i += 1) {
        const trail = sweep - i * 0.035;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(74, 222, 128, ${0.20 * (1 - i / 24)})`;
        ctx.lineWidth = 1.4;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(trail) * maxRadius, cy + Math.sin(trail) * maxRadius);
        ctx.stroke();
      }

      // Classified contacts light up when the sweep passes
      for (const contact of contacts) {
        const drift = contact.angle + Math.sin(t / contact.period) * contact.drift;
        const radius = contact.radius * maxRadius;
        const x = cx + Math.cos(drift) * radius;
        const y = cy + Math.sin(drift) * radius;
        let delta = (sweep - drift) % (Math.PI * 2);
        if (delta < 0) delta += Math.PI * 2;
        const glow = Math.max(0, 1 - delta / 1.9);
        const rgb = classColor(contact.label);
        const alpha = 0.25 + glow * 0.75;

        // Movement tail tracing the drift path backwards in time
        for (let i = 1; i <= 14; i++) {
          const past = contact.angle + Math.sin((t - i * 420) / contact.period) * contact.drift;
          const [txp, typ] = [cx + Math.cos(past) * radius, cy + Math.sin(past) * radius];
          ctx.beginPath();
          ctx.fillStyle = `rgba(${rgb}, ${alpha * 0.3 * (1 - i / 14)})`;
          ctx.arc(txp, typ, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }

        drawClassGlyph(ctx, contact.label, x, y, 8, rgb, alpha, contact.subtype);
        if (contact.locked) {
          const pulse = 0.65 + 0.35 * Math.sin(t * 0.004);
          drawLockBrackets(ctx, x, y, 14, rgb, alpha * pulse);
        }
        if (glow > 0.25) {
          ctx.font = "9px 'JetBrains Mono', monospace";
          ctx.fillStyle = `rgba(232, 234, 237, ${glow * 0.8})`;
          ctx.textAlign = "left";
          const tag = contact.locked ? "LOCK " : "";
          ctx.fillText(`${tag}${contact.tag}`, x + 18, y + 3);
        }
        if (glow > 0.55) {
          ctx.beginPath();
          ctx.strokeStyle = `rgba(${rgb}, ${glow * 0.35})`;
          ctx.arc(x, y, 14, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Waveform interference across the lower third
      const waves = [
        { amp: 26, freq: 0.007, speed: 0.00018, alpha: 0.3, phase: 0 },
        { amp: 42, freq: 0.004, speed: 0.00011, alpha: 0.14, phase: 2.1 },
        { amp: 16, freq: 0.012, speed: 0.00028, alpha: 0.09, phase: 4.4 },
      ];
      for (const wave of waves) {
        ctx.beginPath();
        ctx.strokeStyle = `rgba(74, 222, 128, ${wave.alpha})`;
        ctx.lineWidth = 1.2;
        for (let x = 0; x <= w; x += 2) {
          const envelope = Math.sin((x / w) * Math.PI);
          const y =
            h * 0.86 + Math.sin(x * wave.freq + t * wave.speed + wave.phase) * wave.amp * envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

const TICKER_LINES = [
  "SIG 14:02:11Z CONTACT vehicle CONF 0.87 BRG 042L RNG 34M STATE approaching",
  "DSP mel=64 fft=1024 hop=256 window=1.0s latency=8.2ms nominal",
  "SIG 14:02:19Z CONTACT siren CONF 0.93 RNG 210M FAR state=receding",
  "INF onnx yamnet 521-class map->10 inference=41ms cpu",
  "SPA gcc-phat tau=-0.11ms ild=+4.2dB fused BRG 037L conf 0.71",
  "SIG 14:03:02Z ROTOR-BAND comb f0=186Hz h=7 whine=5.1kHz drone-watch",
  "TRK EVT-0042 merged 3 windows dur 8.4s peak -12.1dB closed",
  "SYS ring-buffer 30s @16kHz stereo native 48kHz drop=0 frames",
];

function TelemetryTicker() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setIndex((i) => (i + 1) % TICKER_LINES.length), 2600);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="mono flex h-9 items-center gap-3 overflow-hidden border-t border-eko-border px-6 text-[10px] tracking-[0.08em] text-eko-text-muted md:px-16">
      <span className="flex items-center gap-1.5 text-eko-accent">
        <span className="inline-flex h-1.5 w-1.5 rounded-full bg-eko-accent live-pulse" />
        TELEMETRY
      </span>
      <span key={index} className="event-enter truncate text-eko-text-secondary">
        {TICKER_LINES[index]}
      </span>
    </div>
  );
}

const capabilities = [
  {
    number: "01",
    icon: ShieldAlert,
    title: "Acoustic threat detection",
    body: "A 521-class neural network distilled to 10 operational classes. Vehicles, rotorcraft, sirens, gunfire, construction, and unknown acoustic anomalies — classified continuously, twice per second.",
  },
  {
    number: "02",
    icon: Radar,
    title: "Drone early warning",
    body: "Cepstral rotor-band analysis hunts harmonic combs and motor whine, tagging rotorcraft contacts as drone-like or helo-like from DSP evidence the neural net can't hear.",
  },
  {
    number: "03",
    icon: Crosshair,
    title: "Bearing and range",
    body: "GCC-PHAT time-difference and interaural level cues resolve direction from a stereo pair. Class-informed inverse-square propagation estimates contact range.",
  },
  {
    number: "04",
    icon: Move3d,
    title: "Movement intelligence",
    body: "Intensity-slope reasoning over event lifetimes: approaching, passing, receding, stationary. Every contact tracked, merged, timed, and stored with replayable evidence.",
  },
];

function LandingPage() {
  const live = useLive();

  return (
    <div className="min-h-full bg-eko-bg text-eko-text">
      <div className="relative flex min-h-screen flex-col overflow-hidden">
        <HeroCanvas />

        <header className="relative z-10 flex h-14 items-center justify-between border-b border-eko-border px-6 md:px-16">
          <div className="flex items-center gap-3">
            <Waves className="h-4 w-4 text-eko-accent" />
            <span className="text-sm font-semibold tracking-[0.24em]">EKO</span>
            <span className="mono hidden text-[10px] uppercase tracking-[0.18em] text-eko-text-muted md:inline">
              // Passive acoustic intelligence
            </span>
          </div>
          <div className="flex items-center gap-6">
            <span className="mono flex items-center gap-2 text-[11px] text-eko-text-secondary">
              <span
                className={`inline-flex h-2 w-2 rounded-full ${
                  live.connected ? "bg-eko-accent live-pulse" : "bg-eko-text-muted"
                }`}
              />
              {live.connected ? "SYSTEM ONLINE" : "SYSTEM OFFLINE"}
            </span>
            <Link
              to="/ops"
              className="rounded-[2px] border border-eko-border px-4 py-1.5 text-[11px] uppercase tracking-[0.14em] text-eko-text-secondary transition-colors hover:border-eko-accent hover:text-eko-accent"
            >
              Open console
            </Link>
          </div>
        </header>

        <main className="relative z-10 flex flex-1 flex-col justify-center px-6 py-20 md:px-16">
          <div className="max-w-2xl">
            <div className="mono flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-eko-text-muted">
              <span className="inline-block h-px w-8 bg-eko-accent" />
              Sensing layer EKO-01 · Edge deployed
            </div>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.05] tracking-tight md:text-7xl">
              Every threat
              <br />
              has a sound.
              <br />
              <span className="text-eko-accent">EKO hears it first.</span>
            </h1>
            <p className="mt-8 max-w-xl text-base leading-relaxed text-eko-text-secondary">
              A passive sensing layer that turns raw sound into situational awareness. EKO
              classifies drones, vehicles, and gunfire, resolves bearing and range from a single
              stereo pair, and locks onto moving contacts — in real time, at the edge, on
              commodity hardware.
            </p>
            <p className="mono mt-5 max-w-xl text-[12px] uppercase leading-relaxed tracking-[0.12em] text-eko-text-muted">
              Fully passive — no emissions, no signal to jam, nothing to detect.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                to="/ops"
                className="group flex items-center gap-2 rounded-[2px] border border-eko-accent bg-eko-accent/10 px-6 py-3 text-sm uppercase tracking-[0.14em] text-eko-accent transition-colors hover:bg-eko-accent/20"
              >
                Open console
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                to="/setup"
                className="rounded-[2px] border border-eko-border px-6 py-3 text-sm uppercase tracking-[0.14em] text-eko-text-secondary transition-colors hover:border-eko-text-muted hover:text-eko-text"
              >
                Configure sensor
              </Link>
            </div>
          </div>
        </main>

        <TelemetryTicker />

        <div className="relative z-10 border-t border-eko-border">
          <div className="mono grid grid-cols-2 divide-x divide-eko-border text-center text-[11px] uppercase tracking-[0.16em] text-eko-text-muted md:grid-cols-5">
            {[
              ["10", "Threat classes"],
              ["±90°", "Bearing resolve"],
              ["2 km", "Range envelope"],
              ["0.5 s", "Analysis hop"],
              ["<60 ms", "Window latency"],
            ].map(([value, label]) => (
              <div key={label} className="px-4 py-5">
                <div className="text-lg text-eko-text">{value}</div>
                <div className="mt-1">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <section className="border-t border-eko-border px-6 py-24 md:px-16">
        <div className="flex items-end justify-between">
          <div>
            <div className="mono text-[11px] uppercase tracking-[0.2em] text-eko-text-muted">
              Capabilities
            </div>
            <h2 className="mt-3 max-w-lg text-2xl font-semibold tracking-tight md:text-3xl">
              Four systems. One sensing layer.
            </h2>
          </div>
          <span className="mono hidden text-[10px] uppercase tracking-[0.16em] text-eko-text-muted md:block">
            SIG / INF / SPA / TRK
          </span>
        </div>
        <div className="mt-10 grid grid-cols-1 gap-px overflow-hidden border border-eko-border bg-eko-border md:grid-cols-2">
          {capabilities.map((capability) => {
            const Icon = capability.icon;
            return (
              <div
                key={capability.number}
                className="group relative bg-eko-panel p-8 transition-colors hover:bg-eko-raised"
              >
                <div className="absolute left-0 top-0 h-full w-0.5 bg-eko-accent opacity-0 transition-opacity group-hover:opacity-100" />
                <div className="flex items-start justify-between">
                  <Icon className="h-5 w-5 text-eko-accent" />
                  <span className="mono text-[11px] text-eko-text-muted">{capability.number}</span>
                </div>
                <h3 className="mt-5 text-base font-medium text-eko-text">{capability.title}</h3>
                <p className="mt-3 max-w-md text-[13px] leading-relaxed text-eko-text-secondary">
                  {capability.body}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-t border-eko-border px-6 py-16 md:px-16">
        <div className="mono text-[11px] uppercase tracking-[0.2em] text-eko-text-muted">
          Processing chain
        </div>
        <div className="mono mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] uppercase tracking-[0.1em] text-eko-text-secondary">
          {[
            "Stereo ingest",
            "Ring buffer",
            "DSP + cepstrum",
            "ONNX inference",
            "Bearing / range",
            "Event tracker",
            "Console",
          ].map((stage, index, arr) => (
            <span key={stage} className="flex items-center gap-3">
              <span className="rounded-[2px] border border-eko-border px-3 py-1.5 transition-colors hover:border-eko-accent/50 hover:text-eko-text">
                {stage}
              </span>
              {index < arr.length - 1 ? <span className="text-eko-text-muted">→</span> : null}
            </span>
          ))}
        </div>
      </section>

      <section className="border-t border-eko-border px-6 py-20 md:px-16">
        <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">
              Plug in. <span className="text-eko-accent">Start listening.</span>
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-eko-text-secondary">
              A Zoom H5 and a laptop is a sensing node. EKO auto-detects external recorders and
              begins classifying within seconds.
            </p>
          </div>
          <Link
            to="/setup"
            className="group flex items-center gap-2 rounded-[2px] border border-eko-accent bg-eko-accent/10 px-6 py-3 text-sm uppercase tracking-[0.14em] text-eko-accent transition-colors hover:bg-eko-accent/20"
          >
            Deploy sensor
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-eko-border px-6 py-8 md:px-16">
        <p className="mono max-w-2xl text-[11px] leading-relaxed uppercase tracking-[0.12em] text-eko-text-muted">
          EKO explores passive acoustic sensing for environmental awareness, infrastructure
          monitoring, and perimeter safety on commodity hardware.
        </p>
      </footer>
    </div>
  );
}
