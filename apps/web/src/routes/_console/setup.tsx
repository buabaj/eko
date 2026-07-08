import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { getDevices, getHealth, startCapture, stopCapture } from "@/lib/api";

export const Route = createFileRoute("/_console/setup")({
  component: SetupPage,
});

function SetupPage() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<number | null>(null);

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    refetchInterval: 2000,
  });

  const streaming = healthQuery.data?.streaming ?? false;

  // Poll with a hardware rescan while idle so hot-plugged recorders
  // (Zoom H5 in USB interface mode, etc.) appear automatically.
  const devicesQuery = useQuery({
    queryKey: ["devices", streaming],
    queryFn: () => getDevices(!streaming),
    refetchInterval: streaming ? false : 3000,
  });

  const startMutation = useMutation({
    mutationFn: () => startCapture(selected),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["health"] }),
  });

  const stopMutation = useMutation({
    mutationFn: stopCapture,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["health"] }),
  });

  const devices = devicesQuery.data ?? [];
  const recommended = devices.find((device) => device.recommended);

  return (
    <div className="grid min-h-[calc(100vh-4.5rem)] grid-cols-12 gap-3">
      <section className="panel col-span-7">
        <div className="panel-header">
          <span>Input devices</span>
          <span className="mono text-eko-text-secondary">
            {devices.length} detected · {streaming ? "scan paused" : "auto-scanning"}
          </span>
        </div>
        <div className="divide-y divide-eko-border">
          {devices.map((device) => {
            const active = selected === device.index;
            return (
              <button
                key={device.index}
                type="button"
                onClick={() => setSelected(active ? null : device.index)}
                className={`flex w-full items-center justify-between px-4 py-3 text-left transition-colors ${
                  active ? "bg-eko-raised" : "hover:bg-eko-panel"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 text-sm text-eko-text">
                    {device.name}
                    {device.recommended ? (
                      <span className="rounded-[2px] border border-eko-accent/40 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-eko-accent">
                        Recommended
                      </span>
                    ) : null}
                    {device.is_default ? (
                      <span className="rounded-[2px] border border-eko-border px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-eko-text-muted">
                        Default
                      </span>
                    ) : null}
                  </div>
                  <div className="mono mt-1 text-[11px] text-eko-text-muted">
                    index {device.index} · {device.channels} ch · {device.default_sample_rate} Hz
                  </div>
                </div>
                {active ? (
                  <span className="text-[10px] uppercase tracking-[0.14em] text-eko-accent">Selected</span>
                ) : null}
              </button>
            );
          })}
          {!devices.length ? (
            <div className="px-4 py-8 text-center text-[11px] uppercase tracking-[0.14em] text-eko-text-muted">
              No input devices detected — plug in a recorder
            </div>
          ) : null}
        </div>
      </section>

      <section className="panel col-span-5">
        <div className="panel-header">
          <span>Capture control</span>
          <span className="mono text-eko-text-secondary">{streaming ? "STREAMING" : "STANDBY"}</span>
        </div>
        <div className="space-y-4 p-4">
          <div className="rounded-[2px] border border-eko-border bg-eko-raised p-4 text-sm text-eko-text-secondary">
            {selected === null ? (
              <>
                No device selected — EKO will auto-detect on start
                {recommended ? (
                  <span className="mono mt-2 block text-[11px] text-eko-accent">
                    will use: {recommended.name}
                  </span>
                ) : (
                  <span className="mono mt-2 block text-[11px] text-eko-text-muted">
                    will use: system default input
                  </span>
                )}
              </>
            ) : (
              <>
                Capture will use the selected device. EKO records at the device&apos;s native rate
                and normalizes to 16 kHz for analysis.
              </>
            )}
          </div>

          <div className="mono text-[11px] text-eko-text-muted">
            model: {healthQuery.data?.model_loaded ? "yamnet-onnx" : "spectral-heuristic fallback"}
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => startMutation.mutate()}
              disabled={startMutation.isPending}
              className="rounded-[2px] border border-eko-accent bg-eko-accent/10 px-4 py-2 text-sm uppercase tracking-[0.12em] text-eko-accent transition-colors hover:bg-eko-accent/20 disabled:opacity-40"
            >
              {selected === null ? "Start (auto-detect)" : "Start capture"}
            </button>
            <button
              type="button"
              onClick={() => stopMutation.mutate()}
              disabled={stopMutation.isPending || !streaming}
              className="rounded-[2px] border border-eko-border px-4 py-2 text-sm uppercase tracking-[0.12em] text-eko-text-secondary transition-colors hover:border-eko-text-muted disabled:opacity-40"
            >
              Stop
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
