# EKO Architecture

## Overview

EKO is a local-first passive acoustic intelligence stack:

```
Zoom H5 / Mic -> Audio Ingestion -> Ring Buffer -> DSP -> Classifier -> Event Tracker -> Postgres + Files -> FastAPI/WebSocket -> Dashboard
```

## Components

### Audio ingestion (`eko/audio`)

- Discovers input devices via `sounddevice`
- Captures mono PCM at 16 kHz
- Maintains a 30-second ring buffer for snippet extraction
- Segments stream into 1.0s windows with 0.5s hop

### DSP (`eko/dsp`)

- Mel spectrogram generation (librosa)
- RMS level and noise-floor tracking
- Frequency-band energy (low/mid/high/rotor)

### Inference (`eko/inference`)

- Primary: YAMNet ONNX via `onnxruntime`
- Fallback: spectral heuristic classifier for demo reliability
- AudioSet class names mapped into 11 EKO classes
- Temporal smoothing via EMA

### Tracking (`eko/tracking`)

- Opens/updates/closes events from smoothed detections
- Infers movement state from intensity time series
- Assigns sequential IDs (`EVT-0001`, ...)

### Storage (`eko/storage`)

- Postgres `events` table (asyncpg)
- Snippet WAV + spectrogram PNG on disk under `apps/api/data/events/`

### API (`eko/api`)

- REST for devices, capture control, events, media
- WebSocket `/ws` for live waveform, spectrogram, detections, and event lifecycle messages
- msgspec structs for all payloads

### Web (`apps/web`)

- Vite + React + TanStack Router/Query
- Canvas waveform + spectrogram rendering
- Dark analyst UI with restrained palette and mono data typography
