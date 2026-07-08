/** Minimal stroke glyphs per acoustic class, shared by the ops scope and landing hero. */

const RED_LABELS = new Set(["gunshot"]);
const AMBER_LABELS = new Set(["rotorcraft", "unknown-anomaly", "alarm"]);

/** Acoustically similar classes; mirrors the backend TargetLock groups. */
const SIMILARITY_GROUPS: string[][] = [["vehicle", "truck", "motorcycle"]];

export function sameGroup(a: string, b: string): boolean {
  return SIMILARITY_GROUPS.some((group) => group.includes(a) && group.includes(b));
}

export function classColor(label: string): string {
  if (RED_LABELS.has(label)) return "239, 68, 68";
  if (AMBER_LABELS.has(label)) return "245, 158, 11";
  return "74, 222, 128";
}

/**
 * Draw a class glyph centered at (x, y) with half-extent s.
 * For "rotorcraft", pass subtype "drone-like" or "helo-like" to pick the shape.
 */
export function drawClassGlyph(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  s: number,
  rgb: string,
  alpha: number,
  subtype = "",
) {
  let shape = label;
  if (label === "rotorcraft") {
    shape = subtype === "helo-like" ? "helicopter" : "drone";
  }
  if (label === "alarm") shape = "siren";

  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
  ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
  ctx.lineWidth = Math.max(1, s * 0.2);
  ctx.lineCap = "round";

  switch (shape) {
    case "drone": {
      // Quadcopter X-frame with rotor circles
      const arm = s * 0.62;
      const rotor = s * 0.38;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(dx * arm, dy * arm);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(dx * arm, dy * arm, rotor, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.2, 0, 2 * Math.PI);
      ctx.fill();
      break;
    }
    case "helicopter": {
      // Main rotor bar, body, tail boom
      ctx.beginPath();
      ctx.moveTo(-s, -s * 0.55);
      ctx.lineTo(s, -s * 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.55);
      ctx.lineTo(0, -s * 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-s * 0.1, s * 0.25, s * 0.5, s * 0.38, 0, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.35, s * 0.2);
      ctx.lineTo(s, s * 0.1);
      ctx.stroke();
      break;
    }
    case "gunshot": {
      // Muzzle-flash starburst
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const inner = s * 0.35;
        const outer = i % 2 === 0 ? s : s * 0.65;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.18, 0, 2 * Math.PI);
      ctx.fill();
      break;
    }
    case "siren": {
      // Beacon dome with emitting arcs
      ctx.beginPath();
      ctx.arc(0, s * 0.35, s * 0.55, Math.PI, 2 * Math.PI);
      ctx.lineTo(s * 0.55, s * 0.35);
      ctx.lineTo(-s * 0.55, s * 0.35);
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(
          0,
          -s * 0.05,
          s * 0.95,
          side < 0 ? Math.PI * 1.15 : -Math.PI * 0.35,
          side < 0 ? Math.PI * 1.45 : -Math.PI * 0.05,
        );
        ctx.stroke();
      }
      break;
    }
    case "vehicle":
    case "motorcycle":
    case "truck": {
      // Body + wheels
      ctx.beginPath();
      ctx.moveTo(-s, s * 0.3);
      ctx.lineTo(-s, -s * 0.1);
      ctx.lineTo(-s * 0.45, -s * 0.1);
      ctx.lineTo(-s * 0.15, -s * 0.55);
      ctx.lineTo(s * 0.55, -s * 0.55);
      ctx.lineTo(s * 0.75, -s * 0.1);
      ctx.lineTo(s, -s * 0.1);
      ctx.lineTo(s, s * 0.3);
      ctx.closePath();
      ctx.stroke();
      for (const wx of [-s * 0.5, s * 0.5]) {
        ctx.beginPath();
        ctx.arc(wx, s * 0.35, s * 0.28, 0, 2 * Math.PI);
        ctx.stroke();
      }
      break;
    }
    case "footsteps": {
      for (const [dx, dy, rot] of [
        [-s * 0.4, s * 0.25, -0.2],
        [s * 0.4, -s * 0.25, 0.2],
      ] as const) {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.28, s * 0.48, 0, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "shouting": {
      ctx.beginPath();
      ctx.arc(-s * 0.45, 0, s * 0.28, 0, 2 * Math.PI);
      ctx.fill();
      for (const r of [s * 0.55, s * 0.95]) {
        ctx.beginPath();
        ctx.arc(-s * 0.45, 0, r, -Math.PI / 3.2, Math.PI / 3.2);
        ctx.stroke();
      }
      break;
    }
    case "alarm": {
      // Bell
      ctx.beginPath();
      ctx.arc(0, -s * 0.05, s * 0.6, Math.PI, 2 * Math.PI);
      ctx.lineTo(s * 0.6, s * 0.35);
      ctx.lineTo(-s * 0.6, s * 0.35);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, s * 0.55, s * 0.14, 0, 2 * Math.PI);
      ctx.fill();
      break;
    }
    default: {
      // Unknown anomaly
      ctx.font = `${Math.round(s * 1.8)}px 'JetBrains Mono', monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 0, s * 0.1);
      break;
    }
  }
  ctx.restore();
}

/** Corner brackets drawn around a locked contact. */
export function drawLockBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  rgb: string,
  alpha: number,
) {
  const arm = s * 0.45;
  ctx.save();
  ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
  ctx.lineWidth = 1.2;
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    ctx.beginPath();
    ctx.moveTo(x + dx * s, y + dy * s - dy * arm);
    ctx.lineTo(x + dx * s, y + dy * s);
    ctx.lineTo(x + dx * s - dx * arm, y + dy * s);
    ctx.stroke();
  }
  ctx.restore();
}
