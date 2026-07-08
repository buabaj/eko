# Model Notes

## Primary model

- **YAMNet ONNX** via `onnxruntime`
- Input: 15,600 samples at 16 kHz (~0.975s)
- Output: AudioSet class scores

## Class mapping

AudioSet display names are mapped into EKO classes in `eko/inference/classes.py`:

- vehicle, motorcycle, truck
- helicopter, drone
- siren, alarm
- footsteps, shouting
- construction
- unknown-anomaly (low confidence + elevated energy)

## Fallback classifier

If the ONNX model is unavailable, EKO uses a spectral heuristic based on:

- RMS level
- Band energy (low/mid/high/rotor)

This keeps the demo pipeline functional while iterating on model deployment.

## Thresholds

- `confidence_threshold`: 0.35
- `anomaly_energy_db`: -30 dB
- Event gap merge: 2.0s
- Minimum event duration: 0.8s

## Known limits (MVP)

- Drone vs helicopter discrimination is indicative, not operational-grade
- Movement state is intensity-slope based (no multi-mic bearing)
- Browser-hosted mic mode is deferred
