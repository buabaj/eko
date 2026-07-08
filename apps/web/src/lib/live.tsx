import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type {
  DetectionMessage,
  EventRecord,
  SensorStatusMessage,
  SpectrogramMessage,
  WaveformMessage,
  WsMessage,
} from "./protocol";

type LiveState = {
  connected: boolean;
  latencyMs: number;
  waveform: WaveformMessage | null;
  spectrogram: SpectrogramMessage | null;
  detection: DetectionMessage | null;
  sensor: SensorStatusMessage | null;
  liveEvents: EventRecord[];
  recentClosed: EventRecord[];
};

const defaultState: LiveState = {
  connected: false,
  latencyMs: 0,
  waveform: null,
  spectrogram: null,
  detection: null,
  sensor: null,
  liveEvents: [],
  recentClosed: [],
};

const LiveContext = createContext<LiveState>(defaultState);

export function LiveProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LiveState>(defaultState);
  const lastPing = useRef(performance.now());

  const handleMessage = useCallback((message: WsMessage) => {
    const now = performance.now();
    setState((prev) => {
      const next = { ...prev, latencyMs: Math.round(now - lastPing.current) };
      lastPing.current = now;

      switch (message.type) {
        case "waveform":
          return { ...next, waveform: message };
        case "spectrogram":
          return { ...next, spectrogram: message };
        case "detection":
          return { ...next, detection: message };
        case "sensor.status":
          return { ...next, sensor: message };
        case "event.open": {
          const liveEvents = [message.event, ...prev.liveEvents.filter((e) => e.id !== message.event.id)].slice(0, 20);
          return { ...next, liveEvents };
        }
        case "event.update": {
          const liveEvents = prev.liveEvents.map((event) =>
            event.id === message.event.id ? message.event : event,
          );
          return { ...next, liveEvents };
        }
        case "event.close": {
          const liveEvents = prev.liveEvents.filter((event) => event.id !== message.event.id);
          const recentClosed = [message.event, ...prev.recentClosed].slice(0, 50);
          return { ...next, liveEvents, recentClosed };
        }
        default:
          return next;
      }
    });
  }, []);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${protocol}://${window.location.host}/ws`);
      ws.binaryType = "arraybuffer";

      ws.onopen = () => {
        setState((prev) => ({ ...prev, connected: true }));
      };

      ws.onclose = () => {
        setState((prev) => ({ ...prev, connected: false }));
        reconnectTimer = window.setTimeout(connect, 1500);
      };

      ws.onmessage = (event) => {
        try {
          const text = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data);
          const message = JSON.parse(text) as WsMessage;
          handleMessage(message);
        } catch {
          // ignore malformed frames
        }
      };
    };

    connect();

    return () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [handleMessage]);

  const value = useMemo(() => state, [state]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  return useContext(LiveContext);
}
