"""Target lock with class-similarity hysteresis.

YAMNet scores flicker between acoustically similar classes (drone vs
helicopter, vehicle vs truck) on every window. Without hysteresis the top
label alternates and the UI thrashes. Once a target is acquired, a similar
class must decisively out-score the locked class for several consecutive
windows before the lock transfers; unrelated classes switch faster.
"""

from __future__ import annotations

SIMILARITY_GROUPS: list[frozenset[str]] = [
    frozenset({"vehicle", "truck", "motorcycle"}),
]


def same_group(a: str, b: str) -> bool:
    return any(a in group and b in group for group in SIMILARITY_GROUPS)


class TargetLock:
    def __init__(
        self,
        acquire_threshold: float = 0.3,
        release_floor: float = 0.12,
        release_windows: int = 4,
        sibling_margin: float = 0.18,
        sibling_windows: int = 8,
        other_margin: float = 0.05,
        other_windows: int = 3,
    ) -> None:
        self.acquire_threshold = acquire_threshold
        self.release_floor = release_floor
        self.release_windows = release_windows
        self.sibling_margin = sibling_margin
        self.sibling_windows = sibling_windows
        self.other_margin = other_margin
        self.other_windows = other_windows

        self.label: str | None = None
        self._challenger: str | None = None
        self._challenge_count = 0
        self._weak_count = 0

    def reset(self) -> None:
        self.label = None
        self._challenger = None
        self._challenge_count = 0
        self._weak_count = 0

    def update(self, scores: dict[str, float]) -> tuple[str, float, bool]:
        """Feed one window of smoothed scores.

        Returns (top_label, top_confidence, locked).
        """
        raw_top = max(scores, key=lambda label: scores[label])
        raw_conf = scores[raw_top]

        if self.label is None:
            if raw_conf >= self.acquire_threshold:
                self.label = raw_top
                self._weak_count = 0
                return raw_top, raw_conf, True
            return raw_top, raw_conf, False

        lock_score = scores.get(self.label, 0.0)

        # Release when the locked class has faded and nothing strong replaced it
        if lock_score < self.release_floor:
            self._weak_count += 1
            if self._weak_count >= self.release_windows:
                self.reset()
                return raw_top, raw_conf, False
        else:
            self._weak_count = 0

        if raw_top == self.label:
            self._challenger = None
            self._challenge_count = 0
            return self.label, lock_score, True

        sibling = same_group(raw_top, self.label)
        margin = self.sibling_margin if sibling else self.other_margin
        needed = self.sibling_windows if sibling else self.other_windows

        if raw_conf > lock_score + margin:
            if raw_top == self._challenger:
                self._challenge_count += 1
            else:
                self._challenger = raw_top
                self._challenge_count = 1
            if self._challenge_count >= needed:
                self.label = raw_top
                self._challenger = None
                self._challenge_count = 0
                return self.label, raw_conf, True
        else:
            self._challenger = None
            self._challenge_count = 0

        return self.label, lock_score, True
