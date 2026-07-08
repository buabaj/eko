from __future__ import annotations

import numpy as np


class RingBuffer:
    def __init__(self, capacity_samples: int, channels: int = 1) -> None:
        self.capacity_samples = capacity_samples
        self.channels = channels
        self._buffer = np.zeros((capacity_samples, channels), dtype=np.float32)
        self._write_pos = 0
        self._filled = 0

    def write(self, data: np.ndarray) -> None:
        if data.ndim == 1:
            data = data[:, np.newaxis]
        if data.shape[1] != self.channels:
            raise ValueError("Channel count mismatch")

        n = data.shape[0]
        if n >= self.capacity_samples:
            self._buffer[:] = data[-self.capacity_samples :]
            self._write_pos = 0
            self._filled = self.capacity_samples
            return

        end = self._write_pos + n
        if end <= self.capacity_samples:
            self._buffer[self._write_pos : end] = data
        else:
            first = self.capacity_samples - self._write_pos
            self._buffer[self._write_pos :] = data[:first]
            self._buffer[: n - first] = data[first:]

        self._write_pos = (self._write_pos + n) % self.capacity_samples
        self._filled = min(self.capacity_samples, self._filled + n)

    def read_latest(self, num_samples: int) -> np.ndarray:
        if self._filled == 0:
            return np.zeros((0, self.channels), dtype=np.float32)

        count = min(num_samples, self._filled)
        end = self._write_pos
        start = (end - count) % self.capacity_samples
        if start < end:
            chunk = self._buffer[start:end]
        else:
            chunk = np.concatenate([self._buffer[start:], self._buffer[:end]], axis=0)
        return chunk.copy()

    @property
    def filled_samples(self) -> int:
        return self._filled
