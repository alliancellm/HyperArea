from __future__ import annotations

import getpass
import hashlib
import json
import os
import socket
import uuid
from dataclasses import asdict, dataclass
from pathlib import Path


class NetworkConfig:
    BUFFER_SIZE = 9 * 1024 * 1024
    TCP_MESSAGE_PORT = 49111
    DISCOVERY_PORT = 49121
    FILE_TRANSFER_PORT = 49131
    DATA_TRANSFER_PORT = 49141


def get_data_dir() -> Path:
    base = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share"))
    path = base / "hyperarea"
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_cache_dir() -> Path:
    base = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache"))
    path = base / "hyperarea"
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_default_downloads_dir() -> Path:
    path = Path(os.environ.get("HYPERAREA_DOWNLOADS_DIR", Path.home() / "Downloads" / "HyperArea"))
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError:
        return Path("/tmp") / "HyperAreaDownloads"
    return path


def generate_user_uid() -> str:
    seed = f"{socket.gethostname()}:{getpass.getuser()}:{uuid.getnode()}"
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:24].upper()


@dataclass
class AppSettings:
    uid: str
    username: str
    about: str = "HyperArea Linux"
    ip: str = ""
    downloads_dir: str = ""
    selected_camera_id: str = ""
    selected_mic_id: str = ""
    selected_speaker_id: str = ""

    @classmethod
    def load(cls) -> "AppSettings":
        cfg_file = get_data_dir() / "settings.json"
        if cfg_file.exists():
            try:
                raw = json.loads(cfg_file.read_text(encoding="utf-8"))
                return cls(
                    uid=raw.get("uid") or generate_user_uid(),
                    username=raw.get("username") or f"{getpass.getuser()}@{socket.gethostname()}",
                    about=raw.get("about", "HyperArea Linux"),
                    ip=raw.get("ip", ""),
                    downloads_dir=raw.get("downloads_dir") or str(get_default_downloads_dir()),
                    selected_camera_id=raw.get("selected_camera_id", ""),
                    selected_mic_id=raw.get("selected_mic_id", ""),
                    selected_speaker_id=raw.get("selected_speaker_id", ""),
                )
            except (OSError, ValueError, KeyError) as exc:
                import sys
                print(f"[HyperArea:Config] Invalid settings.json ({exc}); recreating defaults.", file=sys.stderr)

        settings = cls(
            uid=generate_user_uid(),
            username=f"{getpass.getuser()}@{socket.gethostname()}",
            about="HyperArea Linux",
            ip="",
            downloads_dir=str(get_default_downloads_dir()),
        )
        settings.save()
        return settings

    def save(self) -> None:
        cfg_file = get_data_dir() / "settings.json"
        cfg_file.write_text(json.dumps(asdict(self), indent=2, ensure_ascii=False), encoding="utf-8")
