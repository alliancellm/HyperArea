from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Dict, List


def _list_v4l2_cameras() -> List[dict]:
    cameras: List[dict] = []
    seen_names = set()
    v4l_dir = Path("/sys/class/video4linux")
    if not v4l_dir.exists():
        return cameras
    for dev in sorted(v4l_dir.glob("video*")):
        name_file = dev / "name"
        if not name_file.exists():
            continue
        try:
            label = name_file.read_text(encoding="utf-8", errors="ignore").strip()
            if not label or label in seen_names:
                continue
            seen_names.add(label)
            cameras.append({"deviceId": f"/dev/{dev.name}", "label": label})
        except OSError:
            continue
    return cameras


def _list_pactl(kind: str, skip_monitors: bool = False) -> List[dict]:
    items: List[dict] = []
    try:
        out = subprocess.check_output(["pactl", "-f", "json", "list", kind], text=True, timeout=3)
        data = json.loads(out)
        for entry in data:
            name = entry.get("name", "")
            if skip_monitors and (".monitor" in name or entry.get("monitor_source")):
                continue
            desc = entry.get("description") or entry.get("properties", {}).get("device.description") or name
            if name:
                items.append({"deviceId": name, "label": desc})
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        from central_logger import clog
        clog.warn("PY:MediaDevices", f"pactl enumeration skipped for {kind}: {exc}")
    return items


def get_native_media_devices() -> Dict[str, List[dict]]:
    return {
        "cameras": _list_v4l2_cameras(),
        "mics": _list_pactl("sources", skip_monitors=True),
        "speakers": _list_pactl("sinks", skip_monitors=False),
    }
