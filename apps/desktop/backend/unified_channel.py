from __future__ import annotations

import json
import os
import pty
import re
import select
import shutil
import socket
import struct
import subprocess
import threading
from datetime import datetime
from pathlib import Path
from typing import Callable, Dict, List, Optional

from central_logger import clog
from config import NetworkConfig
from signal_crypto import SignalProtocolEngine

MAX_FRAME_BYTES = 4 * 1024 * 1024
_ANSI_RE = re.compile(r"\x1b(?:\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()][A-Z0-9]|[=>78c])")


def _clean_terminal_text(text: str) -> str:
    cleaned = _ANSI_RE.sub("", text)
    return cleaned.replace("\r\n", "\n").replace("\r", "")


def _recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("Unified channel closed")
        buf.extend(chunk)
    return bytes(buf)


def send_unified_packet(
    target_ip: str,
    target_uid: str,
    target_bundle: str,
    signal_engine: SignalProtocolEngine,
    packet: dict,
    timeout: float = 8.0,
) -> bool:
    try:
        raw = json.dumps(packet, ensure_ascii=False).encode("utf-8")
        encrypted = signal_engine.encrypt_for_peer(target_uid, target_bundle, raw).encode("utf-8")
        frame = struct.pack("!I", len(encrypted)) + encrypted
        with socket.create_connection((target_ip, NetworkConfig.DATA_TRANSFER_PORT), timeout=timeout) as sock:
            sock.sendall(frame)
        return True
    except Exception as exc:
        clog.warn("PY:Unified", f"send_unified_packet failed ({packet.get('type')}) -> {target_ip}: {exc}")
        return False


def get_linux_drives() -> List[dict]:
    drives: List[dict] = []
    seen_mounts = set()
    candidates = [("/", "Sistem Kökü (/)", "Yerel Disk"), (str(Path.home()), "Ev Klasörü (~)", "Kullanıcı")]

    try:
        with open("/proc/mounts", "r", encoding="utf-8") as fh:
            for line in fh:
                parts = line.split()
                if len(parts) < 3:
                    continue
                dev, mount, fstype = parts[0], parts[1], parts[2]
                if not dev.startswith("/dev/"):
                    continue
                if fstype in ("squashfs", "tmpfs", "devtmpfs"):
                    continue
                if mount not in ("/",) and (mount.startswith("/mnt/") or mount.startswith("/media/") or mount.startswith("/run/media/")):
                    candidates.append((mount, Path(mount).name or mount, "Harici Disk"))
    except OSError:
        pass

    for mount, label, dtype in candidates:
        if mount in seen_mounts or not os.path.exists(mount):
            continue
        seen_mounts.add(mount)
        try:
            usage = shutil.disk_usage(mount)
            drives.append(
                {
                    "letter": mount,
                    "label": label,
                    "type": dtype,
                    "usedSpace": usage.used,
                    "totalSpace": usage.total,
                }
            )
        except OSError:
            continue
    return drives


def get_directory_content(dir_path: str) -> dict:
    try:
        p = Path(dir_path or str(Path.home())).expanduser()
        entries: List[dict] = []
        with os.scandir(p) as it:
            for entry in it:
                try:
                    st = entry.stat(follow_symlinks=False)
                    dt_mod = datetime.fromtimestamp(st.st_mtime)
                    dt_crt = datetime.fromtimestamp(getattr(st, "st_birthtime", st.st_ctime))
                    mtime = dt_mod.strftime("%Y-%m-%d %H:%M:%S")
                    mtime_iso = dt_mod.isoformat()
                    ctime_iso = dt_crt.isoformat()
                    if entry.is_dir(follow_symlinks=False):
                        entries.append(
                            {
                                "Name": entry.name,
                                "Type": "folder",
                                "Path": str(Path(entry.path)),
                                "LastModified": mtime,
                                "LastWriteTime": mtime_iso,
                                "CreationTime": ctime_iso,
                            }
                        )
                    else:
                        entries.append(
                            {
                                "Name": entry.name,
                                "Type": "file",
                                "Extension": Path(entry.name).suffix.lower(),
                                "Path": str(Path(entry.path)),
                                "Size": st.st_size,
                                "LastModified": mtime,
                                "LastWriteTime": mtime_iso,
                                "CreationTime": ctime_iso,
                            }
                        )
                except OSError:
                    continue
        entries.sort(key=lambda x: (x["Type"] != "folder", x["Name"].lower()))
        return {"ok": True, "path": str(p), "entries": entries}
    except Exception as exc:
        return {"ok": False, "path": dir_path, "error": str(exc), "entries": []}


class RemotePtyManager:
    """Manages interactive Linux PTY (/bin/bash) sessions per requesting peer UID."""

    def __init__(self, on_output: Callable[[str, str], None]) -> None:
        self._on_output = on_output
        self._lock = threading.Lock()
        self._sessions: Dict[str, dict] = {}

    def start_session(self, peer_uid: str) -> None:
        with self._lock:
            if peer_uid in self._sessions:
                return
            master_fd, slave_fd = pty.openpty()
            bash_path = "/bin/bash" if os.path.exists("/bin/bash") else "/bin/sh"
            cmd = [bash_path, "--norc", "--noprofile", "-i"] if bash_path.endswith("bash") else [bash_path, "-i"]
            env = {
                **os.environ,
                "TERM": "dumb",
                "PS1": r"\u@\h:\w\$ ",
                "NO_COLOR": "1",
                "CLICOLOR": "0",
            }
            proc = subprocess.Popen(
                cmd,
                stdin=slave_fd,
                stdout=slave_fd,
                stderr=slave_fd,
                close_fds=True,
                env=env,
            )
            os.close(slave_fd)
            stop_ev = threading.Event()
            self._sessions[peer_uid] = {"fd": master_fd, "proc": proc, "stop": stop_ev}
            threading.Thread(target=self._read_loop, args=(peer_uid, master_fd, stop_ev), daemon=True).start()

    def write(self, peer_uid: str, data: str) -> None:
        with self._lock:
            sess = self._sessions.get(peer_uid)
        if not sess:
            self.start_session(peer_uid)
            with self._lock:
                sess = self._sessions.get(peer_uid)
        if sess:
            try:
                os.write(sess["fd"], data.encode("utf-8"))
            except OSError:
                self.close_session(peer_uid)

    def close_session(self, peer_uid: str) -> None:
        with self._lock:
            sess = self._sessions.pop(peer_uid, None)
        if not sess:
            return
        sess["stop"].set()
        try:
            os.close(sess["fd"])
        except OSError:
            pass
        try:
            sess["proc"].terminate()
        except OSError:
            pass

    def close_all(self) -> None:
        with self._lock:
            uids = list(self._sessions.keys())
        for uid in uids:
            self.close_session(uid)

    def _read_loop(self, peer_uid: str, master_fd: int, stop_ev: threading.Event) -> None:
        while not stop_ev.is_set():
            try:
                r, _, _ = select.select([master_fd], [], [], 0.25)
                if not r:
                    continue
                chunk = os.read(master_fd, 4096)
                if not chunk:
                    break
                text = _clean_terminal_text(chunk.decode("utf-8", errors="replace"))
                if text:
                    self._on_output(peer_uid, text)
            except OSError:
                break
        self.close_session(peer_uid)


class UnifiedChannelServer:
    """Listens on TCP 49141 for Signal-encrypted Remote Explorer, Terminal, Call & Desktop packets."""

    def __init__(
        self,
        signal_engine: SignalProtocolEngine,
        on_packet: Callable[[str, dict], None],
    ) -> None:
        self._signal = signal_engine
        self._on_packet = on_packet
        self._stop_event = threading.Event()
        self._sock: Optional[socket.socket] = None

    def start(self) -> None:
        self._stop_event.clear()
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("0.0.0.0", NetworkConfig.DATA_TRANSFER_PORT))
        sock.listen(32)
        sock.settimeout(1.0)
        self._sock = sock
        threading.Thread(target=self._accept_loop, name="unified-channel-server", daemon=True).start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._sock:
            try:
                self._sock.close()
            except OSError:
                pass
            self._sock = None

    def _accept_loop(self) -> None:
        while not self._stop_event.is_set() and self._sock:
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            threading.Thread(target=self._handle_client, args=(conn,), daemon=True).start()

    def _handle_client(self, conn: socket.socket) -> None:
        with conn:
            conn.settimeout(15.0)
            try:
                (length,) = struct.unpack("!I", _recv_exact(conn, 4))
                if length <= 0 or length > MAX_FRAME_BYTES:
                    return
                env_json = _recv_exact(conn, length).decode("utf-8")
                sender_uid, plaintext = self._signal.decrypt_from_peer(env_json)
                packet = json.loads(plaintext.decode("utf-8"))
                self._on_packet(sender_uid, packet)
            except Exception as exc:
                clog.warn("PY:UnifiedServer", f"Failed to decode unified packet: {exc}")
                return
