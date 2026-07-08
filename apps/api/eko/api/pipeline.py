from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable

import msgspec
import numpy as np

from eko.audio.capture import AudioCapture
from eko.audio.devices import pick_preferred_device
from eko.audio.windowing import WindowIterator
from eko.config import Settings
from eko.dsp.processor import DSPProcessor
from eko.dsp.spatial import estimate_bearing, estimate_range_m, range_class
from eko.events.schemas import (
    DetectionMessage,
    DetectionScore,
    EventCloseMessage,
    EventOpenMessage,
    EventRecord,
    EventUpdateMessage,
    SensorStatusMessage,
    SpectrogramMessage,
    WaveformMessage,
)
from eko.inference.classifier import PredictionSmoother, YAMNetClassifier
from eko.storage.store import EventStore
from eko.tracking.lock import TargetLock
from eko.tracking.tracker import EventTracker, TrackedEvent

logger = logging.getLogger("eko.pipeline")

BroadcastFn = Callable[[bytes], Awaitable[None]]

WAVEFORM_INTERVAL_S = 0.1
STATUS_INTERVAL_S = 0.5

# (closed event, snippet audio, mel spectrogram) awaiting persistence
Closure = tuple[TrackedEvent, np.ndarray | None, np.ndarray | None]


class Pipeline:
    def __init__(self, settings: Settings, store: EventStore, broadcast: BroadcastFn) -> None:
        self.settings = settings
        self.store = store
        self.broadcast = broadcast
        self.dsp = DSPProcessor(sample_rate=settings.sample_rate)
        self.classifier = YAMNetClassifier(
            settings.model_path,
            settings.class_map_path,
            settings.confidence_threshold,
        )
        self.smoother = PredictionSmoother()
        self.lock = TargetLock(acquire_threshold=settings.confidence_threshold)
        self.tracker = EventTracker(
            confidence_threshold=settings.confidence_threshold,
            gap_seconds=settings.event_gap_seconds,
            min_event_seconds=settings.min_event_seconds,
        )
        self.window_iterator = WindowIterator(
            sample_rate=settings.sample_rate,
            window_seconds=settings.window_seconds,
            hop_seconds=settings.hop_seconds,
        )
        self.capture: AudioCapture | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._wave_buffer: list[np.ndarray] = []
        self._last_wave_emit = 0.0
        self._last_status_emit = 0.0
        self._last_rms_db = -80.0
        self._last_bearing: float | None = None
        self._last_range: float | None = None
        self._bearing_ema: float | None = None

    @property
    def is_streaming(self) -> bool:
        return self.capture is not None and self.capture.is_running

    @property
    def model_loaded(self) -> bool:
        return self.classifier.is_loaded

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def start_capture(self, device_index: int | None = None) -> None:
        if self.capture is not None and self.capture.is_running:
            self.capture.stop()

        if device_index is None:
            device_index = pick_preferred_device()

        # Fresh per-session state
        self.window_iterator = WindowIterator(
            sample_rate=self.settings.sample_rate,
            window_seconds=self.settings.window_seconds,
            hop_seconds=self.settings.hop_seconds,
        )
        self.smoother = PredictionSmoother()
        self.lock.reset()
        self._wave_buffer = []
        self._last_wave_emit = 0.0
        self._last_status_emit = 0.0

        self.capture = AudioCapture(
            target_sample_rate=self.settings.sample_rate,
            ring_buffer_seconds=self.settings.ring_buffer_seconds,
            on_audio=self._on_audio,
            device_index=device_index,
        )
        self.capture.start()

    def stop_capture(self) -> None:
        if self.capture is None:
            return
        self.capture.stop()

        # Flush any still-open events so they land in the timeline
        closures: list[Closure] = []
        for event in self.tracker.flush():
            samples = int(self.settings.sample_rate * max(event.duration, 1.0))
            raw = self.capture.ring_buffer.read_latest(samples)
            snippet = raw[:, 0] if raw.ndim > 1 else raw
            closures.append((event, snippet, None))

        if closures and self._loop is not None:
            asyncio.run_coroutine_threadsafe(self._publish([], closures), self._loop)

    # ------------------------------------------------------------------
    # Worker-thread side: all DSP/inference happens here so the asyncio
    # event loop only ever broadcasts pre-encoded payloads and writes rows.
    # ------------------------------------------------------------------

    def _on_audio(self, chunk: np.ndarray, timestamp: float) -> None:
        if self._loop is None or self.capture is None:
            return

        messages: list[bytes] = []
        closures: list[Closure] = []

        self._wave_buffer.append(chunk)
        if timestamp - self._last_wave_emit >= WAVEFORM_INTERVAL_S:
            wave = np.concatenate(self._wave_buffer)
            self._wave_buffer = []
            self._last_wave_emit = timestamp
            rms_db = float(20.0 * np.log10(np.sqrt(np.mean(np.square(wave)) + 1e-12)))
            self._last_rms_db = rms_db
            messages.append(
                msgspec.json.encode(
                    WaveformMessage(
                        timestamp=timestamp,
                        samples=self.dsp.downsample_waveform(wave),
                        rms_db=rms_db,
                    )
                )
            )

        for window in self.window_iterator.push(chunk, timestamp):
            messages.extend(self._process_window(window.audio, window.timestamp, closures))

        if timestamp - self._last_status_emit >= STATUS_INTERVAL_S:
            self._last_status_emit = timestamp
            clipping = bool(chunk.size and np.max(np.abs(chunk)) > 0.98)
            messages.append(
                msgspec.json.encode(
                    SensorStatusMessage(
                        timestamp=timestamp,
                        device_name=self.capture.device_name,
                        sample_rate=self.capture.device_rate,
                        channels=self.capture.channels,
                        level_db=self._last_rms_db,
                        clipping=clipping,
                        uptime_seconds=self.capture.uptime_seconds,
                        streaming=True,
                    )
                )
            )

        if messages or closures:
            asyncio.run_coroutine_threadsafe(self._publish(messages, closures), self._loop)

    def _process_window(
        self,
        audio: np.ndarray,
        timestamp: float,
        closures: list[Closure],
    ) -> list[bytes]:
        t0 = time.perf_counter()
        features = self.dsp.process(audio)
        t1 = time.perf_counter()
        # clean_audio is high-passed when wind is detected, so turbulence
        # rumble never reaches the classifier
        result = self.classifier.predict(
            audio=features.clean_audio if features.clean_audio.size else audio,
            sample_rate=self.settings.sample_rate,
            rms_db=features.rms_db,
            band_energy=features.band_energy,
        )
        t2 = time.perf_counter()

        # Fuse the DSP rotor-band score into the merged rotorcraft class:
        # harmonic-comb + motor-whine evidence lifts it directly, with no
        # sibling class to fight.
        scores = dict(result.scores)
        if features.rotor_score > 0.5:
            scores["rotorcraft"] = float(
                min(
                    1.0,
                    max(
                        scores["rotorcraft"],
                        0.55 * features.rotor_score + 0.45 * scores["rotorcraft"],
                    ),
                )
            )

        smoothed = self.smoother.smooth(scores)
        # Hysteresis lock: once acquired, a similar class must decisively
        # out-score the target for several consecutive windows before the
        # reported label switches.
        top_label, top_confidence, locked = self.lock.update(smoothed)

        # Rotorcraft subtype from DSP evidence: a multirotor's high-frequency
        # motor whine + harmonic comb vs a helicopter's low-frequency thump.
        subtype = ""
        if top_label == "rotorcraft":
            low_db = features.band_energy.get("low", -80.0)
            high_db = features.band_energy.get("high", -80.0)
            if features.rotor_score > 0.45:
                subtype = "drone-like"
            elif low_db - high_db > 15.0:
                subtype = "helo-like"

        # Bearing (stereo only) + class-informed range estimate. Bearing is
        # only measured while a signal is actually above the noise floor —
        # diffuse room tone would otherwise pin the scope to random angles.
        signal_present = features.rms_db > features.noise_floor_db + 8.0
        bearing_deg: float | None = None
        bearing_confidence = 0.0
        if self.capture is not None and signal_present:
            stereo = self.capture.read_stereo_window(0.35)
            if stereo is not None:
                estimate = estimate_bearing(stereo, self.capture.device_rate)
                if estimate is not None:
                    raw_bearing = estimate.bearing_deg
                    bearing_confidence = estimate.confidence
                    # Confidence-weighted EMA: sharp estimates steer quickly,
                    # weak ones only nudge, so contacts track instead of jitter.
                    if self._bearing_ema is None:
                        self._bearing_ema = raw_bearing
                    else:
                        alpha = 0.25 + 0.55 * bearing_confidence
                        self._bearing_ema += alpha * (raw_bearing - self._bearing_ema)
                    bearing_deg = round(self._bearing_ema, 1)
        elif not signal_present:
            self._bearing_ema = None

        range_m: float | None = None
        range_label = ""
        if signal_present and top_confidence >= 0.2:
            # Subtype changes the assumed source level dramatically
            # (~78 dB SPL drone vs ~108 dB SPL helicopter)
            range_key = top_label
            if subtype == "drone-like":
                range_key = "drone"
            elif subtype == "helo-like":
                range_key = "helicopter"
            range_m = estimate_range_m(range_key, features.rms_db)
            range_label = range_class(range_m)

        t3 = time.perf_counter()
        timings = {
            "dsp": round((t1 - t0) * 1000, 2),
            "inference": round((t2 - t1) * 1000, 2),
            "spatial": round((t3 - t2) * 1000, 2),
        }

        self._last_bearing = bearing_deg
        self._last_range = range_m

        out: list[bytes] = [
            msgspec.json.encode(
                DetectionMessage(
                    timestamp=timestamp,
                    top_label=top_label,
                    top_confidence=top_confidence,
                    scores=[
                        DetectionScore(label=label, confidence=score)
                        for label, score in sorted(
                            smoothed.items(), key=lambda item: item[1], reverse=True
                        )
                    ],
                    rms_db=features.rms_db,
                    noise_floor_db=features.noise_floor_db,
                    bearing_deg=bearing_deg,
                    bearing_confidence=bearing_confidence,
                    range_m=range_m,
                    range_class=range_label,
                    rotor_score=features.rotor_score,
                    band_energy=features.band_energy,
                    timings_ms=timings,
                    locked=locked,
                    subtype=subtype,
                    wind_score=features.wind_score,
                    wind_filtered=features.wind_filtered,
                )
            ),
            msgspec.json.encode(
                SpectrogramMessage(
                    timestamp=timestamp,
                    columns=self.dsp.spectrogram_columns(features.mel_spectrogram),
                    freqs=[
                        float(v)
                        for v in np.linspace(0, 8000, features.mel_spectrogram.shape[0])
                    ],
                )
            ),
        ]

        opened, updated, closed = self.tracker.update(
            label=top_label,
            confidence=top_confidence,
            intensity_db=features.rms_db,
            timestamp=timestamp,
        )

        for event in opened + updated:
            if subtype and event.label == top_label:
                event.subtype = subtype
            if bearing_deg is not None:
                event.bearing_deg = bearing_deg
            if range_m is not None and event.label == top_label:
                event.range_m = range_m

        for event in opened:
            out.append(msgspec.json.encode(EventOpenMessage(event=self._to_record(event))))
        for event in updated:
            out.append(msgspec.json.encode(EventUpdateMessage(event=self._to_record(event))))

        for event in closed:
            snippet: np.ndarray | None = None
            if self.capture is not None:
                samples = int(self.settings.sample_rate * max(event.duration, 1.0))
                raw = self.capture.ring_buffer.read_latest(samples)
                snippet = raw[:, 0] if raw.ndim > 1 else raw
            closures.append((event, snippet, features.mel_spectrogram))

        return out

    async def _publish(self, messages: list[bytes], closures: list[Closure]) -> None:
        for payload in messages:
            await self.broadcast(payload)

        for event, snippet, mel in closures:
            try:
                record = await self.store.save_event(
                    event=event,
                    audio=snippet,
                    sample_rate=self.settings.sample_rate,
                    mel_spectrogram=mel,
                    model_name="yamnet-onnx" if self.classifier.is_loaded else "spectral-heuristic",
                )
            except Exception:
                logger.exception("Failed to persist event %s", event.id)
                continue
            await self.broadcast(msgspec.json.encode(EventCloseMessage(event=record)))

    @staticmethod
    def _to_record(event: TrackedEvent) -> EventRecord:
        return EventRecord(
            id=event.id,
            timestamp=event.started_at,
            label=event.label,
            confidence=event.confidence,
            duration=event.duration,
            peak_db=event.peak_db,
            movement_state=str(event.movement_state),
            metadata=event.to_metadata(),
        )
