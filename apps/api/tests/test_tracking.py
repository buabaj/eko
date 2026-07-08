from __future__ import annotations

import numpy as np
import pytest

from eko.inference.classes import EKO_CLASSES, map_audioset_scores
from eko.tracking.tracker import EventTracker, MovementState, infer_movement


def test_map_audioset_scores_groups_vehicle_classes() -> None:
    class_names = ["Car", "Silence", "Helicopter", "Siren"]
    raw = np.array([0.8, 0.1, 0.4, 0.6], dtype=np.float32)
    mapped = map_audioset_scores(raw, class_names)
    assert mapped["vehicle"] == pytest.approx(0.8, rel=1e-3)
    # Helicopter maps into the merged rotorcraft class
    assert mapped["rotorcraft"] == pytest.approx(0.4, rel=1e-3)
    # Siren maps into the merged alarm class
    assert mapped["alarm"] == pytest.approx(0.6, rel=1e-3)
    # Scores stay absolute (sigmoid), not normalized
    assert mapped["gunshot"] == 0.0


def test_bearing_estimation_stereo_ild() -> None:
    from eko.dsp.spatial import estimate_bearing

    rng = np.random.default_rng(7)
    n = 48000
    signal = rng.standard_normal(n).astype(np.float32) * 0.2
    # Source hard left: left channel much louder
    stereo = np.stack([signal, signal * 0.2], axis=1)
    estimate = estimate_bearing(stereo, 48000)
    assert estimate is not None
    assert estimate.bearing_deg < -30

    mono = signal[:, np.newaxis]
    assert estimate_bearing(mono, 48000) is None


def test_range_estimate_scales_with_level() -> None:
    from eko.dsp.spatial import estimate_range_m

    near = estimate_range_m("vehicle", -20.0)
    far = estimate_range_m("vehicle", -50.0)
    assert far > near
    assert 1.0 <= near <= 2000.0


def test_infer_movement_approaching() -> None:
    series = [-20.0, -16.0, -25.0, -30.0, -18.0]
    assert infer_movement(series) == MovementState.APPROACHING


def test_infer_movement_passing() -> None:
    series = [-30.0, -24.0, -18.0, -24.0, -30.0]
    assert infer_movement(series) == MovementState.PASSING


def test_event_tracker_opens_and_closes() -> None:
    tracker = EventTracker(confidence_threshold=0.3, gap_seconds=0.5, min_event_seconds=0.5)
    opened, updated, closed = tracker.update("vehicle", 0.8, -20.0, 1.0)
    assert len(opened) == 1
    assert opened[0].label == "vehicle"

    _, updated, _ = tracker.update("vehicle", 0.85, -18.0, 1.5)
    assert len(updated) == 1

    opened, updated, closed = tracker.update("vehicle", 0.1, -50.0, 3.0)
    assert not opened
    assert len(closed) == 1
    assert closed[0].duration > 0


def test_eko_classes_count() -> None:
    assert len(EKO_CLASSES) == 10
    assert "gunshot" in EKO_CLASSES
    assert "rotorcraft" in EKO_CLASSES
    # Merged into rotorcraft / alarm
    assert "drone" not in EKO_CLASSES
    assert "helicopter" not in EKO_CLASSES
    assert "siren" not in EKO_CLASSES


def _scores(**kwargs: float) -> dict[str, float]:
    base = {label: 0.02 for label in EKO_CLASSES}
    base.update(kwargs)
    return base


def test_target_lock_holds_against_sibling_flicker() -> None:
    from eko.tracking.lock import TargetLock

    lock = TargetLock(acquire_threshold=0.3)
    label, _, locked = lock.update(_scores(vehicle=0.55, truck=0.4))
    assert label == "vehicle" and locked

    # Truck briefly edges ahead — lock must hold
    for _ in range(4):
        label, _, _ = lock.update(_scores(vehicle=0.45, truck=0.5))
        assert label == "vehicle"
    # Back to vehicle dominant, challenge counter resets
    label, _, _ = lock.update(_scores(vehicle=0.55, truck=0.35))
    assert label == "vehicle"


def test_target_lock_transfers_on_sustained_takeover() -> None:
    from eko.tracking.lock import TargetLock

    lock = TargetLock(acquire_threshold=0.3, sibling_windows=6, sibling_margin=0.15)
    lock.update(_scores(vehicle=0.55))

    for i in range(6):
        label, _, _ = lock.update(_scores(vehicle=0.3, truck=0.6))
        if i < 5:
            assert label == "vehicle"
    assert lock.label == "truck"


def _wind_noise(sr: int, seconds: float, rng: np.random.Generator) -> np.ndarray:
    """Gusty low-frequency turbulence: low-passed noise with slow amplitude bursts."""
    n = int(sr * seconds)
    white = rng.standard_normal(n).astype(np.float32)
    from scipy import signal as sp

    sos = sp.butter(4, 80.0, btype="lowpass", fs=sr, output="sos")
    rumble = sp.sosfilt(sos, white).astype(np.float32)
    t = np.linspace(0, seconds, n, endpoint=False)
    burst = np.sin(2 * np.pi * 0.7 * t) + 0.5 * rng.standard_normal(n) * 0.01
    gusts = 0.4 + 0.6 * np.clip(burst, 0, None)
    out = rumble * gusts.astype(np.float32)
    return (out / (np.max(np.abs(out)) + 1e-9) * 0.3).astype(np.float32)


def test_wind_detection_and_suppression() -> None:
    from eko.dsp.processor import DSPProcessor

    rng = np.random.default_rng(11)
    sr = 16000

    windy = DSPProcessor(sample_rate=sr)
    scores = [windy.process(_wind_noise(sr, 1.0, rng)).wind_score for _ in range(4)]
    assert scores[-1] > 0.4, f"wind should be detected, got {scores}"
    assert windy.process(_wind_noise(sr, 1.0, rng)).wind_filtered

    # A mid-band tone (siren-like) must not read as wind
    quiet = DSPProcessor(sample_rate=sr)
    t = np.linspace(0, 1, sr, endpoint=False)
    tone = (0.2 * np.sin(2 * np.pi * 900 * t)).astype(np.float32)
    for _ in range(3):
        features = quiet.process(tone)
    assert features.wind_score < 0.2
    assert not features.wind_filtered


def test_rotor_comb_survives_wind_filter() -> None:
    from eko.dsp.processor import DSPProcessor

    rng = np.random.default_rng(13)
    sr = 16000
    t = np.linspace(0, 1, sr, endpoint=False)
    # Drone-ish harmonic comb at 180 Hz + whine, on top of wind rumble
    comb = sum(np.sin(2 * np.pi * 180 * k * t + k) / k**0.8 for k in range(1, 10))
    whine = 0.3 * np.sin(2 * np.pi * 5000 * t)
    drone = (comb + whine) / np.max(np.abs(comb + whine)) * 0.25
    mixed = (drone + _wind_noise(sr, 1.0, rng)).astype(np.float32)

    dsp = DSPProcessor(sample_rate=sr)
    features = None
    for _ in range(4):
        features = dsp.process(mixed)
    assert features is not None
    assert features.rotor_score > 0.4, f"rotor comb lost under wind: {features.rotor_score}"


def test_target_lock_releases_when_signal_fades() -> None:
    from eko.tracking.lock import TargetLock

    lock = TargetLock(acquire_threshold=0.3, release_floor=0.12, release_windows=4)
    lock.update(_scores(rotorcraft=0.5))
    for _ in range(4):
        lock.update(_scores(rotorcraft=0.05))
    assert lock.label is None
