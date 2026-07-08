from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

import msgspec
import uvicorn
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response

from eko.api.pipeline import Pipeline
from eko.api.ws_hub import WebSocketHub
from eko.audio.devices import list_input_devices, refresh_devices
from eko.config import get_settings
from eko.events.schemas import (
    EventsResponse,
    HealthResponse,
)
from eko.storage.store import EventStore

hub = WebSocketHub()
settings = get_settings()
store = EventStore(settings.database_url)
pipeline = Pipeline(settings=settings, store=store, broadcast=hub.broadcast)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await store.connect()
    pipeline.set_loop(asyncio.get_running_loop())
    yield
    pipeline.stop_capture()
    await store.close()


app = FastAPI(title="EKO API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def encode(obj) -> Response:  # noqa: ANN001
    return Response(content=msgspec.json.encode(obj), media_type="application/json")


@app.get("/api/health")
async def health() -> Response:
    return encode(
        HealthResponse(
            status="ok",
            streaming=pipeline.is_streaming,
            model_loaded=pipeline.model_loaded,
        )
    )


@app.get("/api/devices")
async def devices(refresh: bool = False) -> Response:
    if refresh and not pipeline.is_streaming:
        # Re-scan so hot-plugged recorders (Zoom H5 etc.) show up.
        refresh_devices()
    return encode(list_input_devices())


@app.post("/api/capture/start")
async def start_capture(payload: dict) -> Response:
    device_index = payload.get("device_index")
    pipeline.start_capture(device_index=device_index)
    return encode({"status": "streaming", "device_index": device_index})


@app.post("/api/capture/stop")
async def stop_capture() -> Response:
    pipeline.stop_capture()
    return encode({"status": "stopped"})


@app.get("/api/events")
async def get_events(
    label: str | None = None,
    search: str | None = None,
    limit: int = Query(default=100, le=500),
    offset: int = Query(default=0, ge=0),
) -> Response:
    events, total = await store.list_events(label=label, search=search, limit=limit, offset=offset)
    return encode(EventsResponse(events=events, total=total))


@app.get("/api/events/{event_id}")
async def get_event(event_id: str) -> Response:
    event = await store.get_event(event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    return encode(event)


@app.get("/api/events/{event_id}/audio")
async def get_event_audio(event_id: str):
    event = await store.get_event(event_id)
    if event is None or not event.audio_path:
        raise HTTPException(status_code=404, detail="Audio not found")
    path = Path(event.audio_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Audio file missing")
    return FileResponse(path, media_type="audio/wav", filename=f"{event_id}.wav")


@app.get("/api/events/{event_id}/spectrogram.png")
async def get_event_spectrogram(event_id: str):
    event = await store.get_event(event_id)
    if event is None or not event.spectrogram_path:
        raise HTTPException(status_code=404, detail="Spectrogram not found")
    path = Path(event.spectrogram_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Spectrogram file missing")
    return FileResponse(path, media_type="image/png")


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await hub.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await hub.disconnect(websocket)


def main() -> None:
    uvicorn.run(
        "eko.api.main:app",
        host=settings.host,
        port=settings.port,
        reload=False,
    )


if __name__ == "__main__":
    main()
