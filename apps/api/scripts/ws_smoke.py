"""Quick realtime smoke test: counts WS message types over a few seconds."""

from __future__ import annotations

import asyncio
import json
import sys
from collections import Counter

import websockets


async def main(duration: float = 5.0) -> None:
    counts: Counter[str] = Counter()
    async with websockets.connect("ws://localhost:8000/ws") as ws:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + duration
        while loop.time() < deadline:
            try:
                raw = await asyncio.wait_for(ws.recv(), timeout=deadline - loop.time())
            except TimeoutError:
                break
            message = json.loads(raw)
            counts[message.get("type", "?")] += 1

    total = sum(counts.values())
    print(f"received {total} messages in {duration:.1f}s ({total / duration:.1f}/s)")
    for key, value in counts.most_common():
        print(f"  {key}: {value} ({value / duration:.1f}/s)")

    if counts.get("waveform", 0) < duration * 5:
        print("FAIL: waveform rate too low for realtime")
        sys.exit(1)
    if counts.get("detection", 0) < duration:
        print("FAIL: detection rate too low")
        sys.exit(1)
    print("OK: realtime stream healthy")


if __name__ == "__main__":
    asyncio.run(main())
