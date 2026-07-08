from __future__ import annotations

import json
import logging
from pathlib import Path

import asyncpg
import numpy as np
import soundfile as sf
from PIL import Image

from eko.config import EVENTS_DIR
from eko.events.schemas import EventRecord
from eko.tracking.tracker import TrackedEvent

logger = logging.getLogger("eko.storage")

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    timestamp DOUBLE PRECISION NOT NULL,
    label TEXT NOT NULL,
    confidence DOUBLE PRECISION NOT NULL,
    duration DOUBLE PRECISION NOT NULL,
    peak_db DOUBLE PRECISION NOT NULL,
    movement_state TEXT NOT NULL,
    audio_path TEXT,
    spectrogram_path TEXT,
    model_name TEXT NOT NULL DEFAULT 'yamnet-onnx',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_events_label ON events (label);
"""


class EventStore:
    def __init__(self, database_url: str) -> None:
        self.database_url = database_url
        self._pool: asyncpg.Pool | None = None

    async def connect(self) -> None:
        EVENTS_DIR.mkdir(parents=True, exist_ok=True)
        self._pool = await asyncpg.create_pool(self.database_url, min_size=1, max_size=5)
        async with self._pool.acquire() as conn:
            await conn.execute(SCHEMA_SQL)

    async def close(self) -> None:
        if self._pool is not None:
            await self._pool.close()
            self._pool = None

    async def save_event(
        self,
        event: TrackedEvent,
        audio: np.ndarray | None,
        sample_rate: int,
        mel_spectrogram: np.ndarray | None,
        model_name: str = "yamnet-onnx",
    ) -> EventRecord:
        if self._pool is None:
            raise RuntimeError("Event store not connected")

        event_dir = EVENTS_DIR / event.id
        event_dir.mkdir(parents=True, exist_ok=True)

        audio_path: str | None = None
        spectrogram_path: str | None = None

        if audio is not None and audio.size > 0:
            audio_file = event_dir / "snippet.wav"
            sf.write(audio_file, audio, sample_rate)
            audio_path = str(audio_file)

        if mel_spectrogram is not None and mel_spectrogram.size > 0:
            spec_file = event_dir / "spectrogram.png"
            self._save_spectrogram(mel_spectrogram, spec_file)
            spectrogram_path = str(spec_file)

        record = EventRecord(
            id=event.id,
            timestamp=event.started_at,
            label=event.label,
            confidence=event.confidence,
            duration=event.duration,
            peak_db=event.peak_db,
            movement_state=str(event.movement_state),
            audio_path=audio_path,
            spectrogram_path=spectrogram_path,
            model_name=model_name,
            metadata=event.to_metadata(),
        )

        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO events (
                    id, timestamp, label, confidence, duration, peak_db,
                    movement_state, audio_path, spectrogram_path, model_name, metadata
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
                ON CONFLICT (id) DO UPDATE SET
                    confidence = EXCLUDED.confidence,
                    duration = EXCLUDED.duration,
                    peak_db = EXCLUDED.peak_db,
                    movement_state = EXCLUDED.movement_state,
                    audio_path = EXCLUDED.audio_path,
                    spectrogram_path = EXCLUDED.spectrogram_path,
                    metadata = EXCLUDED.metadata
                """,
                record.id,
                record.timestamp,
                record.label,
                record.confidence,
                record.duration,
                record.peak_db,
                record.movement_state,
                record.audio_path,
                record.spectrogram_path,
                record.model_name,
                json.dumps(record.metadata),
            )

        return record

    async def list_events(
        self,
        label: str | None = None,
        search: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[EventRecord], int]:
        if self._pool is None:
            raise RuntimeError("Event store not connected")

        clauses = ["TRUE"]
        params: list[object] = []
        if label:
            params.append(label)
            clauses.append(f"label = ${len(params)}")
        if search:
            params.append(f"%{search}%")
            clauses.append(f"(id ILIKE ${len(params)} OR label ILIKE ${len(params)})")

        where = " AND ".join(clauses)
        async with self._pool.acquire() as conn:
            total = await conn.fetchval(f"SELECT COUNT(*) FROM events WHERE {where}", *params)
            rows = await conn.fetch(
                f"""
                SELECT id, timestamp, label, confidence, duration, peak_db,
                       movement_state, audio_path, spectrogram_path, model_name, metadata
                FROM events
                WHERE {where}
                ORDER BY timestamp DESC
                LIMIT ${len(params) + 1} OFFSET ${len(params) + 2}
                """,
                *params,
                limit,
                offset,
            )

        events = [self._row_to_record(row) for row in rows]
        return events, int(total or 0)

    async def get_event(self, event_id: str) -> EventRecord | None:
        if self._pool is None:
            raise RuntimeError("Event store not connected")

        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                """
                SELECT id, timestamp, label, confidence, duration, peak_db,
                       movement_state, audio_path, spectrogram_path, model_name, metadata
                FROM events
                WHERE id = $1
                """,
                event_id,
            )

        if row is None:
            return None
        return self._row_to_record(row)

    @staticmethod
    def _row_to_record(row: asyncpg.Record) -> EventRecord:
        raw_metadata = row["metadata"]
        # asyncpg returns jsonb as a JSON string unless a codec is registered
        if isinstance(raw_metadata, str):
            metadata = json.loads(raw_metadata)
        else:
            metadata = dict(raw_metadata or {})
        return EventRecord(
            id=row["id"],
            timestamp=row["timestamp"],
            label=row["label"],
            confidence=row["confidence"],
            duration=row["duration"],
            peak_db=row["peak_db"],
            movement_state=row["movement_state"],
            audio_path=row["audio_path"],
            spectrogram_path=row["spectrogram_path"],
            model_name=row["model_name"],
            metadata=metadata,
        )

    @staticmethod
    def _save_spectrogram(mel_db: np.ndarray, path: Path) -> None:
        normalized = (mel_db - mel_db.min()) / (mel_db.max() - mel_db.min() + 1e-6)
        rgba = np.zeros((normalized.shape[0], normalized.shape[1], 4), dtype=np.uint8)
        rgba[..., 0] = (normalized * 40).astype(np.uint8)
        rgba[..., 1] = (normalized * 90).astype(np.uint8)
        rgba[..., 2] = (80 + normalized * 175).astype(np.uint8)
        rgba[..., 3] = 255
        image = Image.fromarray(np.flipud(rgba), mode="RGBA")
        image.save(path)
