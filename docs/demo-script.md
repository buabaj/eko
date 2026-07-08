# EKO Demo Script

## Local live demo (Zoom H5)

1. Plug Zoom H5 into MacBook Pro (USB audio interface mode).
2. From repo root: `make setup` then `make dev`.
3. Open `http://localhost:5173`.
4. Go to **Sensor** and select the Zoom H5 input device.
5. Click **Start capture**.
6. Return to **Live Ops** — confirm waveform and spectrogram are streaming.
7. Generate environmental audio (street traffic, siren clip on phone, footsteps).
8. Watch live detections and event feed update.
9. Open **Timeline**, click an event, replay snippet and inspect spectrogram.

## Fallback without Zoom H5

Use the MacBook built-in microphone in Sensor Setup — the pipeline is identical.

## Online positioning

Frame EKO as environmental acoustic awareness for infrastructure monitoring, perimeter safety, and situational awareness — not person surveillance.
