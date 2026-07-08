import { useEffect, useRef } from "react";

import type { WaveformMessage } from "@/lib/protocol";

type Props = {
  data: WaveformMessage | null;
};

export function WaveformCanvas({ data }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const historyRef = useRef<number[]>([]);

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

    historyRef.current = [...historyRef.current, ...data.samples].slice(-512);

    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = "#26282C";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    const samples = historyRef.current;
    if (samples.length < 2) return;

    ctx.strokeStyle = "#4ADE80";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    samples.forEach((sample, index) => {
      const x = (index / (samples.length - 1)) * width;
      const y = height / 2 - sample * (height * 0.42);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [data]);

  return <canvas ref={canvasRef} className="h-full w-full" />;
}
