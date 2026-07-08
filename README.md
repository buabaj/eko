# EKO

Passive acoustic intelligence for real-time environmental situational awareness.

EKO turns live environmental audio into structured contacts: class, confidence, movement state, bearing, and estimated range — streamed to an analyst-grade dashboard. It runs locally on commodity hardware (Zoom H5 + MacBook), with no cloud dependency for capture or inference.

![EKO Live Ops dashboard — rotorcraft contact locked on the acoustic scope with bearing, range, and sub-25ms pipeline latency](./image.png)

## What it does

EKO listens continuously, classifies acoustic events in real time, tracks them over time, and persists replayable snippets with spectrograms.

**Detectable classes (10):** vehicle, motorcycle, truck, rotorcraft, alarm, footsteps, shouting, construction, gunshot, unknown-anomaly.

**Live dashboard panels:**

- **Acoustic scope** — polar plot with bearing spokes, range rings, class glyphs, target lock, and fading trails
- **Live detections** — primary contact, confidence breakdown, SNR/level, rotor and wind indicators
- **Waveform + spectrogram** — live canvas monitors
- **Signal analysis** — band energy, rotor harmonics, wind suppression status, pipeline latency
- **Event feed + timeline** — searchable history with snippet replay and CSV export

## Performance

EKO is built for live demos, not batch offline analysis. The pipeline is tuned to stay ahead of real-time audio on a laptop:

| Stage | Typical latency |
|-------|-----------------|
| DSP (mel spectrogram, band energy, rotor/wind) | ~5 ms |
| YAMNet ONNX inference | ~8 ms |
| Spatial + tracking + broadcast | ~7 ms |
| **End-to-end per window** | **~20 ms** |

Other characteristics:

- **1.0 s analysis window, 0.5 s hop** — new classification every half second
- **Native-rate capture** — records at the device's sample rate (e.g. 48 kHz on the H5), resamples to 16 kHz for the model
- **Dedicated worker thread** — heavy DSP and inference never block the asyncio event loop or WebSocket streaming
- **Target lock with hysteresis** — prevents flip-flopping between similar classes (e.g. rotorcraft subtypes)
- **Wind suppression** — adaptive high-pass engages outdoors when gusty low-frequency turbulence would otherwise inflate levels and trigger false contacts
- **Event persistence** — contacts are stored in Postgres with WAV snippets and PNG spectrograms for replay

Numbers vary with hardware and input level, but the dashboard exposes live `DSP / INF / TOTAL / WS` timings so you can verify headroom during a session.

## Stereo microphones (recommended)

EKO works with any input device, but **stereo capture unlocks the full picture**. The Zoom H5's onboard XY capsules are the intended demo setup.

**With stereo (2 ch):**

- **Bearing (BRG)** — estimated via ILD and GCC-PHAT TDOA fusion on the left/right channels, smoothed over time and shown on the acoustic scope (-90° left … +90° right)
- **Range (RNG)** — class-informed inverse-square estimate from observed SPL, displayed alongside bearing on the scope and detection cards
- **Scope mode** — `STEREO · BRG+RNG` in the panel header

**With mono (1 ch):**

- Classification, waveform, spectrogram, movement tracking, and range estimation still work
- **No bearing** — the scope shows `MONO · RNG ONLY` and contacts appear on the centreline
- Useful for quick tests with a MacBook mic, but less useful for directional tracking outdoors

**Tips for best results:**

1. Use the H5 in **2-channel mode** and select it as the recommended device on the Sensor page (or hit **Start sensor** on Live Ops).
2. Orient the mic so the stereo axis spans the sector you care about — bearing is relative to the capsule, not GPS north.
3. Keep gain sensible: clipping destroys both classification and spatial estimates. Watch the input level in Sensor health.
4. Outdoors, expect wind — the Signal Analysis panel shows a wind score and `HPF` badge when suppression is active.

## Stack

- **Backend**: Python, FastAPI, msgspec, asyncpg, sounddevice, librosa, ONNX Runtime, scipy
- **Frontend**: React, TypeScript, TanStack Router/Query, Tailwind CSS
- **Database**: Postgres 17 (Docker Compose)

## Quick start

```bash
make setup
make dev
```

- API: `http://localhost:8000`
- Dashboard: `http://localhost:5173`

Plug in a stereo recorder (Zoom H5 recommended), open **Live Ops**, and hit **Start sensor**.

## Commands

| Command | Description |
|---------|-------------|
| `make setup` | Install deps + download model assets |
| `make db` | Start Postgres |
| `make api` | Run backend only |
| `make web` | Run frontend only |
| `make dev` | Start db + api + web |
| `make test` | Run backend tests |
| `make lint` | Lint api + web |

## Positioning

EKO explores passive acoustic sensing for environmental awareness, infrastructure monitoring, perimeter safety, and defense-adjacent edge intelligence — not surveillance of people.

## Docs

- [Architecture](docs/architecture.md)
- [Demo script](docs/demo-script.md)
- [Model notes](docs/model-notes.md)
