from __future__ import annotations

import sounddevice as sd

from eko.events.schemas import AudioDevice

# Names that indicate an external recorder / interface worth preferring
# over the built-in microphone (Zoom H5 in USB audio interface mode, etc.).
PREFERRED_KEYWORDS = (
    "zoom",
    "h5",
    "h6",
    "h4",
    "tascam",
    "usb audio",
    "usb microphone",
    "recorder",
    "scarlett",
    "focusrite",
    "rode",
    "yeti",
    "interface",
)


def _default_input_index() -> int | None:
    try:
        index = sd.default.device[0]
    except Exception:
        return None
    if isinstance(index, int) and index >= 0:
        return index
    return None


def list_input_devices() -> list[AudioDevice]:
    default_index = _default_input_index()
    devices: list[AudioDevice] = []
    hostapis = sd.query_hostapis()
    for index, device in enumerate(sd.query_devices()):
        if device["max_input_channels"] <= 0:
            continue
        hostapi_name = hostapis[device["hostapi"]]["name"]
        name_lower = str(device["name"]).lower()
        devices.append(
            AudioDevice(
                index=index,
                name=f"{device['name']} ({hostapi_name})",
                channels=int(device["max_input_channels"]),
                default_sample_rate=float(device["default_samplerate"]),
                is_default=index == default_index,
                recommended=any(keyword in name_lower for keyword in PREFERRED_KEYWORDS),
            )
        )
    return devices


def pick_preferred_device() -> int | None:
    """Prefer an external recorder/interface; fall back to the system default."""
    for device in list_input_devices():
        if device.recommended:
            return device.index
    return None


def refresh_devices() -> None:
    """Re-scan audio hardware so hot-plugged recorders appear.

    PortAudio caches the device list at init; a terminate/initialize cycle is
    the only way to refresh it. Only safe while no stream is open.
    """
    sd._terminate()
    sd._initialize()
