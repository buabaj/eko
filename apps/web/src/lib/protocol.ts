export type DetectionScore = {
  label: string;
  confidence: number;
};

export type DetectionMessage = {
  type: "detection";
  timestamp: number;
  top_label: string;
  top_confidence: number;
  scores: DetectionScore[];
  rms_db: number;
  noise_floor_db: number;
  bearing_deg: number | null;
  bearing_confidence: number;
  range_m: number | null;
  range_class: string;
  rotor_score: number;
  band_energy: Record<string, number>;
  timings_ms: Record<string, number>;
  locked: boolean;
  subtype: string;
  wind_score: number;
  wind_filtered: boolean;
};

export type WaveformMessage = {
  type: "waveform";
  timestamp: number;
  samples: number[];
  rms_db: number;
};

export type SpectrogramMessage = {
  type: "spectrogram";
  timestamp: number;
  columns: number[][];
  freqs: number[];
};

export type SensorStatusMessage = {
  type: "sensor.status";
  timestamp: number;
  device_name: string;
  sample_rate: number;
  channels: number;
  level_db: number;
  clipping: boolean;
  uptime_seconds: number;
  streaming: boolean;
};

export type EventRecord = {
  id: string;
  timestamp: number;
  label: string;
  confidence: number;
  duration: number;
  peak_db: number;
  movement_state: string;
  audio_path?: string | null;
  spectrogram_path?: string | null;
  model_name?: string;
  metadata?: Record<string, string>;
};

export type EventOpenMessage = { type: "event.open"; event: EventRecord };
export type EventUpdateMessage = { type: "event.update"; event: EventRecord };
export type EventCloseMessage = { type: "event.close"; event: EventRecord };

export type WsMessage =
  | DetectionMessage
  | WaveformMessage
  | SpectrogramMessage
  | SensorStatusMessage
  | EventOpenMessage
  | EventUpdateMessage
  | EventCloseMessage;

export type AudioDevice = {
  index: number;
  name: string;
  channels: number;
  default_sample_rate: number;
  is_default: boolean;
  recommended: boolean;
};

export type EventsResponse = {
  events: EventRecord[];
  total: number;
};

export type HealthResponse = {
  status: string;
  streaming: boolean;
  model_loaded: boolean;
};
