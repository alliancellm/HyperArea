from __future__ import annotations

import shutil
import subprocess
import threading
from pathlib import Path
from typing import Callable, Optional

ICON_PATH = Path(__file__).resolve().parent.parent / "resources" / "logo.png"


def send_actionable_notification(
    title: str,
    body: str,
    on_accept: Optional[Callable[[], None]] = None,
    on_reject: Optional[Callable[[], None]] = None,
    accept_label: str = "Kabul Et",
    reject_label: str = "Reddet",
    urgency: str = "critical",
) -> bool:
    """Shows a native KDE/freedesktop notification with Accept/Reject buttons via notify-send."""
    if not shutil.which("notify-send"):
        return False

    def _run() -> None:
        cmd = [
            "notify-send",
            "-a", "HyperArea",
            "-u", urgency,
            "-A", f"accept={accept_label}",
            "-A", f"reject={reject_label}",
        ]
        if ICON_PATH.exists():
            cmd.extend(["-i", str(ICON_PATH)])
        cmd.extend([title, body])
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            choice = (proc.stdout or "").strip()
            if choice == "accept" and on_accept:
                on_accept()
            elif choice == "reject" and on_reject:
                on_reject()
        except (OSError, subprocess.SubprocessError) as exc:
            from central_logger import clog
            clog.warn("PY:Notify", f"notify-send invocation ended without user action: {exc}")

    threading.Thread(target=_run, name="kde-notify-action", daemon=True).start()
    return True
