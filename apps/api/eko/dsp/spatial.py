"""Bearing and range estimation from stereo audio.

Bearing fuses two cues:
- ILD (interaural level difference) — the dominant cue for coincident X/Y
  stereo pairs like the Zoom H5's onboard capsules.
- GCC-PHAT TDOA — adds signal for spaced microphone pairs.

Range is a class-informed inverse-square estimate: given a typical source
level for the detected class and the measured level, solve for distance.
These are estimates for situational awareness, not survey-grade measurements.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

# Typical source levels, dB SPL at 1 m. "drone" and "helicopter" are
# rotorcraft subtypes resolved by the DSP; "rotorcraft" is the fallback
# when the subtype is ambiguous.
SOURCE_LEVEL_DB_SPL: dict[str, float] = {
    "vehicle": 88.0,
    "motorcycle": 95.0,
    "truck": 96.0,
    "rotorcraft": 95.0,
    "helicopter": 108.0,
    "drone": 78.0,
    "footsteps": 58.0,
    "shouting": 86.0,
    "alarm": 102.0,
    "construction": 98.0,
    "gunshot": 150.0,
    "unknown-anomaly": 85.0,
}

# Rough consumer-mic calibration: 0 dBFS ~ 116 dB SPL
MIC_CALIBRATION_OFFSET_DB = 116.0

SPEED_OF_SOUND = 343.0
ASSUMED_MIC_SPACING_M = 0.18


@dataclass
class BearingEstimate:
    bearing_deg: float  # -90 (left) .. +90 (right)
    confidence: float


def _preemphasis(signal: np.ndarray) -> np.ndarray:
    """First-difference high-pass: strips low-frequency rumble/handling noise
    that carries almost no directional information and biases ILD toward 0."""
    return signal[1:] - 0.95 * signal[:-1]


def gcc_phat(sig: np.ndarray, ref: np.ndarray, fs: int, max_tau: float) -> tuple[float, float]:
    n = sig.size + ref.size
    fft_sig = np.fft.rfft(sig, n=n)
    fft_ref = np.fft.rfft(ref, n=n)
    cross = fft_sig * np.conj(fft_ref)
    cross /= np.abs(cross) + 1e-12
    correlation = np.fft.irfft(cross, n=n)

    max_shift = min(int(fs * max_tau), n // 2 - 1)
    correlation = np.concatenate(
        (correlation[-max_shift:], correlation[: max_shift + 1]),
    )
    magnitude = np.abs(correlation)
    idx = int(np.argmax(magnitude))

    # Parabolic sub-sample interpolation around the peak: at 48 kHz one sample
    # of TDOA over an 18 cm baseline is ~2.3 degrees, so fractional shifts
    # matter for smooth tracking.
    delta = 0.0
    if 0 < idx < magnitude.size - 1:
        y0, y1, y2 = float(magnitude[idx - 1]), float(magnitude[idx]), float(magnitude[idx + 1])
        denom = y0 - 2.0 * y1 + y2
        if abs(denom) > 1e-12:
            delta = float(np.clip(0.5 * (y0 - y2) / denom, -0.5, 0.5))

    shift = idx + delta - max_shift
    peak = float(magnitude[idx])
    energy = float(np.mean(magnitude) + 1e-12)
    return shift / fs, min(1.0, peak / (energy * 12.0))


def estimate_bearing(stereo: np.ndarray, sample_rate: int) -> BearingEstimate | None:
    if stereo.ndim != 2 or stereo.shape[1] < 2 or stereo.shape[0] < 1024:
        return None

    left = _preemphasis(stereo[:, 0].astype(np.float32))
    right = _preemphasis(stereo[:, 1].astype(np.float32))

    rms_left = float(np.sqrt(np.mean(np.square(left)) + 1e-12))
    rms_right = float(np.sqrt(np.mean(np.square(right)) + 1e-12))
    ild_db = 20.0 * np.log10(rms_left / rms_right)

    # X/Y pan law: ~10 dB ILD at full off-axis. Positive ILD = source left.
    angle_ild = float(np.clip(-ild_db * 9.0, -90.0, 90.0))

    max_tau = ASSUMED_MIC_SPACING_M / SPEED_OF_SOUND
    tau, tdoa_conf = gcc_phat(left, right, sample_rate, max_tau)
    sin_arg = np.clip(tau * SPEED_OF_SOUND / ASSUMED_MIC_SPACING_M, -1.0, 1.0)
    angle_tdoa = float(np.degrees(np.arcsin(sin_arg)))

    # Trust TDOA proportionally to its correlation-peak sharpness; a diffuse
    # field gives a flat correlation and the ILD cue should dominate.
    tdoa_weight = 0.2 + 0.5 * tdoa_conf
    # Coincident X/Y capsules (Zoom H5) produce near-zero TDOA regardless of
    # direction. If TDOA reads center while ILD reads strongly off-axis, the
    # level cue is the informative one.
    if abs(angle_tdoa) < 5.0 and abs(angle_ild) > 20.0:
        tdoa_weight = 0.1
    bearing = (1.0 - tdoa_weight) * angle_ild + tdoa_weight * angle_tdoa

    level = max(rms_left, rms_right)
    level_conf = float(np.clip((20.0 * np.log10(level + 1e-12) + 50.0) / 30.0, 0.0, 1.0))
    confidence = float(np.clip(0.5 * level_conf + 0.5 * tdoa_conf, 0.05, 1.0))

    return BearingEstimate(bearing_deg=float(np.clip(bearing, -90.0, 90.0)), confidence=confidence)


def estimate_range_m(label: str, rms_db: float) -> float:
    measured_spl = rms_db + MIC_CALIBRATION_OFFSET_DB
    source_spl = SOURCE_LEVEL_DB_SPL.get(label, 85.0)
    distance = 10.0 ** ((source_spl - measured_spl) / 20.0)
    return float(np.clip(distance, 1.0, 2000.0))


def range_class(distance_m: float) -> str:
    if distance_m < 30.0:
        return "NEAR"
    if distance_m < 120.0:
        return "MID"
    return "FAR"
