from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass
class AudioWindow:
    audio: np.ndarray
    timestamp: float
    sample_rate: int


class WindowIterator:
    def __init__(
        self,
        sample_rate: int,
        window_seconds: float,
        hop_seconds: float,
    ) -> None:
        self.sample_rate = sample_rate
        self.window_samples = int(sample_rate * window_seconds)
        self.hop_samples = int(sample_rate * hop_seconds)
        self._carry = np.zeros(0, dtype=np.float32)
        self._next_timestamp = 0.0

    def push(self, chunk: np.ndarray, timestamp: float) -> list[AudioWindow]:
        if chunk.ndim > 1:
            chunk = chunk[:, 0]
        chunk = chunk.astype(np.float32, copy=False)
        if self._carry.size == 0:
            self._next_timestamp = timestamp

        self._carry = np.concatenate([self._carry, chunk])
        windows: list[AudioWindow] = []

        while self._carry.size >= self.window_samples:
            audio = self._carry[: self.window_samples]
            self._carry = self._carry[self.hop_samples :]
            windows.append(
                AudioWindow(
                    audio=audio,
                    timestamp=self._next_timestamp,
                    sample_rate=self.sample_rate,
                )
            )
            self._next_timestamp += self.hop_samples / self.sample_rate

        return windows
