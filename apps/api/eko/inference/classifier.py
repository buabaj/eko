from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from eko.inference.classes import EKO_CLASSES, map_audioset_scores


@dataclass
class ClassificationResult:
    top_label: str
    top_confidence: float
    scores: dict[str, float]


class PredictionSmoother:
    """Per-class EMA. No normalization — scores stay absolute so silence
    decays every class toward zero instead of inflating the least-zero one."""

    def __init__(self, alpha: float = 0.5) -> None:
        self.alpha = alpha
        self._state: dict[str, float] = {label: 0.0 for label in EKO_CLASSES}

    def smooth(self, scores: dict[str, float]) -> dict[str, float]:
        for label in EKO_CLASSES:
            current = scores.get(label, 0.0)
            self._state[label] = self.alpha * current + (1.0 - self.alpha) * self._state[label]
        return dict(self._state)


class SpectralHeuristicClassifier:
    """Fallback classifier when the ONNX model is unavailable."""

    def predict(self, rms_db: float, band_energy: dict[str, float]) -> ClassificationResult:
        scores = {label: 0.02 for label in EKO_CLASSES}
        low = band_energy.get("low", -80)
        mid = band_energy.get("mid", -80)
        high = band_energy.get("high", -80)
        rotor = band_energy.get("rotor", -80)

        if rms_db > -35:
            if rotor > mid and rotor > high:
                scores["rotorcraft"] += 0.4
            if low > mid:
                scores["vehicle"] += 0.3
                scores["truck"] += 0.2
            if mid > low and mid > high:
                scores["motorcycle"] += 0.25
            if high > mid:
                scores["alarm"] += 0.35
            if mid > -25:
                scores["construction"] += 0.2

        if rms_db > -20 and max(scores.values()) < 0.2:
            scores["unknown-anomaly"] += 0.4

        top_label = max(scores, key=scores.get)
        return ClassificationResult(
            top_label=top_label,
            top_confidence=scores[top_label],
            scores=scores,
        )


class YAMNetClassifier:
    def __init__(self, model_path, class_map_path, confidence_threshold: float) -> None:  # noqa: ANN001
        self.model_path = model_path
        self.class_map_path = class_map_path
        self.confidence_threshold = confidence_threshold
        self._session = None
        self._input_name = ""
        self._class_names: list[str] = []
        self._heuristic = SpectralHeuristicClassifier()
        self._load()

    @property
    def is_loaded(self) -> bool:
        return self._session is not None

    def _load(self) -> None:
        try:
            import onnxruntime as ort

            if not self.model_path.exists():
                return
            self._session = ort.InferenceSession(
                str(self.model_path),
                providers=["CPUExecutionProvider"],
            )
            self._input_name = self._session.get_inputs()[0].name
            if self.class_map_path.exists():
                import csv

                with open(self.class_map_path) as f:
                    rows = list(csv.reader(f))[1:]
                self._class_names = [row[2] for row in rows]
        except Exception:
            self._session = None

    def predict(
        self,
        audio: np.ndarray,
        sample_rate: int,
        rms_db: float,
        band_energy: dict[str, float],
    ) -> ClassificationResult:
        if self._session is None or audio.size == 0 or not self._class_names:
            return self._heuristic.predict(rms_db, band_energy)

        if sample_rate != 16000:
            import librosa

            audio = librosa.resample(audio, orig_sr=sample_rate, target_sr=16000)

        # YAMNet ONNX takes a rank-1 float32 waveform of arbitrary length
        # and emits per-patch scores (frames, 521).
        waveform = np.ascontiguousarray(audio, dtype=np.float32)
        outputs = self._session.run(None, {self._input_name: waveform})
        raw_scores = outputs[0]
        if raw_scores.ndim > 1:
            raw_scores = raw_scores.max(axis=0)

        mapped = map_audioset_scores(raw_scores, self._class_names)
        top_label = max(mapped, key=mapped.get)
        top_confidence = mapped[top_label]

        # Loud but unrecognized -> unknown acoustic anomaly
        if top_confidence < 0.15 and rms_db > -32:
            mapped["unknown-anomaly"] = max(mapped["unknown-anomaly"], 0.45)
            top_label = "unknown-anomaly"
            top_confidence = mapped[top_label]

        return ClassificationResult(
            top_label=top_label,
            top_confidence=float(top_confidence),
            scores=mapped,
        )
