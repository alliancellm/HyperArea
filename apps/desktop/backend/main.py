from __future__ import annotations

import json
import mimetypes
import shutil
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any, Deque, List

from spectra import App

from config import AppSettings, get_data_dir
from discovery import DeviceInfo, DeviceRegistry, DiscoveryManager
from file_transfer import FileTransferServer, PendingRequestManager, send_files_to_peer
from messaging import TcpMessageServer, send_tcp_message
from network import get_active_network_interfaces
from signal_crypto import SignalProtocolEngine
from unified_channel import (
    RemotePtyManager,
    UnifiedChannelServer,
    get_directory_content,
    get_linux_drives,
    send_unified_packet,
)

app = App()


class HyperAreaBackend:
    def __init__(self) -> None:
        self.settings = AppSettings.load()
        self.signal = SignalProtocolEngine(get_data_dir(), self.settings.uid)
        self.public_bundle = self.signal.get_public_bundle_json()
        self.registry = DeviceRegistry(on_updated=self._on_devices_updated)
        self.pending_requests = PendingRequestManager()
        self.dropped_files: Deque[str] = deque()

        self.discovery: DiscoveryManager | None = None
        self.tcp_server: TcpMessageServer | None = None
        self.file_server: FileTransferServer | None = None
        self.unified_server: UnifiedChannelServer | None = None
        self.pty_manager = RemotePtyManager(on_output=self._on_pty_output)

    def call_js(self, fn: str, *args: Any) -> None:
        app.emit("hyperarea:call", {"fn": fn, "args": list(args)})

    def emit_remote(self, event_name: str, payload: dict) -> None:
        app.emit(event_name, payload)

    def start(self) -> None:
        self.discovery = DiscoveryManager(self.settings, self.public_bundle, self.registry)
        self.discovery.start()
        self.join_self()

        self.tcp_server = TcpMessageServer(on_message=self._on_tcp_message)
        self.tcp_server.start()

        self.file_server = FileTransferServer(
            signal_engine=self.signal,
            downloads_dir=lambda: Path(self.settings.downloads_dir),
            pending_requests=self.pending_requests,
            on_incoming_request=self._on_incoming_file_request,
            on_progress=self._emit_transfer_progress,
            on_complete=self._emit_transfer_complete,
        )
        self.file_server.start()

        self.unified_server = UnifiedChannelServer(
            signal_engine=self.signal,
            on_packet=self._on_unified_packet,
        )
        self.unified_server.start()

        app.log(f"[HyperArea] Signal Protocol ready | IP={self.discovery.local_ip} | UID={self.settings.uid}")

    def stop(self) -> None:
        self.pty_manager.close_all()
        if self.discovery:
            self.discovery.stop()
        if self.tcp_server:
            self.tcp_server.stop()
        if self.file_server:
            self.file_server.stop()
        if self.unified_server:
            self.unified_server.stop()

    def join_self(self) -> None:
        local_ip = self.discovery.local_ip if self.discovery else self.settings.ip
        self.registry.upsert(
            DeviceInfo(
                IpAddress=local_ip,
                UserName=self.settings.username,
                About=self.settings.about,
                UID=self.settings.uid,
                PublicKey=self.public_bundle,
                LastSeen=time.time(),
                IsOnline=True,
            )
        )

    def _send_to_peer(self, target_uid: str, packet: dict) -> bool:
        target = self.registry.get(target_uid)
        if not target or not target.IpAddress or not target.PublicKey:
            return False
        return send_unified_packet(target.IpAddress, target_uid, target.PublicKey, self.signal, packet)

    def _on_devices_updated(self, devices: List[dict]) -> None:
        self.call_js("onDeviceListReceived", devices)

    def _on_tcp_message(self, envelope_json: str) -> None:
        try:
            from_uid, plaintext = self.signal.decrypt_from_peer(envelope_json)
            original_msg = json.loads(plaintext.decode("utf-8"))
            self.call_js("onMessageReceived", from_uid, original_msg)
        except Exception as exc:
            app.log(f"[HyperArea] Signal decrypt failed: {exc}")

    def _on_pty_output(self, requester_uid: str, output_text: str) -> None:
        self._send_to_peer(requester_uid, {"type": "terminal_output", "data": output_text})

    def _on_unified_packet(self, sender_uid: str, packet: dict) -> None:
        ptype = packet.get("type")
        sender = self.registry.get(sender_uid)
        sender_name = sender.UserName if sender else sender_uid

        # --- Remote Terminal ---
        if ptype == "terminal_start":
            self.pty_manager.start_session(sender_uid)
        elif ptype == "terminal_input":
            self.pty_manager.write(sender_uid, packet.get("data", ""))
        elif ptype == "terminal_close":
            self.pty_manager.close_session(sender_uid)
        elif ptype == "terminal_output":
            self.emit_remote("hyperarea:terminal", {"uid": sender_uid, "data": packet.get("data", "")})

        # --- Remote Explorer ---
        elif ptype == "explorer_drives_req":
            drives = get_linux_drives()
            self._send_to_peer(sender_uid, {"type": "explorer_drives_res", "drives": drives})
        elif ptype == "explorer_drives_res":
            self.emit_remote("hyperarea:explorer", {"kind": "drives", "uid": sender_uid, "drives": packet.get("drives", [])})
        elif ptype == "explorer_dir_req":
            res = get_directory_content(packet.get("path", ""))
            self._send_to_peer(sender_uid, {"type": "explorer_dir_res", **res})
        elif ptype == "explorer_dir_res":
            self.emit_remote("hyperarea:explorer", {"kind": "dir", "uid": sender_uid, **packet})

        # --- Voice / Video Call Signaling ---
        elif ptype == "call_request":
            self.emit_remote("hyperarea:call_event", {"kind": "incoming", "uid": sender_uid, "name": sender_name, "video": bool(packet.get("video", False))})
        elif ptype == "call_accept":
            self.emit_remote("hyperarea:call_event", {"kind": "accepted", "uid": sender_uid})
        elif ptype == "call_reject":
            self.emit_remote("hyperarea:call_event", {"kind": "rejected", "uid": sender_uid})
        elif ptype == "call_end":
            self.emit_remote("hyperarea:call_event", {"kind": "ended", "uid": sender_uid})
        elif ptype == "rtc_signal":
            self.emit_remote("hyperarea:rtc", {"uid": sender_uid, "signal": packet.get("signal")})

        # --- Remote Desktop Signaling ---
        elif ptype == "desktop_request":
            self.emit_remote("hyperarea:desktop", {"kind": "request", "uid": sender_uid, "name": sender_name})
        elif ptype == "desktop_accept":
            self.emit_remote("hyperarea:desktop", {"kind": "accepted", "uid": sender_uid})
        elif ptype == "desktop_reject":
            self.emit_remote("hyperarea:desktop", {"kind": "rejected", "uid": sender_uid})

    def _on_incoming_file_request(self, sender_uid: str, message_id: str, files_meta: List[dict]) -> None:
        names = ", ".join(f["name"] for f in files_meta)
        total_size = sum(int(f.get("size", 0)) for f in files_meta)
        msg_obj = {
            "id": message_id,
            "type": "file-request",
            "content": names,
            "fileSize": total_size,
            "files": files_meta,
            "timestamp": time.strftime("%H:%M"),
        }
        self.call_js("onMessageReceived", sender_uid, msg_obj)

    def _emit_transfer_progress(self, message_id: str, transferred: int, total: int, progress: int) -> None:
        payload = json.dumps({"transferred": transferred, "total": total, "progress": progress})
        self.call_js("updateFileTransferProgress", message_id, payload)

    def _emit_transfer_complete(self, message_id: str, success: bool, message: str, local_path: str) -> None:
        self.call_js("finalizeTransfer", message_id, success, {"content": message, "localPath": local_path})

    def handle_command(self, command: str, arg: str = "", arg2: str = "", arg3: str = "") -> dict:
        if command == "cefIsReady":
            self.join_self()
            self._send_network_interfaces()
            self.call_js("loadPersonalInfo", self.settings.username, self.settings.about, self.settings.uid)
            self.call_js("onDeviceListReceived", self.registry.all_ui())
            return {"ok": True}

        if command == "sendMsg":
            threading.Thread(target=self._send_message, args=(arg, arg2), daemon=True).start()
            return {"ok": True}

        if command == "setPersonalInfo":
            self.settings.username = arg or self.settings.username
            self.settings.about = arg2
            self.settings.save()
            self.join_self()
            if self.discovery:
                self.discovery.broadcast_info_update("UserName", self.settings.username)
                self.discovery.broadcast_info_update("About", self.settings.about)
            self.call_js("showToast", "Profil bilgileri güncellendi.", "success")
            return {"ok": True}

        if command == "loadNetworkInterfaces":
            self._send_network_interfaces()
            return {"ok": True}

        if command == "selectNetwork":
            if arg:
                self.settings.ip = arg
                self.settings.save()
                if self.discovery:
                    self.discovery.stop()
                self.discovery = DiscoveryManager(self.settings, self.public_bundle, self.registry)
                self.discovery.start()
                self.join_self()
                self.call_js("showToast", f"Ağ arayüzü {arg} olarak değiştirildi.", "success")
            return {"ok": True}

        if command == "notify":
            try:
                app.notify(arg2 or "HyperArea", arg or "")
            except Exception:
                pass
            return {"ok": True}

        if command == "openFileDialogSend":
            paths = app.system.pick_files(title="Gönderilecek Dosyaları Seçin")
            if paths:
                file_infos = []
                for p_str in paths:
                    p = Path(p_str)
                    if not p.is_file():
                        continue
                    self.dropped_files.append(str(p))
                    mime, _ = mimetypes.guess_type(str(p))
                    file_infos.append({"name": p.name, "size": p.stat().st_size, "type": mime or "application/octet-stream"})
                if file_infos:
                    self.call_js("handleFileDrop", file_infos, arg)
            return {"ok": True}

        if command == "initiateSendFile":
            try:
                payload = json.loads(arg)
                msg_id = payload["messageId"]
                target_uid = payload["targetUserUID"]
                is_secure = bool(payload.get("isEncrypted", True))
                files = []
                while self.dropped_files:
                    files.append(self.dropped_files.popleft())
                target = self.registry.get(target_uid)
                if not target:
                    self.call_js("fileUploadComplete", msg_id, False, json.dumps("Hedef cihaz bulunamadı."))
                    return {"ok": False}
                threading.Thread(
                    target=send_files_to_peer,
                    args=(
                        files,
                        target.IpAddress,
                        self.settings.uid,
                        msg_id,
                        is_secure,
                        target.PublicKey,
                        self.signal,
                        lambda m_id, acc: self.call_js("onFileTransferResponse", m_id, acc),
                        self._emit_transfer_progress,
                        self._emit_transfer_complete,
                    ),
                    daemon=True,
                ).start()
            except Exception as exc:
                self.call_js("showToast", f"Dosya gönderilemedi: {exc}", "error")
            return {"ok": True}

        if command == "handleRequestResponse":
            try:
                payload = json.loads(arg)
                self.pending_requests.resolve(payload["messageId"], payload.get("response") == "accept")
            except Exception:
                pass
            return {"ok": True}

        if command == "openFile":
            if arg2 and Path(arg2).exists():
                app.system.open_path(arg2)
            else:
                self.call_js("showToast", "Dosya yolu bulunamadı.", "error")
            return {"ok": True}

        if command == "openFolder":
            if arg2 and Path(arg2).exists():
                app.system.reveal(arg2)
            else:
                self.call_js("showToast", "Klasör bulunamadı.", "error")
            return {"ok": True}

        if command == "saveFileAs":
            src = Path(arg2) if arg2 else None
            if src and src.is_file():
                dst = app.system.save_file(default=src.name, title="Dosyayı Farklı Kaydet")
                if dst:
                    shutil.copy2(src, dst)
                    self.call_js("showToast", "Dosya kaydedildi.", "success")
            else:
                self.call_js("showToast", "Kaynak dosya bulunamadı.", "error")
            return {"ok": True}

        if command == "selectCamera":
            self.settings.selected_camera_id = arg
            self.settings.save()
            self.call_js("showToast", "Kamera kaydedildi.", "success")
            return {"ok": True}

        if command == "selectMicrophone":
            self.settings.selected_mic_id = arg
            self.settings.save()
            self.call_js("showToast", "Mikrofon kaydedildi.", "success")
            return {"ok": True}

        if command == "selectSpeaker":
            self.settings.selected_speaker_id = arg
            self.settings.save()
            self.call_js("showToast", "Ses çıkışı kaydedildi.", "success")
            return {"ok": True}

        # --- Remote Terminal ---
        if command == "startRemoteTermConnection":
            self.emit_remote("hyperarea:open_tool", {"tool": "terminal", "uid": arg})
            threading.Thread(target=self._send_to_peer, args=(arg, {"type": "terminal_start"}), daemon=True).start()
            return {"ok": True}

        # --- Remote Explorer ---
        if command == "startRemoteExpConnection":
            self.emit_remote("hyperarea:open_tool", {"tool": "explorer", "uid": arg})
            threading.Thread(target=self._send_to_peer, args=(arg, {"type": "explorer_drives_req"}), daemon=True).start()
            return {"ok": True}

        # --- Voice / Video Call ---
        if command == "requestCall":
            is_video = arg2 == "video"
            self.emit_remote("hyperarea:open_tool", {"tool": "call", "uid": arg, "video": is_video, "outgoing": True})
            threading.Thread(target=self._send_to_peer, args=(arg, {"type": "call_request", "video": is_video}), daemon=True).start()
            return {"ok": True}

        # --- Remote Desktop ---
        if command == "startRemoteDesktop":
            self.emit_remote("hyperarea:open_tool", {"tool": "desktop", "uid": arg, "outgoing": True})
            threading.Thread(target=self._send_to_peer, args=(arg, {"type": "desktop_request"}), daemon=True).start()
            return {"ok": True}

        if command == "acceptDeskConnection":
            threading.Thread(target=self._send_to_peer, args=(arg, {"type": "desktop_accept"}), daemon=True).start()
            return {"ok": True}

        if command == "rejectDeskConnection":
            threading.Thread(target=self._send_to_peer, args=(arg, {"type": "desktop_reject"}), daemon=True).start()
            return {"ok": True}

        if command == "sendRtcData":
            try:
                sig = json.loads(arg)
                target_uid = sig.get("targetUID")
                if target_uid:
                    threading.Thread(target=self._send_to_peer, args=(target_uid, {"type": "rtc_signal", "signal": sig}), daemon=True).start()
            except Exception:
                pass
            return {"ok": True}

        if command == "logBatch":
            return {"ok": True}

        return {"ok": False, "command": command}

    def _send_network_interfaces(self) -> None:
        for iface in get_active_network_interfaces():
            self.call_js("loadNetworkInterface", iface.to_ui_dict())

    def _send_message(self, target_uid: str, msg_json: str) -> None:
        try:
            msg_obj = json.loads(msg_json)
            msg_id = msg_obj.get("id", "")
        except Exception:
            return

        target = self.registry.get(target_uid)
        if not target or not target.IpAddress or not target.PublicKey:
            self.call_js("onSendMessageStatus", False, msg_id)
            return

        try:
            envelope = self.signal.encrypt_for_peer(target_uid, target.PublicKey, msg_json.encode("utf-8"))
            ok = send_tcp_message(target.IpAddress, envelope)
            self.call_js("onSendMessageStatus", ok, msg_id)
        except Exception as exc:
            app.log(f"[HyperArea] Signal send error: {exc}")
            self.call_js("onSendMessageStatus", False, msg_id)


backend = HyperAreaBackend()


@app.on_bootstrap
def _bootstrap(_ctx: Any) -> None:
    backend.start()


@app.on_shutdown
def _shutdown() -> None:
    backend.stop()


@app.bind
def process_command(command: str = "", arg: str = "", arg2: str = "", arg3: str = "") -> dict:
    return backend.handle_command(command, arg, arg2, arg3)


@app.bind
def remote_send(target_uid: str, packet: dict) -> bool:
    return backend._send_to_peer(target_uid, packet)


if __name__ == "__main__":
    raise SystemExit(app.run())
