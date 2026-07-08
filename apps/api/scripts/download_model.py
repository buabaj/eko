from __future__ import annotations

import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS_DIR = ROOT / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

CLASS_MAP_URL = (
    "https://raw.githubusercontent.com/tensorflow/models/master/research/audioset/yamnet/yamnet_class_map.csv"
)
MODEL_URL = (
    "https://huggingface.co/zeropointnine/yamnet-onnx/resolve/main/yamnet.onnx"
)


def download(url: str, destination: Path) -> None:
    if destination.exists():
        print(f"exists: {destination}")
        return
    print(f"downloading {url} -> {destination}")
    urllib.request.urlretrieve(url, destination)


def main() -> None:
    download(CLASS_MAP_URL, MODELS_DIR / "yamnet_class_map.csv")
    try:
        download(MODEL_URL, MODELS_DIR / "yamnet.onnx")
    except Exception as exc:
        print(f"warning: could not download YAMNet ONNX ({exc}); spectral fallback will be used")


if __name__ == "__main__":
    main()
