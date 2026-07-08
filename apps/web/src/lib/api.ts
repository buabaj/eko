import type {
  AudioDevice,
  EventRecord,
  EventsResponse,
  HealthResponse,
} from "./protocol";

const jsonHeaders = { "Content-Type": "application/json" };

export async function getHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health");
  return res.json();
}

export async function getDevices(refresh = false): Promise<AudioDevice[]> {
  const res = await fetch(`/api/devices${refresh ? "?refresh=true" : ""}`);
  return res.json();
}

export async function startCapture(deviceIndex?: number | null): Promise<void> {
  await fetch("/api/capture/start", {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ device_index: deviceIndex ?? null }),
  });
}

export async function stopCapture(): Promise<void> {
  await fetch("/api/capture/stop", { method: "POST" });
}

export async function getEvents(params?: {
  label?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<EventsResponse> {
  const query = new URLSearchParams();
  if (params?.label) query.set("label", params.label);
  if (params?.search) query.set("search", params.search);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  const res = await fetch(`/api/events?${query.toString()}`);
  return res.json();
}

export async function getEvent(id: string): Promise<EventRecord> {
  const res = await fetch(`/api/events/${id}`);
  return res.json();
}

export function eventAudioUrl(id: string): string {
  return `/api/events/${id}/audio`;
}

export function eventSpectrogramUrl(id: string): string {
  return `/api/events/${id}/spectrogram.png`;
}
