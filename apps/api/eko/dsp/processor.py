from __future__ import annotations

from dataclasses import dataclass, field

import librosa
import numpy as np
from scipy import signal as sp_signal


@dataclass
class DSPFeatures:
    rms_db: float
    noise_floor_db: float
    mel_spectrogram: np.ndarray
    band_energy: dict[str, float]
    envelope: np.ndarray
    rotor_score: float
    spectral_tilt_db: float
    wind_score: float = 0.0
    wind_filtered: bool = False
    clean_audio: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.float32))


class DSPProcessor:
    WIND_ENGAGE_THRESHOLD = 0.4
    WIND_RELEASE_THRESHOLD = 0.25

    def __init__(self, sample_rate: int = 16000, n_mels: int = 64) -> None:
        self.sample_rate = sample_rate
        self.n_mels = n_mels
        self._noise_floor_ema = -60.0
        # 4th-order Butterworth high-pass at 100 Hz: kills wind turbulence
        # rumble while preserving drone blade-pass harmonics (100-350 Hz
        # fundamentals keep their harmonic spacing for the cepstral comb).
        self._wind_hpf_sos = sp_signal.butter(
            4, 100.0, btype="highpass", fs=sample_rate, output="sos"
        )
        self._wind_score_ema = 0.0
        self._wind_engaged = False

    def process(self, audio: np.ndarray) -> DSPFeatures:
        audio = audio.astype(np.float32, copy=False)
        if audio.ndim > 1:
            audio = audio[:, 0]

        # Wind detection runs on the raw signal; if wind is present, levels,
        # spectra and classification use a high-passed copy so turbulence
        # can't fake contacts. Rotor analysis stays on the raw signal — the
        # cepstral comb is immune to non-harmonic wind, but the HPF's sharp
        # spectral edge degrades it.
        raw = audio
        wind_score = self._wind_score(audio)
        self._wind_score_ema = 0.6 * self._wind_score_ema + 0.4 * wind_score
        # Engage on the instantaneous score so the first gust is already
        # filtered; release on the EMA so the filter doesn't flap between gusts.
        if self._wind_engaged:
            self._wind_engaged = self._wind_score_ema >= self.WIND_RELEASE_THRESHOLD
        else:
            self._wind_engaged = (
                max(wind_score, self._wind_score_ema) >= self.WIND_ENGAGE_THRESHOLD
            )
        wind_filtered = self._wind_engaged
        if wind_filtered:
            audio = sp_signal.sosfilt(self._wind_hpf_sos, audio).astype(np.float32)

        rms = float(np.sqrt(np.mean(np.square(audio)) + 1e-12))
        rms_db = 20.0 * np.log10(rms)

        # Track the quiet floor: fast to fall, slow to rise.
        if rms_db < self._noise_floor_ema:
            self._noise_floor_ema = 0.7 * self._noise_floor_ema + 0.3 * rms_db
        else:
            self._noise_floor_ema = 0.995 * self._noise_floor_ema + 0.005 * rms_db

        mel = librosa.feature.melspectrogram(
            y=audio,
            sr=self.sample_rate,
            n_fft=1024,
            hop_length=256,
            n_mels=self.n_mels,
            power=2.0,
        )
        mel_db = librosa.power_to_db(mel, ref=np.max)

        stft = np.abs(librosa.stft(audio, n_fft=1024, hop_length=256))
        freqs = librosa.fft_frequencies(sr=self.sample_rate, n_fft=1024)
        power = np.mean(stft, axis=1)

        def band_db(low: float, high: float) -> float:
            mask = (freqs >= low) & (freqs < high)
            if not np.any(mask):
                return -80.0
            value = float(np.mean(power[mask]) + 1e-12)
            return float(20.0 * np.log10(value))

        band_energy_map = {
            "low": band_db(20, 250),
            "mid": band_db(250, 2000),
            "high": band_db(2000, 8000),
            "rotor": band_db(120, 500),
        }

        spectral_tilt_db = band_db(2000, 7500) - band_db(100, 1000)
        rotor_score = self._rotor_score(raw, rms_db, spectral_tilt_db)

        envelope = librosa.feature.rms(y=audio, frame_length=1024, hop_length=256)[0]
        envelope_db = 20.0 * np.log10(envelope + 1e-12)

        return DSPFeatures(
            rms_db=float(rms_db),
            noise_floor_db=float(self._noise_floor_ema),
            mel_spectrogram=mel_db,
            band_energy=band_energy_map,
            envelope=envelope_db,
            rotor_score=rotor_score,
            spectral_tilt_db=float(spectral_tilt_db),
            wind_score=float(round(self._wind_score_ema, 3)),
            wind_filtered=wind_filtered,
            clean_audio=audio,
        )

    def _wind_score(self, audio: np.ndarray) -> float:
        """Score 0..1 for wind turbulence on the capsule.

        Wind reads as: energy concentrated below ~120 Hz, noise-like (flat,
        no tonal peaks — unlike engine hum), and gusty (strong frame-to-frame
        modulation). All three must agree.
        """
        if audio.size < 2048:
            return 0.0

        # Wind that matters is loud: turbulence hits the diaphragm directly
        # and reads tens of dB above room ambience. Indoor HVAC/preamp rumble
        # is also low-frequency dominated, so gate on absolute level first
        # (quiet-room ambient sits near -40 dBFS on typical capture gain).
        rms_db = 20.0 * np.log10(float(np.sqrt(np.mean(np.square(audio)))) + 1e-12)
        if rms_db < -35.0:
            return 0.0

        stft = np.abs(librosa.stft(audio, n_fft=1024, hop_length=256))
        freqs = librosa.fft_frequencies(sr=self.sample_rate, n_fft=1024)
        power = np.mean(stft, axis=1)

        low_mask = (freqs >= 20) & (freqs < 120)
        mid_mask = (freqs >= 300) & (freqs < 2000)
        if not np.any(low_mask) or not np.any(mid_mask):
            return 0.0

        low_db = 20.0 * np.log10(float(np.mean(power[low_mask])) + 1e-12)
        mid_db = 20.0 * np.log10(float(np.mean(power[mid_mask])) + 1e-12)

        # Must be genuinely loud rumble, not a quiet room's residual low end
        if low_db < -45.0:
            return 0.0

        dominance = float(np.clip((low_db - mid_db - 8.0) / 14.0, 0.0, 1.0))
        if dominance <= 0.0:
            return 0.0

        # Spectral flatness in the rumble band: turbulence is noise-like,
        # mains hum / engine idle shows tonal peaks
        low_power = power[low_mask] + 1e-12
        flatness = float(np.exp(np.mean(np.log(low_power))) / np.mean(low_power))

        # Gustiness: coefficient of variation of low-band energy across frames
        low_frames = np.mean(stft[low_mask, :], axis=0)
        gustiness = float(np.clip(np.std(low_frames) / (np.mean(low_frames) + 1e-12), 0.0, 1.0))

        texture = np.clip(0.5 * flatness + 0.7 * gustiness, 0.0, 1.0)
        return float(np.clip(dominance * texture * 1.4, 0.0, 1.0))

    def _rotor_score(self, audio: np.ndarray, rms_db: float, tilt_db: float) -> float:
        """Detect rotor-like harmonic combs (multirotor props: harmonic stack
        with an 80-350 Hz fundamental plus broadband motor whine up high).

        Cepstral peak in the matching quefrency band measures harmonicity;
        spectral tilt measures whine. Gated on signal being above the noise floor.
        """
        # Require both a clear margin over the tracked floor and a real
        # absolute level — preamp hum harmonics in a quiet room must not fire.
        if rms_db < max(self._noise_floor_ema + 12.0, -35.0) or audio.size < 4096:
            return 0.0

        window = np.hanning(audio.size)
        spectrum = np.abs(np.fft.rfft(audio * window)) + 1e-9
        cepstrum = np.fft.irfft(np.log(spectrum))

        q_lo = int(self.sample_rate / 350)
        q_hi = int(self.sample_rate / 80)
        if q_hi >= cepstrum.size // 2:
            return 0.0

        segment = cepstrum[q_lo:q_hi]
        reference = float(np.std(cepstrum[q_lo : q_hi * 3]) + 1e-9)
        comb = float(np.clip(segment.max() / (reference * 4.0), 0.0, 1.0))

        whine = float(np.clip((tilt_db + 18.0) / 26.0, 0.0, 1.0))

        # Harmonic comb is the primary evidence; whine alone must not trigger.
        return float(np.clip(0.75 * comb + 0.25 * whine, 0.0, 1.0))

    def downsample_waveform(self, audio: np.ndarray, target_points: int = 128) -> list[float]:
        if audio.size == 0:
            return []
        if audio.ndim > 1:
            audio = audio[:, 0]
        if audio.size <= target_points:
            return audio.astype(float).tolist()
        indices = np.linspace(0, audio.size - 1, target_points).astype(int)
        return audio[indices].astype(float).tolist()

    def spectrogram_columns(self, mel_db: np.ndarray, max_columns: int = 32) -> list[list[float]]:
        if mel_db.size == 0:
            return []
        data = mel_db
        if data.shape[1] > max_columns:
            data = data[:, -max_columns:]
        normalized = (data + 80.0) / 80.0
        normalized = np.clip(normalized, 0.0, 1.0)
        return normalized.T.astype(float).tolist()
