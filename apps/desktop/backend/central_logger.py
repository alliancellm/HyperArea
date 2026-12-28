from __future__ import annotations

import logging
import sys
import threading
import traceback
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Optional

from config import get_data_dir


def get_log_file_path() -> Path:
    project_logs = Path(__file__).resolve().parent.parent / "logs"
    try:
        project_logs.mkdir(parents=True, exist_ok=True)
        test_file = project_logs / ".write_test"
        test_file.touch(exist_ok=True)
        test_file.unlink(missing_ok=True)
        return project_logs / "hyperarea.log"
    except OSError:
        fallback = get_data_dir() / "hyperarea.log"
        fallback.parent.mkdir(parents=True, exist_ok=True)
        return fallback


class CentralLogger:
    def __init__(self) -> None:
        self.log_path = get_log_file_path()
        self._logger = logging.getLogger("hyperarea.central")
        self._logger.setLevel(logging.DEBUG)
        self._logger.propagate = False

        if not self._logger.handlers:
            handler = RotatingFileHandler(
                self.log_path,
                maxBytes=5 * 1024 * 1024,
                backupCount=3,
                encoding="utf-8",
            )
            fmt = logging.Formatter(
                fmt="[%(asctime)s.%(msecs)03d] [%(levelname)s] %(message)s",
                datefmt="%Y-%m-%d %H:%M:%S",
            )
            handler.setFormatter(fmt)
            self._logger.addHandler(handler)

        self._install_global_hooks()

    def _install_global_hooks(self) -> None:
        def _sys_hook(exc_type, exc_val, exc_tb) -> None:
            tb = "".join(traceback.format_exception(exc_type, exc_val, exc_tb)).strip()
            self._logger.error("[PY:Uncaught] %s", tb)

        def _thread_hook(args: threading.ExceptHookArgs) -> None:
            tb = "".join(
                traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback)
            ).strip()
            tname = args.thread.name if args.thread else "unknown"
            self._logger.error("[PY:Thread:%s] %s", tname, tb)

        sys.excepthook = _sys_hook
        threading.excepthook = _thread_hook

    def info(self, source: str, msg: str) -> None:
        self._logger.info("[%s] %s", source, msg)

    def warn(self, source: str, msg: str) -> None:
        self._logger.warning("[%s] %s", source, msg)

    def error(self, source: str, msg: str, exc: Optional[BaseException] = None) -> None:
        if exc is not None:
            tb = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__)).strip()
            self._logger.error("[%s] %s\n%s", source, msg, tb)
        else:
            self._logger.error("[%s] %s", source, msg)

    def log_js(self, level: str, page: str, source: str, message: str, detail: str = "") -> None:
        lvl = (level or "INFO").upper()
        full = f"[JS:{page}:{source}] {message}"
        if detail:
            full += f" | {detail}"
        if lvl in ("ERROR", "FATAL", "CRITICAL"):
            self._logger.error(full)
        elif lvl in ("WARN", "WARNING"):
            self._logger.warning(full)
        else:
            self._logger.info(full)


clog = CentralLogger()
