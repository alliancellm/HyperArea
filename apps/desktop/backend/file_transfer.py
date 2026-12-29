from __future__ import annotations

import base64
import json
import os
import socket
import struct
import threading
import time
from pathlib import Path
from typing import Callable, Dict, List, Optional

from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

from central_logger import clog
from config import NetworkConfig
from signal_crypto import SignalProtocolEngine

CHUNK_SIZE = 256 * 1024


def _send_json_frame(sock: socket.socket, obj: dict) -> None:
    data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    sock.sendall(struct.pack("!I", len(data)) + data)


def _recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("Connection closed during file transfer")
        buf.extend(chunk)
    return bytes(buf)


def _recv_json_frame(sock: socket.socket) -> dict:
    (length,) = struct.unpack("!I", _recv_exact(sock, 4))
    if length <= 0 or length > 2 * 1024 * 1024:
        raise ValueError(f"Invalid header length: {length}")
    return json.loads(_recv_exact(sock, length).decode("utf-8"))


class PendingRequestManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._events: Dict[str, threading.Event] = {}
        self._results: Dict[str, bool] = {}

    def register(self, message_id: str) -> threading.Event:
        with self._lock:
            ev = self._events.get(message_id)
            if ev is None:
                ev = threading.Event()
                self._events[message_id] = ev
            if message_id in self._results:
                ev.set()
            return ev

    def resolve(self, message_id: str, accepted: bool) -> None:
        with self._lock:
            self._results[message_id] = accepted
            ev = self._events.get(message_id)
        if ev:
            ev.set()

    def wait(self, message_id: str, timeout: float = 90.0) -> bool:
        ev = self.register(message_id)
        ev.wait(timeout)
        with self._lock:
            self._events.pop(message_id, None)
            return self._results.pop(message_id, False)


class FileTransferServer:
    """Listens on TCP 49131 for incoming file transfers encrypted via Signal X25519 ECDH + AES-256-CTR."""

    def __init__(
        self,
        signal_engine: SignalProtocolEngine,
        downloads_dir: Callable[[], Path],
        pending_requests: PendingRequestManager,
        on_incoming_request: Callable[[str, str, List[dict]], None],
        on_progress: Callable[[str, int, int, int], None],
        on_complete: Callable[[str, bool, str, str], None],
    ) -> None:
        self._signal = signal_engine
        self._downloads_dir = downloads_dir
        self._pending = pending_requests
        self._on_incoming_request = on_incoming_request
        self._on_progress = on_progress
        self._on_complete = on_complete
        self._stop_event = threading.Event()
        self._sock: Optional[socket.socket] = None

    def start(self) -> None:
        self._stop_event.clear()
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("0.0.0.0", NetworkConfig.FILE_TRANSFER_PORT))
        sock.listen(16)
        sock.settimeout(1.0)
        self._sock = sock
        threading.Thread(target=self._accept_loop, name="file-transfer-server", daemon=True).start()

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
        message_id = ""
        with conn:
            conn.settimeout(90.0)
            try:
                handshake = _recv_json_frame(conn)
                message_id = handshake["messageId"]
                sender_uid = handshake["senderUID"]
                files_meta = handshake["files"]
                encrypted = bool(handshake.get("encrypted", False))
                auto_accept = bool(handshake.get("autoAccept", False))

                decryptor = None
                if encrypted:
                    aes_key = self._signal.derive_file_key_from_ephemeral(handshake["ephemeralPub"])
                    aes_iv = base64.b64decode(handshake["iv"])
                    decryptor = Cipher(algorithms.AES(aes_key), modes.CTR(aes_iv)).decryptor()

                if auto_accept:
                    accepted = True
                else:
                    self._on_incoming_request(sender_uid, message_id, files_meta)
                    accepted = self._pending.wait(message_id, timeout=90.0)
                _send_json_frame(conn, {"accepted": accepted})
                if not accepted:
                    self._on_complete(message_id, False, "Transfer reddedildi.", "")
                    return

                out_dir = self._downloads_dir()
                out_dir.mkdir(parents=True, exist_ok=True)

                total_bytes = sum(int(f.get("size", 0)) for f in files_meta) or 1
                transferred = 0
                last_saved_path = ""
                last_emit = 0.0

                for fmeta in files_meta:
                    safe_name = Path(fmeta["name"]).name
                    target = out_dir / safe_name
                    stem, suffix = target.stem, target.suffix
                    counter = 1
                    while target.exists():
                        target = out_dir / f"{stem}_{counter}{suffix}"
                        counter += 1

                    remaining = int(fmeta["size"])
                    with target.open("wb") as fh:
                        while remaining > 0:
                            chunk = conn.recv(min(CHUNK_SIZE, remaining))
                            if not chunk:
                                raise ConnectionError("Dosya aktarımı yarıda kesildi")
                            out_chunk = decryptor.update(chunk) if decryptor else chunk
                            fh.write(out_chunk)
                            remaining -= len(chunk)
                            transferred += len(chunk)
                            now = time.monotonic()
                            if now - last_emit >= 0.15 or remaining == 0:
                                pct = min(100, int((transferred * 100) / total_bytes))
                                self._on_progress(message_id, transferred, total_bytes, pct)
                                last_emit = now
                    last_saved_path = str(target)

                self._on_complete(message_id, True, "Dosya alındı.", last_saved_path)
            except Exception as exc:
                clog.error("PY:FileServer", f"Incoming file transfer failed (msg={message_id})", exc)
                if message_id:
                    self._on_complete(message_id, False, str(exc), "")


def send_files_to_peer(
    file_paths: List[str],
    target_ip: str,
    sender_uid: str,
    message_id: str,
    is_secure: bool,
    receiver_bundle_json: Optional[str],
    signal_engine: SignalProtocolEngine,
    on_response: Callable[[str, bool], None],
    on_progress: Callable[[str, int, int, int], None],
    on_complete: Callable[[str, bool, str, str], None],
    auto_accept: bool = False,
    cancel_event: Optional[threading.Event] = None,
) -> None:
    try:
        files_meta = []
        valid_paths: List[Path] = []
        for p_str in file_paths:
            p = Path(p_str)
            if p.is_file():
                valid_paths.append(p)
                files_meta.append({"name": p.name, "size": p.stat().st_size})
        if not valid_paths:
            on_complete(message_id, False, "Gönderilecek geçerli dosya bulunamadı.", "")
            return

        handshake: dict = {
            "messageId": message_id,
            "senderUID": sender_uid,
            "files": files_meta,
            "encrypted": is_secure,
            "autoAccept": auto_accept,
        }

        encryptor = None
        if is_secure:
            if not receiver_bundle_json:
                on_complete(message_id, False, "Alıcının Signal anahtar paketi eksik.", "")
                return
            aes_key, eph_pub_b64 = signal_engine.derive_file_key_for_peer(receiver_bundle_json)
            aes_iv = os.urandom(16)
            handshake["ephemeralPub"] = eph_pub_b64
            handshake["iv"] = base64.b64encode(aes_iv).decode("ascii")
            encryptor = Cipher(algorithms.AES(aes_key), modes.CTR(aes_iv)).encryptor()

        with socket.create_connection((target_ip, NetworkConfig.FILE_TRANSFER_PORT), timeout=15.0) as sock:
            sock.settimeout(90.0)
            _send_json_frame(sock, handshake)
            resp = _recv_json_frame(sock)
            accepted = bool(resp.get("accepted", False))
            on_response(message_id, accepted)
            if not accepted:
                on_complete(message_id, False, "Alıcı transferi reddetti.", "")
                return

            total_bytes = sum(p.stat().st_size for p in valid_paths) or 1
            transferred = 0
            last_emit = 0.0

            for p in valid_paths:
                with p.open("rb") as fh:
                    while True:
                        if cancel_event is not None and cancel_event.is_set():
                            raise InterruptedError("Gönderim kullanıcı tarafından iptal edildi.")
                        chunk = fh.read(CHUNK_SIZE)
                        if not chunk:
                            break
                        out_chunk = encryptor.update(chunk) if encryptor else chunk
                        sock.sendall(out_chunk)
                        transferred += len(chunk)
                        now = time.monotonic()
                        if now - last_emit >= 0.15 or transferred == total_bytes:
                            pct = min(100, int((transferred * 100) / total_bytes))
                            on_progress(message_id, transferred, total_bytes, pct)
                            last_emit = now

        on_complete(message_id, True, "Dosya gönderildi.", str(valid_paths[0]))
    except InterruptedError as exc:
        clog.info("PY:FileSender", f"Upload cancelled (msg={message_id}): {exc}")
        on_complete(message_id, False, str(exc), "")
    except Exception as exc:
        clog.error("PY:FileSender", f"Outgoing file transfer failed (msg={message_id})", exc)
        on_complete(message_id, False, str(exc), "")
