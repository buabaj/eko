from __future__ import annotations

import queue
import threading
import time
from collections.abc import Callable

import numpy as np
import sounddevice as sd
import soxr

from eko.audio.ring_buffer import RingBuffer


class AudioCapture:
    """Realtime audio capture.

    Opens the device at its native sample rate and channel count (up to 2),
    and resamples a mono mix to the target rate on a dedicated worker thread.
    The PortAudio callback only enqueues raw chunks, so it never blocks.

    When the device is stereo (e.g. Zoom H5 X/Y pair), the raw native-rate
    stereo stream is kept in a rolling buffer for bearing estimation.
    """

    def __init__(
        self,
        target_sample_rate: int,
        ring_buffer_seconds: float,
        on_audio: Callable[[np.ndarray, float], None],
        device_index: int | None = None,
    ) -> None:
        self.target_sample_rate = target_sample_rate
        self.device_index = device_index
        self.on_audio = on_audio
        self._ring = RingBuffer(int(target_sample_rate * ring_buffer_seconds))
        self._queue: queue.Queue[tuple[np.ndarray, float] | None] = queue.Queue(maxsize=128)
        self._stream: sd.InputStream | None = None
        self._worker: threading.Thread | None = None
        self._started_at = 0.0
        self._device_name = ""
        self._device_rate = target_sample_rate
        self._channels = 1
        self._resampler: soxr.ResampleStream | None = None
        self._running = False
        self._stereo_ring: RingBuffer | None = None

    @property
    def ring_buffer(self) -> RingBuffer:
        return self._ring

    @property
    def device_name(self) -> str:
        return self._device_name

    @property
    def device_rate(self) -> int:
        return self._device_rate

    @property
    def channels(self) -> int:
        return self._channels

    @property
    def uptime_seconds(self) -> float:
        if not self._running:
            return 0.0
        return time.time() - self._started_at

    @property
    def is_running(self) -> bool:
        return self._running

    def read_stereo_window(self, seconds: float) -> np.ndarray | None:
        """Latest native-rate stereo audio, or None for mono devices.
        Only safe to call from the processing worker thread."""
        if self._stereo_ring is None:
            return None
        samples = int(self._device_rate * seconds)
        window = self._stereo_ring.read_latest(samples)
        return window if window.shape[0] > 0 else None

    def start(self) -> None:
        if self._running:
            return

        device_info = sd.query_devices(self.device_index, "input")
        self._device_name = str(device_info["name"])
        self._device_rate = int(device_info["default_samplerate"])
        self._channels = min(2, int(device_info["max_input_channels"]))

        if self._channels >= 2:
            self._stereo_ring = RingBuffer(int(self._device_rate * 2.0), channels=2)
        else:
            self._stereo_ring = None

        if self._device_rate != self.target_sample_rate:
            self._resampler = soxr.ResampleStream(
                self._device_rate,
                self.target_sample_rate,
                1,
                dtype="float32",
            )
        else:
            self._resampler = None

        self._running = True
        self._started_at = time.time()

        self._worker = threading.Thread(target=self._process_loop, daemon=True)
        self._worker.start()

        self._stream = sd.InputStream(
            samplerate=self._device_rate,
            channels=self._channels,
            dtype="float32",
            blocksize=0,
            device=self.device_index,
            callback=self._callback,
        )
        self._stream.start()

    def stop(self) -> None:
        if not self._running:
            return
        self._running = False
        if self._stream is not None:
            self._stream.stop()
            self._stream.close()
            self._stream = None
        self._queue.put(None)
        if self._worker is not None:
            self._worker.join(timeout=2.0)
            self._worker = None

    def _callback(self, indata, frames, time_info, status) -> None:  # noqa: ANN001
        del frames, time_info, status
        try:
            self._queue.put_nowait((indata.copy(), time.time()))
        except queue.Full:
            pass  # drop rather than block the audio thread

    def _process_loop(self) -> None:
        while self._running:
            try:
                item = self._queue.get(timeout=0.25)
            except queue.Empty:
                continue
            if item is None:
                break

            chunk, timestamp = item
            if chunk.ndim == 1:
                chunk = chunk[:, np.newaxis]

            if self._stereo_ring is not None and chunk.shape[1] >= 2:
                self._stereo_ring.write(chunk[:, :2])

            mono = chunk.mean(axis=1) if chunk.shape[1] > 1 else chunk[:, 0]
            if self._resampler is not None:
                mono = self._resampler.resample_chunk(mono)
            if mono.size == 0:
                continue

            self._ring.write(mono)
            try:
                self.on_audio(mono, timestamp)
            except Exception:
                # Processing errors must not kill the capture thread.
                import traceback

                traceback.print_exc()
