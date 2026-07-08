import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Power } from "lucide-react";

import { DetectionCards } from "@/components/DetectionCards";
import { EventFeed } from "@/components/EventFeed";
import { SensorHealth } from "@/components/SensorHealth";
import { SignalAnalysis } from "@/components/SignalAnalysis";
import { SpectrogramCanvas } from "@/components/SpectrogramCanvas";
import { TacticalScope } from "@/components/TacticalScope";
import { ThreatStatus } from "@/components/ThreatStatus";
import { WaveformCanvas } from "@/components/WaveformCanvas";
import { getHealth, startCapture, stopCapture } from "@/lib/api";
import { useLive } from "@/lib/live";

export const Route = createFileRoute("/_console/ops")({
  component: LiveOperationsPage,
});

/** Start/stop the recommended sensor without leaving the ops view. */
function CaptureControl() {
  const queryClient = useQueryClient();
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    refetchInterval: 2000,
  });
  const streaming = healthQuery.data?.streaming ?? false;

  const startMutation = useMutation({
    // null device index lets the backend auto-pick the recommended sensor
    mutationFn: () => startCapture(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["health"] }),
  });
  const stopMutation = useMutation({
    mutationFn: stopCapture,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["health"] }),
  });

  const pending = startMutation.isPending || stopMutation.isPending;

  return (
    <button
      type="button"
      disabled={pending || healthQuery.isLoading}
      onClick={() => (streaming ? stopMutation.mutate() : startMutation.mutate())}
      className={`mono flex shrink-0 items-center gap-2 self-stretch border-l border-eko-border px-4 text-[11px] uppercase tracking-[0.14em] transition-colors disabled:opacity-50 ${
        streaming
          ? "text-eko-red hover:bg-eko-red/10"
          : "text-eko-accent hover:bg-eko-accent/10"
      }`}
    >
      <Power className="h-3.5 w-3.5" />
      {pending ? "…" : streaming ? "Stop sensor" : "Start sensor"}
    </button>
  );
}

function LiveOperationsPage() {
  const live = useLive();
  const feedEvents = [...live.liveEvents, ...live.recentClosed].slice(0, 12);
  const stereo = (live.sensor?.channels ?? 1) >= 2;

  return (
    <div className="grid h-full min-h-[calc(100vh-4.5rem)] grid-cols-12 gap-3">
      <section className="panel col-span-12 flex items-stretch">
        <div className="min-w-0 flex-1">
          <ThreatStatus
            detection={live.detection}
            liveEvents={live.liveEvents}
            sessionEventCount={live.recentClosed.length}
          />
        </div>
        <CaptureControl />
      </section>

      <section className="panel scan-sweep col-span-5 flex min-h-[320px] flex-col">
        <div className="panel-header">
          <span>Acoustic scope</span>
          <span className="mono text-eko-text-secondary">
            {stereo ? "STEREO · BRG+RNG" : "MONO · RNG ONLY"}
          </span>
        </div>
        <div className="min-h-[280px] flex-1 p-2">
          <TacticalScope detection={live.detection} stereo={stereo} />
        </div>
      </section>

      <section className="panel col-span-4 flex min-h-[320px] flex-col">
        <div className="panel-header">
          <span>Live detections</span>
          <span className="mono text-eko-text-secondary">window 1.0s · hop 0.5s</span>
        </div>
        <DetectionCards detection={live.detection} />
      </section>

      <section className="panel col-span-3 flex min-h-[320px] flex-col">
        <div className="panel-header">
          <span>Event feed</span>
          <span className="mono text-eko-text-secondary">{feedEvents.length} visible</span>
        </div>
        <EventFeed events={feedEvents} />
      </section>

      <section className="panel col-span-4 flex min-h-[200px] flex-col">
        <div className="panel-header">
          <span>Waveform</span>
          <span className="mono text-eko-text-secondary">
            {live.waveform ? `${live.waveform.rms_db.toFixed(1)} dB` : "—"}
          </span>
        </div>
        <div className="min-h-[160px] flex-1 p-2">
          <WaveformCanvas data={live.waveform} />
        </div>
      </section>

      <section className="panel col-span-4 flex min-h-[200px] flex-col">
        <div className="panel-header">
          <span>Spectrogram</span>
          <span className="mono text-eko-text-secondary">0–8 kHz · mel</span>
        </div>
        <div className="min-h-[160px] flex-1 p-2">
          <SpectrogramCanvas data={live.spectrogram} />
        </div>
      </section>

      <section className="panel col-span-4 flex min-h-[200px] flex-col overflow-hidden">
        <div className="panel-header">
          <span>Signal analysis</span>
          <span className="mono text-eko-text-secondary">
            {live.detection ? "PROCESSING" : "IDLE"}
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <SignalAnalysis detection={live.detection} latencyMs={live.latencyMs} />
        </div>
      </section>

      <section className="panel col-span-12">
        <div className="panel-header">
          <span>Sensor health</span>
          <span className="mono text-eko-text-secondary">
            {live.sensor?.device_name || "NO INPUT SELECTED"}
          </span>
        </div>
        <SensorHealth sensor={live.sensor} />
      </section>
    </div>
  );
}
