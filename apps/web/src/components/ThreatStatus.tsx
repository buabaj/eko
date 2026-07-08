import clsx from "clsx";
import { useEffect, useRef, useState } from "react";

import type { DetectionMessage, EventRecord } from "@/lib/protocol";

type Level = "NOMINAL" | "ELEVATED" | "ALERT";

const ALERT_CLASSES = new Set(["rotorcraft", "unknown-anomaly", "alarm", "shouting", "gunshot"]);
const HOLD_MS = 12000;

type Props = {
  detection: DetectionMessage | null;
  liveEvents: EventRecord[];
  sessionEventCount: number;
};

export function ThreatStatus({ detection, liveEvents, sessionEventCount }: Props) {
  const [level, setLevel] = useState<Level>("NOMINAL");
  const [reason, setReason] = useState("NO CONTACTS IN WINDOW");
  const lastAlert = useRef(0);
  const lastElevated = useRef(0);

  useEffect(() => {
    const now = Date.now();

    const alertEvent = liveEvents.find((event) => ALERT_CLASSES.has(event.label));
    const alertDetection =
      detection && ALERT_CLASSES.has(detection.top_label) && detection.top_confidence > 0.4;
    const rotor = detection && detection.rotor_score > 0.6;

    if (alertEvent || alertDetection || rotor) {
      lastAlert.current = now;
      if (alertEvent) setReason(`ACTIVE ${alertEvent.label.toUpperCase()} CONTACT ${alertEvent.id}`);
      else if (rotor) setReason("ROTOR-BAND HARMONIC ACTIVITY");
      else if (detection) setReason(`${detection.top_label.toUpperCase()} SIGNATURE DETECTED`);
    } else if (liveEvents.length > 0) {
      lastElevated.current = now;
      setReason(`${liveEvents.length} ACTIVE CONTACT${liveEvents.length > 1 ? "S" : ""} TRACKED`);
    } else if (detection && detection.top_confidence > 0.3) {
      lastElevated.current = now;
      setReason(`${detection.top_label.toUpperCase()} ACTIVITY`);
    }

    if (now - lastAlert.current < HOLD_MS) setLevel("ALERT");
    else if (now - lastElevated.current < HOLD_MS) setLevel("ELEVATED");
    else {
      setLevel("NOMINAL");
      setReason("NO CONTACTS IN WINDOW");
    }
  }, [detection, liveEvents]);

  const tone =
    level === "ALERT"
      ? "text-eko-red border-eko-red/50 bg-eko-red/5"
      : level === "ELEVATED"
        ? "text-eko-amber border-eko-amber/50 bg-eko-amber/5"
        : "text-eko-accent border-eko-accent/40";

  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2">
      <div className="flex items-center gap-3">
        <span
          className={clsx(
            "mono rounded-[2px] border px-3 py-1 text-xs uppercase tracking-[0.18em]",
            tone,
          )}
        >
          {level}
        </span>
        <span className="mono truncate text-[11px] uppercase tracking-[0.1em] text-eko-text-secondary">
          {reason}
        </span>
      </div>
      <div className="mono flex shrink-0 items-center gap-5 text-[11px] text-eko-text-muted">
        <span>
          ACTIVE <span className="text-eko-text">{liveEvents.length}</span>
        </span>
        <span>
          SESSION <span className="text-eko-text">{sessionEventCount}</span>
        </span>
      </div>
    </div>
  );
}
