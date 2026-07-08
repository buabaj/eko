from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT_DIR / "data"
EVENTS_DIR = DATA_DIR / "events"
MODELS_DIR = ROOT_DIR / "models"


@dataclass(frozen=True)
class Settings:
    database_url: str
    sample_rate: int = 16000
    window_seconds: float = 1.0
    hop_seconds: float = 0.5
    ring_buffer_seconds: float = 30.0
    host: str = "0.0.0.0"
    port: int = 8000
    model_path: Path = MODELS_DIR / "yamnet.onnx"
    class_map_path: Path = MODELS_DIR / "yamnet_class_map.csv"
    confidence_threshold: float = 0.3
    anomaly_energy_db: float = -30.0
    event_gap_seconds: float = 2.0
    min_event_seconds: float = 0.8


def get_settings() -> Settings:
    return Settings(
        database_url=os.getenv(
            "EKO_DATABASE_URL",
            "postgresql://eko:eko@localhost:5432/eko",
        ),
    )
