import { useEffect, useRef } from "react";

import type { SpectrogramMessage } from "@/lib/protocol";

// Near-black -> deep blue -> amber -> white heat. Gamma keeps the noise
// floor dark so only real energy lights up.
function heatColor(value: number): string {
  const v = Math.pow(Math.max(0, Math.min(1, value)), 2.4);
  let r: number;
  let g: number;
  let b: number;
  if (v < 0.4) {
    const t = v / 0.4;
    r = 8 + t * 20;
    g = 10 + t * 30;
    b = 14 + t * 92;
  } else if (v < 0.75) {
    const t = (v - 0.4) / 0.35;
    r = 28 + t * 217;
    g = 40 + t * 118;
    b = 106 - t * 95;
  } else {
    const t = (v - 0.75) / 0.25;
    r = 245 + t * 10;
    g = 158 + t * 92;
    b = 11 + t * 230;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

type Props = {
  data: SpectrogramMessage | null;
};

export function SpectrogramCanvas({ data }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bufferRef = useRef<number[][]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    bufferRef.current = [...bufferRef.current, ...data.columns].slice(-180);
    const columns = bufferRef.current;
    if (!columns.length) return;

    const rows = columns[0].length;
    const colWidth = width / columns.length;
    const rowHeight = height / rows;

    ctx.fillStyle = "#0A0B0C";
    ctx.fillRect(0, 0, width, height);

    columns.forEach((column, colIndex) => {
      column.forEach((value, rowIndex) => {
        ctx.fillStyle = heatColor(value);
        ctx.fillRect(colIndex * colWidth, height - (rowIndex + 1) * rowHeight, colWidth + 1, rowHeight + 1);
      });
    });

    ctx.strokeStyle = "#26282C";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }, [data]);

  return <canvas ref={canvasRef} className="h-full w-full" />;
}
