from __future__ import annotations

import msgspec


class AudioDevice(msgspec.Struct):
    index: int
    name: str
    channels: int
    default_sample_rate: float
    is_default: bool = False
    recommended: bool = False


class CaptureStartRequest(msgspec.Struct):
    device_index: int | None = None


class DetectionScore(msgspec.Struct):
    label: str
    confidence: float


class DetectionMessage(msgspec.Struct):
    type: str = "detection"
    timestamp: float = 0.0
    top_label: str = ""
    top_confidence: float = 0.0
    scores: list[DetectionScore] = msgspec.field(default_factory=list)
    rms_db: float = 0.0
    noise_floor_db: float = -60.0
    bearing_deg: float | None = None
    bearing_confidence: float = 0.0
    range_m: float | None = None
    range_class: str = ""
    rotor_score: float = 0.0
    band_energy: dict[str, float] = msgspec.field(default_factory=dict)
    timings_ms: dict[str, float] = msgspec.field(default_factory=dict)
    locked: bool = False
    subtype: str = ""
    wind_score: float = 0.0
    wind_filtered: bool = False


class WaveformMessage(msgspec.Struct):
    type: str = "waveform"
    timestamp: float = 0.0
    samples: list[float] = msgspec.field(default_factory=list)
    rms_db: float = 0.0


class SpectrogramMessage(msgspec.Struct):
    type: str = "spectrogram"
    timestamp: float = 0.0
    columns: list[list[float]] = msgspec.field(default_factory=list)
    freqs: list[float] = msgspec.field(default_factory=list)


class SensorStatusMessage(msgspec.Struct):
    type: str = "sensor.status"
    timestamp: float = 0.0
    device_name: str = ""
    sample_rate: int = 0
    channels: int = 1
    level_db: float = 0.0
    clipping: bool = False
    uptime_seconds: float = 0.0
    streaming: bool = False


class EventRecord(msgspec.Struct):
    id: str
    timestamp: float
    label: str
    confidence: float
    duration: float
    peak_db: float
    movement_state: str
    audio_path: str | None = None
    spectrogram_path: str | None = None
    model_name: str = "yamnet-onnx"
    metadata: dict[str, str] = msgspec.field(default_factory=dict)


class EventOpenMessage(msgspec.Struct, kw_only=True):
    event: EventRecord
    type: str = "event.open"


class EventUpdateMessage(msgspec.Struct, kw_only=True):
    event: EventRecord
    type: str = "event.update"


class EventCloseMessage(msgspec.Struct, kw_only=True):
    event: EventRecord
    type: str = "event.close"


class EventsResponse(msgspec.Struct):
    events: list[EventRecord]
    total: int


class HealthResponse(msgspec.Struct):
    status: str
    streaming: bool
    model_loaded: bool
