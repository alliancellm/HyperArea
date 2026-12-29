from __future__ import annotations

import socket
import struct
import threading
from typing import Callable, Optional

from config import NetworkConfig

MAX_MESSAGE_BYTES = 4 * 1024 * 1024


def _recv_exact(conn: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = conn.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("Peer closed connection before completing frame")
        buf.extend(chunk)
    return bytes(buf)


class TcpMessageServer:
    """Listens on TCP 49111 for 4-byte big-endian length-prefixed JSON messages."""

    def __init__(self, on_message: Callable[[str], None]) -> None:
        self._on_message = on_message
        self._stop_event = threading.Event()
        self._sock: Optional[socket.socket] = None
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        self._stop_event.clear()
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("0.0.0.0", NetworkConfig.TCP_MESSAGE_PORT))
        sock.listen(32)
        sock.settimeout(1.0)
        self._sock = sock
        self._thread = threading.Thread(target=self._accept_loop, name="tcp-msg-server", daemon=True)
        self._thread.start()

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
                header = _recv_exact(conn, 4)
                (length,) = struct.unpack("!I", header)
                if length <= 0 or length > MAX_MESSAGE_BYTES:
                    return
                payload = _recv_exact(conn, length).decode("utf-8")
                self._on_message(payload)
            except Exception as exc:
                from central_logger import clog
                clog.warn("PY:TcpMsg", f"Incoming TCP message frame failed: {exc}")
                return


def send_tcp_message(ip_address: str, payload: str, timeout: float = 8.0) -> bool:
    data = payload.encode("utf-8")
    frame = struct.pack("!I", len(data)) + data
    try:
        with socket.create_connection((ip_address, NetworkConfig.TCP_MESSAGE_PORT), timeout=timeout) as sock:
            sock.sendall(frame)
        return True
    except OSError:
        return False
