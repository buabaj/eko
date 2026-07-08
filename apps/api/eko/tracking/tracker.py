from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum


class MovementState(StrEnum):
    APPROACHING = "approaching"
    PASSING = "passing"
    RECEDING = "receding"
    STATIONARY = "stationary"
    INTERMITTENT = "intermittent"
    INCREASING = "increasing-intensity"
    DECREASING = "decreasing-intensity"


@dataclass
class TrackedEvent:
    id: str
    label: str
    confidence: float
    started_at: float
    updated_at: float
    peak_db: float
    movement_state: MovementState = MovementState.STATIONARY
    intensity_series: list[float] = field(default_factory=list)
    confidence_series: list[float] = field(default_factory=list)
    closed: bool = False
    duration: float = 0.0
    bearing_deg: float | None = None
    range_m: float | None = None
    subtype: str = ""

    def to_metadata(self) -> dict[str, str]:
        metadata = {
            "confidence_series": ",".join(f"{v:.3f}" for v in self.confidence_series[-120:]),
            "intensity_series": ",".join(f"{v:.1f}" for v in self.intensity_series[-120:]),
        }
        if self.bearing_deg is not None:
            metadata["bearing_deg"] = f"{self.bearing_deg:.1f}"
        if self.range_m is not None:
            metadata["range_m"] = f"{self.range_m:.0f}"
        if self.subtype:
            metadata["subtype"] = self.subtype
        return metadata


def infer_movement(intensity_series: list[float]) -> MovementState:
    if len(intensity_series) < 3:
        return MovementState.STATIONARY

    arr = intensity_series[-12:]
    if max(arr) - min(arr) < 2.0:
        return MovementState.STATIONARY

    peak_index = int(arr.index(max(arr)))
    slope = arr[-1] - arr[0]

    if peak_index <= 1 and slope > 1.5:
        return MovementState.APPROACHING
    if peak_index >= len(arr) - 2 and slope < -1.5:
        return MovementState.RECEDING
    if 1 < peak_index < len(arr) - 2:
        return MovementState.PASSING
    if slope > 1.0:
        return MovementState.INCREASING
    if slope < -1.0:
        return MovementState.DECREASING

    diffs = [abs(arr[i] - arr[i - 1]) for i in range(1, len(arr))]
    if sum(1 for d in diffs if d > 2.0) >= 2:
        return MovementState.INTERMITTENT

    return MovementState.STATIONARY


class EventTracker:
    def __init__(
        self,
        confidence_threshold: float = 0.35,
        gap_seconds: float = 2.0,
        min_event_seconds: float = 0.8,
    ) -> None:
        self.confidence_threshold = confidence_threshold
        self.gap_seconds = gap_seconds
        self.min_event_seconds = min_event_seconds
        self._active: dict[str, TrackedEvent] = {}
        self._sequence = 0

    def _next_id(self) -> str:
        self._sequence += 1
        return f"EVT-{self._sequence:04d}"

    def flush(self) -> list[TrackedEvent]:
        """Close and return all active events (e.g. when capture stops)."""
        closed: list[TrackedEvent] = []
        for event in self._active.values():
            event.closed = True
            event.duration = max(event.updated_at - event.started_at, 0.0)
            closed.append(event)
        self._active.clear()
        return closed

    def update(
        self,
        label: str,
        confidence: float,
        intensity_db: float,
        timestamp: float,
    ) -> tuple[list[TrackedEvent], list[TrackedEvent], list[TrackedEvent]]:
        opened: list[TrackedEvent] = []
        updated: list[TrackedEvent] = []
        closed: list[TrackedEvent] = []

        stale_labels = []
        for active_label, event in self._active.items():
            if timestamp - event.updated_at > self.gap_seconds:
                event.closed = True
                event.duration = event.updated_at - event.started_at
                closed.append(event)
                stale_labels.append(active_label)

        for active_label in stale_labels:
            del self._active[active_label]

        if confidence < self.confidence_threshold:
            return opened, updated, closed

        event = self._active.get(label)
        if event is None:
            event = TrackedEvent(
                id=self._next_id(),
                label=label,
                confidence=confidence,
                started_at=timestamp,
                updated_at=timestamp,
                peak_db=intensity_db,
            )
            self._active[label] = event
            opened.append(event)
        else:
            event.updated_at = timestamp
            event.confidence = max(event.confidence, confidence)
            updated.append(event)

        event.intensity_series.append(intensity_db)
        event.confidence_series.append(confidence)
        event.peak_db = max(event.peak_db, intensity_db)
        event.movement_state = infer_movement(event.intensity_series)
        event.duration = timestamp - event.started_at

        if (
            event.duration >= self.min_event_seconds
            and event.movement_state == MovementState.PASSING
        ):
            if not event.closed:
                event.closed = True
                closed.append(event)
                del self._active[label]

        return opened, updated, closed
