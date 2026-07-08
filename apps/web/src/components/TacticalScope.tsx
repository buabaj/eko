import { useEffect, useRef } from "react";

import { classColor, drawClassGlyph, drawLockBrackets, sameGroup } from "@/lib/glyphs";
import type { DetectionMessage } from "@/lib/protocol";

type TrailPoint = {
  bearing: number;
  range: number;
  t: number;
};

type Contact = {
  label: string;
  subtype: string;
  bearing: number;
  range: number;
  confidence: number;
  locked: boolean;
  lastSeen: number;
  trail: TrailPoint[];
};

type Props = {
  detection: DetectionMessage | null;
  stereo: boolean;
};

const RANGE_RINGS = [10, 50, 200, 1000];
const MAX_RANGE = 1000;
const MIN_RANGE = 5;
const CONTACT_TTL_MS = 9000;
const TRAIL_TTL_MS = 12000;
const MAX_TRAIL = 40;

function rangeToRadius(range: number, maxRadius: number): number {
  const t =
    (Math.log10(Math.max(range, MIN_RANGE)) - Math.log10(MIN_RANGE)) /
    (Math.log10(MAX_RANGE) - Math.log10(MIN_RANGE));
  return Math.max(0.06, Math.min(1, t)) * maxRadius;
}

function polar(cx: number, cy: number, bearing: number, radius: number): [number, number] {
  const angle = ((bearing - 90) * Math.PI) / 180;
  return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
}

export function TacticalScope({ detection, stereo }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contactsRef = useRef<Map<string, Contact>>(new Map());
  const stereoRef = useRef(stereo);
  stereoRef.current = stereo;

  useEffect(() => {
    if (!detection || detection.range_m == null || detection.top_confidence < 0.2) return;
    const now = performance.now();
    const contacts = contactsRef.current;
    const bearing = detection.bearing_deg ?? 0;

    // A locked target owns its similarity group: drop rival contacts (e.g. a
    // stale helicopter blip while locked onto a drone).
    if (detection.locked) {
      for (const key of contacts.keys()) {
        if (key !== detection.top_label && sameGroup(key, detection.top_label)) {
          contacts.delete(key);
        }
      }
    }

    const existing = contacts.get(detection.top_label);

    if (existing) {
      // Track the new fix responsively but without teleporting
      existing.bearing += 0.55 * (bearing - existing.bearing);
      existing.range += 0.55 * (detection.range_m - existing.range);
      existing.confidence = detection.top_confidence;
      existing.locked = detection.locked;
      if (detection.subtype) existing.subtype = detection.subtype;
      existing.lastSeen = now;
      const last = existing.trail[existing.trail.length - 1];
      // Only extend the tail when the contact actually moved
      if (
        !last ||
        Math.abs(last.bearing - existing.bearing) > 1.0 ||
        Math.abs(last.range - existing.range) / Math.max(last.range, 1) > 0.04
      ) {
        existing.trail.push({ bearing: existing.bearing, range: existing.range, t: now });
        if (existing.trail.length > MAX_TRAIL) existing.trail.shift();
      }
    } else {
      contacts.set(detection.top_label, {
        label: detection.top_label,
        subtype: detection.subtype ?? "",
        bearing,
        range: detection.range_m,
        confidence: detection.top_confidence,
        locked: detection.locked,
        lastSeen: now,
        trail: [{ bearing, range: detection.range_m, t: now }],
      });
    }
  }, [detection]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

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

      const cx = w / 2;
      const cy = h - 28;
      const maxRadius = Math.min(w / 2 - 36, h - 64);
      if (maxRadius <= 0) {
        raf = requestAnimationFrame(render);
        return;
      }

      // Range rings
      ctx.font = "9px 'JetBrains Mono', monospace";
      for (const ring of RANGE_RINGS) {
        const radius = rangeToRadius(ring, maxRadius);
        ctx.beginPath();
        ctx.strokeStyle = "rgba(38, 40, 44, 0.9)";
        ctx.lineWidth = 1;
        ctx.arc(cx, cy, radius, Math.PI, 2 * Math.PI);
        ctx.stroke();
        ctx.fillStyle = "#5C6167";
        ctx.fillText(ring >= 1000 ? "1km" : `${ring}m`, cx + 4, cy - radius - 3);
      }

      // Bearing spokes
      for (let deg = -90; deg <= 90; deg += 30) {
        const angle = ((deg - 90) * Math.PI) / 180;
        const x = cx + Math.cos(angle) * maxRadius;
        const y = cy + Math.sin(angle) * maxRadius;
        ctx.beginPath();
        ctx.strokeStyle = deg === 0 ? "rgba(92, 97, 103, 0.5)" : "rgba(38, 40, 44, 0.7)";
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = "#5C6167";
        const labelX = cx + Math.cos(angle) * (maxRadius + 14);
        const labelY = cy + Math.sin(angle) * (maxRadius + 14);
        ctx.textAlign = "center";
        ctx.fillText(`${deg > 0 ? "+" : ""}${deg}°`, labelX, labelY + 3);
        ctx.textAlign = "left";
      }

      // Sweep
      const sweepDeg = Math.sin(t * 0.0006) * 90;
      const sweepAngle = ((sweepDeg - 90) * Math.PI) / 180;
      const gradient = ctx.createLinearGradient(
        cx,
        cy,
        cx + Math.cos(sweepAngle) * maxRadius,
        cy + Math.sin(sweepAngle) * maxRadius,
      );
      gradient.addColorStop(0, "rgba(74, 222, 128, 0.0)");
      gradient.addColorStop(1, "rgba(74, 222, 128, 0.28)");
      ctx.beginPath();
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 1.5;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sweepAngle) * maxRadius, cy + Math.sin(sweepAngle) * maxRadius);
      ctx.stroke();

      // Sensor marker
      ctx.beginPath();
      ctx.fillStyle = "#4ADE80";
      ctx.arc(cx, cy, 3, 0, 2 * Math.PI);
      ctx.fill();

      // Contacts
      const now = performance.now();
      const contacts = contactsRef.current;
      for (const [key, contact] of contacts) {
        if (now - contact.lastSeen > CONTACT_TTL_MS) {
          contacts.delete(key);
          continue;
        }

        const age = (now - contact.lastSeen) / CONTACT_TTL_MS;
        const alpha = (1 - age) * Math.min(1, contact.confidence + 0.35);
        const rgb = classColor(contact.label);

        // Movement tail: fading polyline through past fixes
        contact.trail = contact.trail.filter((p) => now - p.t < TRAIL_TTL_MS);
        if (contact.trail.length > 1) {
          for (let i = 1; i < contact.trail.length; i++) {
            const a = contact.trail[i - 1];
            const b = contact.trail[i];
            const segAge = (now - b.t) / TRAIL_TTL_MS;
            const [ax, ay] = polar(cx, cy, a.bearing, rangeToRadius(a.range, maxRadius));
            const [bx, by] = polar(cx, cy, b.bearing, rangeToRadius(b.range, maxRadius));
            ctx.beginPath();
            ctx.strokeStyle = `rgba(${rgb}, ${(1 - segAge) * 0.45})`;
            ctx.lineWidth = 1.2;
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
          // Dot at each fix for a beaded-tail effect
          for (const point of contact.trail) {
            const trailAge = (now - point.t) / TRAIL_TTL_MS;
            const [tx, ty] = polar(cx, cy, point.bearing, rangeToRadius(point.range, maxRadius));
            ctx.beginPath();
            ctx.fillStyle = `rgba(${rgb}, ${(1 - trailAge) * 0.35})`;
            ctx.arc(tx, ty, 1.3, 0, 2 * Math.PI);
            ctx.fill();
          }
        }

        const [x, y] = polar(cx, cy, contact.bearing, rangeToRadius(contact.range, maxRadius));

        // Fresh contacts get an expanding ping ring
        const sinceSeen = now - contact.lastSeen;
        if (sinceSeen < 1200) {
          const ping = sinceSeen / 1200;
          ctx.beginPath();
          ctx.strokeStyle = `rgba(${rgb}, ${(1 - ping) * 0.5})`;
          ctx.lineWidth = 1;
          ctx.arc(x, y, 8 + ping * 14, 0, 2 * Math.PI);
          ctx.stroke();
        }

        drawClassGlyph(ctx, contact.label, x, y, 7, rgb, alpha, contact.subtype);

        // Lock brackets pulse gently around the locked target
        if (contact.locked && age < 0.6) {
          const pulse = 0.7 + 0.3 * Math.sin(t * 0.005);
          drawLockBrackets(ctx, x, y, 12, rgb, alpha * pulse);
        }

        if (age < 0.6) {
          ctx.font = "9px 'JetBrains Mono', monospace";
          ctx.fillStyle = `rgba(232, 234, 237, ${alpha})`;
          ctx.textAlign = "left";
          const tag = contact.locked ? "LOCK " : "";
          const name =
            contact.label === "rotorcraft" && contact.subtype
              ? contact.subtype === "drone-like"
                ? "DRONE"
                : "HELO"
              : contact.label.toUpperCase().slice(0, 12);
          ctx.fillText(`${tag}${name}`, x + 16, y - 4);
          ctx.fillStyle = `rgba(${rgb}, ${alpha * 0.9})`;
          ctx.fillText(
            `${Math.round(contact.bearing)}° ${contact.range >= 1000 ? "1km+" : `${Math.round(contact.range)}m`}`,
            x + 16,
            y + 7,
          );
        }
      }

      // Mono notice
      if (!stereoRef.current) {
        ctx.fillStyle = "#5C6167";
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText("MONO INPUT — RANGE ONLY", cx, h - 8);
        ctx.textAlign = "left";
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className="h-full w-full" />;
}
