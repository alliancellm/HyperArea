from __future__ import annotations

import base64
import json
import mimetypes
import queue
import re
import shutil
import subprocess
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any, Deque, Dict, List, Tuple
from urllib.parse import unquote, urlparse

from spectra import App

from central_logger import clog
from config import AppSettings, get_cache_dir, get_data_dir
from discovery import DeviceInfo, DeviceRegistry, DiscoveryManager
from file_transfer import FileTransferServer, PendingRequestManager, send_files_to_peer
from media_devices import get_native_media_devices
from messaging import TcpMessageServer, send_tcp_message
from network import get_active_network_interfaces
from notifications import send_actionable_notification
from remote_input import LinuxRemoteDesktopManager
from signal_crypto import SignalProtocolEngine
from unified_channel import (
    RemotePtyManager,
    UnifiedChannelServer,
    get_directory_content,
    get_linux_drives,
    send_unified_packet,
)

app = App()


FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


def _load_plugin_html(plugin_type: str) -> str:
    if plugin_type == "term":
        return (
            '<div style="display:flex;flex-direction:column;height:100%;background:#0d1117;color:#e6edf3;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;box-sizing:border-box;">'
            '<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 14px;background:#161b22;border-bottom:1px solid #30363d;font-size:12px;">'
            '<span style="color:#7ee787;font-weight:600;">● Uzak Bash Oturumu (Signal E2EE)</span>'
            '<div style="display:flex;gap:8px;">'
            '<button class="ha-term-ctrlc" style="padding:4px 10px;border-radius:6px;border:1px solid #f85149;background:rgba(248,81,73,0.12);color:#ff7b72;cursor:pointer;font-size:12px;">Ctrl+C</button>'
            '<button class="ha-term-clear" style="padding:4px 10px;border-radius:6px;border:1px solid #30363d;background:#21262d;color:#c9d1d9;cursor:pointer;font-size:12px;">Temizle</button>'
            '</div></div>'
            '<pre class="ha-term-out" style="flex:1;margin:0;padding:14px 16px;background:#0d1117;color:#c9d1d9;overflow:auto;font:13.5px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word;"></pre>'
            '<div style="display:flex;align-items:center;gap:8px;padding:10px 14px;background:#161b22;border-top:1px solid #30363d;">'
            '<span style="color:#58a6ff;font-weight:700;font-size:14px;">$</span>'
            '<input class="ha-term-in" type="text" placeholder="Komut yazıp Enter\'a basın (örn: ls -la, pwd, uname -a)..." '
            'style="flex:1;padding:9px 12px;border-radius:8px;border:1px solid #30363d;background:#0d1117;color:#f0f6fc;font:13px ui-monospace,monospace;outline:none;" />'
            '<button class="ha-term-send" style="padding:9px 18px;border-radius:8px;border:0;background:#238636;color:#fff;font-weight:600;cursor:pointer;font-size:13px;">Çalıştır</button>'
            '</div></div>'
        )
    html_file = FRONTEND_DIR / f"{plugin_type}.html"
    if not html_file.exists():
        return ""
    raw = html_file.read_text(encoding="utf-8", errors="replace")
    m = re.search(r"<body[^>]*>(.*)</body>", raw, flags=re.IGNORECASE | re.DOTALL)
    return m.group(1).strip() if m else raw


class HyperAreaBackend:
    def __init__(self) -> None:
        self.settings = AppSettings.load()
        self.signal = SignalProtocolEngine(get_data_dir(), self.settings.uid)
        self.public_bundle = self.signal.get_public_bundle_json()
        self.registry = DeviceRegistry(on_updated=self._on_devices_updated)
        self.pending_requests = PendingRequestManager()
        self.dropped_files: Deque[str] = deque()
        self.sent_files_history: Dict[str, Tuple[List[str], bool]] = {}
        self.upload_cancel_events: Dict[str, threading.Event] = {}
        self.desk_input_manager = LinuxRemoteDesktopManager()

        # Maps (uid, plugin_type) -> tab_id for delivering responses to tab.html
        self.active_tabs: Dict[str, str] = {}
        self.active_call_uid: str | None = None
        self.pending_call_init: dict | None = None
        self.call_window_ready: bool = False
        self.pending_call_signals: List[dict] = []
        self._last_notify_at: float = 0.0
        self.window_focused: bool = True
        self.window_hidden: bool = False

        self.discovery: DiscoveryManager | None = None
        self.tcp_server: TcpMessageServer | None = None
        self.file_server: FileTransferServer | None = None
        self.unified_server: UnifiedChannelServer | None = None
        self.pty_manager = RemotePtyManager(on_output=self._on_pty_output)
        self._peer_queues: Dict[str, queue.Queue] = {}
        self._peer_queues_lock = threading.Lock()
        self._gst_checked: bool = False

    def _apply_webkit_settings_to_view(self, drv: Any, view: Any, label: str, reload_if_was_off: bool = False) -> None:
        wk = getattr(drv, "wk", None)
        if not wk or not view:
            return
        try:
            import ctypes as C
            get_st = getattr(wk, "webkit_web_view_get_settings", None)
            if not get_st:
                return
            get_st.restype = C.c_void_p
            get_st.argtypes = [C.c_void_p]
            st = get_st(view)
            if not st:
                return

            get_rtc = getattr(wk, "webkit_settings_get_enable_webrtc", None)
            before_rtc = None
            if get_rtc:
                get_rtc.restype = C.c_int
                get_rtc.argtypes = [C.c_void_p]
                before_rtc = int(get_rtc(st))

            for fn_name, val in (
                ("webkit_settings_set_enable_webrtc", 1),
                ("webkit_settings_set_enable_media_stream", 1),
                ("webkit_settings_set_enable_mediasource", 1),
                ("webkit_settings_set_enable_webaudio", 1),
                ("webkit_settings_set_media_playback_requires_user_gesture", 0),
            ):
                fn = getattr(wk, fn_name, None)
                if fn:
                    fn.restype = None
                    fn.argtypes = [C.c_void_p, C.c_int]
                    fn(st, val)

            # Also ensure WebKitFeature 'PeerConnection' & 'ScreenCapture' are enabled in WebKitGTK 2.54+
            get_fl = getattr(wk, "webkit_settings_get_all_features", None)
            fl_len = getattr(wk, "webkit_feature_list_get_length", None)
            fl_get = getattr(wk, "webkit_feature_list_get", None)
            f_id = getattr(wk, "webkit_feature_get_identifier", None)
            set_fe = getattr(wk, "webkit_settings_set_feature_enabled", None)
            if get_fl and fl_len and fl_get and f_id and set_fe:
                get_fl.restype = C.c_void_p
                get_fl.argtypes = []
                fl_len.restype = C.c_size_t
                fl_len.argtypes = [C.c_void_p]
                fl_get.restype = C.c_void_p
                fl_get.argtypes = [C.c_void_p, C.c_size_t]
                f_id.restype = C.c_char_p
                f_id.argtypes = [C.c_void_p]
                set_fe.restype = None
                set_fe.argtypes = [C.c_void_p, C.c_void_p, C.c_int]
                fl = get_fl()
                if fl:
                    for idx in range(int(fl_len(fl))):
                        feat = fl_get(fl, idx)
                        ident = (f_id(feat) or b"").decode("utf-8", errors="ignore")
                        if ident in ("PeerConnection", "ScreenCapture", "MediaDevices", "MediaStream"):
                            set_fe(st, feat, 1)

            after_rtc = int(get_rtc(st)) if get_rtc else None
            reloaded = False
            if reload_if_was_off and before_rtc == 0:
                wk_reload = getattr(wk, "webkit_web_view_reload", None)
                if wk_reload:
                    wk_reload.restype = None
                    wk_reload.argtypes = [C.c_void_p]
                    wk_reload(view)
                    reloaded = True
            clog.info(
                "PY:WebKit",
                f"WebKitGTK settings [{label}]: before_webrtc={before_rtc} after_webrtc={after_rtc} reloaded={reloaded}",
            )
        except Exception as exc:
            clog.error("PY:WebKit", f"Failed to apply WebRTC settings [{label}]", exc)

    def _install_webkit_driver_hook(self) -> None:
        """Hook Spectra LinuxWebKitDriver so secondary windows get WebRTC enabled BEFORE wk_load_uri."""
        drv = getattr(app, "driver", None)
        if drv is None or getattr(drv, "platform", "") != "linux":
            return
        cfg = getattr(drv, "cfg", None)
        if cfg is not None:
            wv = dict(getattr(cfg, "webview", None) or {})
            wv.update(
                {
                    "webrtc": True,
                    "media_stream": True,
                    "mediasource": True,
                    "webaudio": True,
                    "autoplay": True,
                    "clipboard": True,
                    "permissions": "allow",
                }
            )
            try:
                cfg.webview = wv
            except (AttributeError, TypeError) as exc:
                clog.warn("PY:WebKit", f"WindowConfig.webview is immutable on this Spectra version: {exc}")
        if not getattr(drv, "_ha_webrtc_hooked", False) and hasattr(drv, "_configure_view_settings"):
            orig_cfg = drv._configure_view_settings

            def _hooked_configure(view: Any, *, devtools: bool = False) -> None:
                orig_cfg(view, devtools=devtools)
                self._apply_webkit_settings_to_view(drv, view, "pre-load", reload_if_was_off=False)

            drv._configure_view_settings = _hooked_configure
            drv._ha_webrtc_hooked = True

    def _ensure_webkit_webrtc(self, win_id: str = "main", force_reload: bool = False) -> None:
        """Force-enable WebKitGTK WebRTC & media_stream settings on Linux regardless of Spectra version."""
        self._install_webkit_driver_hook()
        drv = getattr(app, "driver", None)
        if drv is None or getattr(drv, "platform", "") != "linux":
            return

        def _apply() -> None:
            view = getattr(drv, "view", None) if win_id == "main" else (getattr(drv, "_extra", {}).get(win_id) or {}).get("view")
            if not view:
                return
            self._apply_webkit_settings_to_view(drv, view, f"window={win_id}", reload_if_was_off=True)
            if force_reload:
                wk = getattr(drv, "wk", None)
                wk_reload = getattr(wk, "webkit_web_view_reload", None) if wk else None
                if wk_reload:
                    import ctypes as C
                    wk_reload.restype = None
                    wk_reload.argtypes = [C.c_void_p]
                    wk_reload(view)

        dispatch = getattr(drv, "dispatch", None)
        if callable(dispatch):
            dispatch(_apply)

    def _check_gstreamer_webrtc(self) -> None:
        if self._gst_checked:
            return
        self._gst_checked = True
        gst_bin = shutil.which("gst-inspect-1.0")
        if not gst_bin:
            clog.warn("PY:GStreamer", "gst-inspect-1.0 not found on PATH; cannot verify GStreamer WebRTC plugins")
            return
        required = ("webrtcbin", "nicesrc", "srtpenc", "dtlssrtpenc", "sctpenc", "opusenc")
        missing: List[str] = []
        for elem in required:
            res = subprocess.run([gst_bin, elem], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if res.returncode != 0:
                missing.append(elem)
        if missing:
            fix_cmd = "sudo pacman -S --needed gst-plugins-bad gst-plugins-good gst-plugins-base libnice libsrtp gupnp-igd opus libvpx"
            clog.error("PY:GStreamer", f"MISSING GStreamer WebRTC elements {missing}! WebKitGTK disables RTCPeerConnection without them. Fix: {fix_cmd}")
            self.call_js("showToast", f"WebRTC GStreamer eklentisi eksik ({', '.join(missing)}). Kurun: libsrtp libnice gst-plugins-bad", "error")
        else:
            clog.info("PY:GStreamer", f"All required GStreamer WebRTC elements verified: {list(required)}")

    def call_js(self, fn: str, *args: Any) -> None:
        payload = {"fn": fn, "args": list(args)}
        try:
            app.emit("hyperarea:call", payload, window="main")
        except TypeError:
            app.emit("hyperarea:call", payload)

    def emit_ui(self, event_name: str, payload: dict) -> None:
        try:
            app.emit(event_name, payload, window="main")
        except TypeError:
            app.emit(event_name, payload)

    def open_call_window(self, init_payload: dict, peer_name: str) -> None:
        self.pending_call_init = init_payload
        self._install_webkit_driver_hook()
        is_incoming = bool(init_payload.get("isIncoming", False))
        win_title = f"Gelen Arama : {peer_name}" if is_incoming else f"Aranıyor : {peer_name}"
        if hasattr(app, "open_window"):
            open_wins = app.list_windows() if hasattr(app, "list_windows") else []
            if "call" in open_wins and self.call_window_ready:
                if hasattr(app, "focus_window"):
                    app.focus_window("call")
                app.emit("hyperarea:call_init", init_payload, window="call")
            else:
                self.call_window_ready = False
                app.open_window(
                    "call",
                    "call.html",
                    title=win_title,
                    width=960,
                    height=640,
                    resizable=True,
                    decorations=True,
                )
                self._ensure_webkit_webrtc("call")
        else:
            self.call_window_ready = True
            self.emit_ui("hyperarea:open_call_fallback", init_payload)

    def close_call_window(self) -> None:
        self.active_call_uid = None
        self.pending_call_init = None
        self.call_window_ready = False
        self.pending_call_signals.clear()
        if hasattr(app, "close_window"):
            app.close_window("call")
        self.emit_ui("hyperarea:close_call_fallback", {})

    def deliver_call_signal(self, sender_uid: str, sig_str: str) -> None:
        payload = {"uid": sender_uid, "signal": sig_str}
        if hasattr(app, "open_window"):
            if self.call_window_ready:
                app.emit("hyperarea:call_signal", payload, window="call")
            else:
                self.pending_call_signals.append(payload)
        else:
            self.emit_ui("hyperarea:call_signal_fallback", payload)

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

        import spectra as _sp
        sp_ver = getattr(_sp, "__version__", "?")
        app.log(f"[HyperArea] Signal Protocol ready | IP={self.discovery.local_ip} | UID={self.settings.uid} | Spectra={sp_ver} | Log={clog.log_path}")
        clog.info("PY:Boot", f"Started HyperArea IP={self.discovery.local_ip} UID={self.settings.uid} Spectra={sp_ver}")

    def stop(self) -> None:
        self.pty_manager.close_all()
        self.desk_input_manager.stop_all()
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
        if not target_uid or target_uid == self.settings.uid:
            return False
        target = self.registry.get(target_uid)
        if not target or not target.IpAddress or not target.PublicKey:
            return False
        try:
            return send_unified_packet(target.IpAddress, target_uid, target.PublicKey, self.signal, packet)
        except Exception as exc:
            clog.error("PY:Unified", f"send_to_peer failed ({packet.get('type')}) -> {target_uid}", exc)
            return False

    def _enqueue_peer_packet(self, target_uid: str, packet: dict) -> None:
        if not target_uid or target_uid == self.settings.uid:
            return
        with self._peer_queues_lock:
            q = self._peer_queues.get(target_uid)
            if q is None:
                q = queue.Queue()
                self._peer_queues[target_uid] = q

                def _worker(uid: str, pq: queue.Queue) -> None:
                    while True:
                        pkt = pq.get()
                        if pkt is None:
                            return
                        self._send_to_peer(uid, pkt)

                threading.Thread(target=_worker, args=(target_uid, q), daemon=True).start()
        q.put(packet)

    def _on_devices_updated(self, devices: List[dict]) -> None:
        self.call_js("onDeviceListReceived", devices)

    def _on_tcp_message(self, envelope_json: str) -> None:
        try:
            from_uid, plaintext = self.signal.decrypt_from_peer(envelope_json)
            original_msg = json.loads(plaintext.decode("utf-8"))
            self.call_js("onMessageReceived", from_uid, original_msg)
        except Exception as exc:
            clog.error("PY:Signal", "Incoming TCP Signal decrypt failed", exc)

    def _on_pty_output(self, requester_uid: str, output_text: str) -> None:
        self._enqueue_peer_packet(requester_uid, {"type": "terminal_output", "data": output_text})

    def _on_unified_packet(self, sender_uid: str, packet: dict) -> None:
        ptype = packet.get("type")
        sender = self.registry.get(sender_uid)
        sender_name = sender.UserName if sender else sender_uid

        # --- Remote Explorer (real exp.html / exp.js) ---
        if ptype == "explorer_drives_req":
            drives = get_linux_drives()
            self._send_to_peer(sender_uid, {"type": "explorer_drives_res", "tabId": packet.get("tabId", ""), "drives": drives})
        elif ptype == "explorer_drives_res":
            tab_id = packet.get("tabId") or self.active_tabs.get(f"{sender_uid}:exp", "")
            if tab_id:
                self.emit_ui("hyperarea:tab_response", {"tabId": tab_id, "func": "loadDrives", "payload": packet.get("drives", [])})
        elif ptype == "explorer_dir_req":
            res = get_directory_content(packet.get("path", ""))
            payload = res["entries"] if res["ok"] else {"error": res.get("error", "Erişim hatası")}
            self._send_to_peer(sender_uid, {"type": "explorer_dir_res", "tabId": packet.get("tabId", ""), "contents": payload})
        elif ptype == "explorer_dir_res":
            tab_id = packet.get("tabId") or self.active_tabs.get(f"{sender_uid}:exp", "")
            if tab_id:
                self.emit_ui("hyperarea:tab_response", {"tabId": tab_id, "func": "loadFolderContents", "payload": packet.get("contents", [])})
        elif ptype == "explorer_download_req":
            file_path = packet.get("path", "")
            is_secure = bool(packet.get("encrypted", True))
            if sender and file_path and Path(file_path).is_file():
                dl_id = f"exp-dl-{int(time.time() * 1000)}"
                threading.Thread(
                    target=send_files_to_peer,
                    args=(
                        [file_path],
                        sender.IpAddress,
                        self.settings.uid,
                        dl_id,
                        is_secure,
                        sender.PublicKey,
                        self.signal,
                        lambda _m, _a: None,
                        lambda _m, _t, _tot, _p: None,
                        lambda _m, _ok, _msg, _lp: None,
                        True,
                    ),
                    daemon=True,
                ).start()

        # --- Remote Desktop (real desk.html / desk.js + KDE Connect-style actionable notification) ---
        elif ptype == "desktop_request":
            self.call_js("showConnectionRequest", sender_uid, sender_name)
            self.emit_ui("hyperarea:play_sound", {"src": "sounds/default_msg.mp3"})
            send_actionable_notification(
                title="HyperArea · Uzak Masaüstü İsteği",
                body=f"{sender_name} ekranınıza bağlanmak istiyor.",
                accept_label="Pencereyi Aç",
                reject_label="Reddet",
                on_accept=lambda: (app.window.show(), app.window.focus()),
                on_reject=lambda u=sender_uid: self._enqueue_peer_packet(u, {"type": "desktop_reject"}),
            )
        elif ptype == "desktop_accept":
            tab_id = self.active_tabs.get(f"{sender_uid}:desk", "")
            if tab_id:
                self.emit_ui("hyperarea:tab_response", {"tabId": tab_id, "func": "RemoteDesktopAccepted", "payload": "{}"})
        elif ptype == "desktop_reject":
            tab_id = self.active_tabs.get(f"{sender_uid}:desk", "")
            if tab_id:
                self.emit_ui("hyperarea:tab_response", {"tabId": tab_id, "func": "showError", "payload": {"message": "Uzak masaüstü isteği reddedildi."}})
        elif ptype == "desktop_input":
            self.desk_input_manager.execute_input(sender_uid, packet.get("payload", "{}"))
        elif ptype == "desktop_close":
            self.desk_input_manager.stop_session(sender_uid)

        # --- Voice / Video Call (KDE Connect-style actionable notification + separate call window) ---
        elif ptype == "call_request":
            clog.info("PY:Call", f"Incoming call_request from {sender_name} ({sender_uid})")
            self.active_call_uid = sender_uid
            remote_user = sender.to_ui_dict() if sender else {"UID": sender_uid, "UserName": sender_name, "IpAddress": ""}
            init_payload = {
                "isIncoming": True,
                "remoteUser": remote_user,
                "localUserName": self.settings.username,
                "camId": self.settings.selected_camera_id,
                "micId": self.settings.selected_mic_id,
                "spkId": self.settings.selected_speaker_id,
            }
            self.open_call_window(init_payload, sender_name)
            self.emit_ui("hyperarea:play_sound", {"src": "sounds/default_msg.mp3"})
            send_actionable_notification(
                title="HyperArea · Gelen Arama",
                body=f"{sender_name} sizi arıyor...",
                accept_label="Yanıtla",
                reject_label="Reddet",
                on_accept=lambda: app.focus_window("call") if hasattr(app, "focus_window") else app.window.focus(),
                on_reject=lambda u=sender_uid: (
                    self._enqueue_peer_packet(u, {"type": "call_end"}),
                    self.close_call_window(),
                ),
            )
        elif ptype == "call_end":
            clog.info("PY:Call", f"Incoming call_end from {sender_uid}")
            if self.active_call_uid == sender_uid:
                self.close_call_window()

        # --- WebRTC Signaling Relay (shared by call.html window and desk.html) ---
        elif ptype == "rtc_signal":
            raw_sig = packet.get("signal", "")
            sig_str = raw_sig if isinstance(raw_sig, str) else json.dumps(raw_sig)
            sig_obj: dict | None = None
            sig_type = ""
            try:
                parsed = json.loads(sig_str)
                if isinstance(parsed, dict):
                    sig_obj = parsed
                    sig_type = str(parsed.get("type", ""))
            except (ValueError, TypeError) as exc:
                clog.warn("PY:Call", f"Non-JSON rtc_signal payload received: {exc}")
            if sig_type and sig_type != "candidate":
                clog.info("PY:Call", f"Incoming rtc_signal ({sig_type}) from {sender_uid} (active_call={self.active_call_uid})")
            desk_tab_id = self.active_tabs.get(f"{sender_uid}:desk", "")
            if self.active_call_uid == sender_uid:
                self.deliver_call_signal(sender_uid, sig_str)
            elif desk_tab_id:
                self.emit_ui("hyperarea:tab_response", {"tabId": desk_tab_id, "func": "RtcSignalRelay", "payload": sig_str})
            elif sig_obj is not None and ("sdp" in sig_obj or sig_type == "candidate"):
                # Remote Desktop host (main.js) receiving viewer's answer / ICE candidates
                sig_obj.setdefault("from", sender_uid)
                self.call_js("receiveSignal", json.dumps(sig_obj))
            elif sig_type in ("offer", "answer", "call-reject", "call-end", "media-state-update"):
                self.deliver_call_signal(sender_uid, sig_str)
            else:
                self.call_js("receiveSignal", sig_str)

        # --- Remote Terminal (Linux PTY -> tab.html 'term' tab) ---
        elif ptype == "terminal_start":
            self.pty_manager.start_session(sender_uid)
        elif ptype == "terminal_input":
            self.pty_manager.write(sender_uid, packet.get("data", ""))
        elif ptype == "terminal_close":
            self.pty_manager.close_session(sender_uid)
        elif ptype == "terminal_output":
            tab_id = self.active_tabs.get(f"{sender_uid}:term", f"term-{sender_uid}")
            self.emit_ui("hyperarea:tab_response", {"tabId": tab_id, "func": "terminalOutput", "payload": packet.get("data", "")})

    def _on_incoming_file_request(self, sender_uid: str, message_id: str, files_meta: List[dict]) -> None:
        file_count = len(files_meta)
        first_name = files_meta[0]["name"] if files_meta else "Dosya"
        display_name = f"{file_count} adet dosya" if file_count > 1 else first_name
        total_size = sum(int(f.get("size", 0)) for f in files_meta)
        msg_obj = {
            "id": message_id,
            "time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "sender": "other",
            "type": "request",
            "requestDetails": {
                "fileName": display_name,
                "fileCount": file_count,
                "totalSize": total_size,
            },
        }
        self.call_js("onMessageReceived", sender_uid, msg_obj)
        sender = self.registry.get(sender_uid)
        sender_name = sender.UserName if sender else sender_uid
        self.emit_ui("hyperarea:play_sound", {"src": "sounds/default_msg.mp3"})
        send_actionable_notification(
            title="HyperArea · Dosya İsteği",
            body=f"{sender_name} dosya göndermek istiyor: {display_name}",
            on_accept=lambda mid=message_id: (
                self.pending_requests.resolve(mid, True),
                self.call_js("applyFileRequestDecision", mid, "accept"),
            ),
            on_reject=lambda mid=message_id: (
                self.pending_requests.resolve(mid, False),
                self.call_js("applyFileRequestDecision", mid, "reject"),
            ),
        )

    def _emit_transfer_progress(self, message_id: str, transferred: int, total: int, progress: int) -> None:
        payload = json.dumps(
            {
                "overallProgress": progress,
                "transferredSize": transferred,
                "totalSize": total,
            }
        )
        self.call_js("updateFileTransferProgress", message_id, payload)

    def _emit_transfer_complete(self, message_id: str, success: bool, message: str, local_path: str) -> None:
        self.call_js("finalizeTransfer", message_id, success, {"content": message, "localPath": local_path})
        if message_id.startswith("exp-dl-"):
            if success and local_path:
                self.call_js("showToast", f"İndirildi: {Path(local_path).name} (~/Downloads/HyperArea)", "success")
            else:
                self.call_js("showToast", f"İndirme hatası: {message}", "error")

    def handle_plugin_action(self, tab_id: str, uid: str, plugin_type: str, action: str, data: str) -> dict:
        if plugin_type == "exp":
            self.active_tabs[f"{uid}:exp"] = tab_id
            if action == "getDrives":
                target = self.registry.get(uid)
                if target:
                    self.emit_ui(
                        "hyperarea:tab_response",
                        {
                            "tabId": tab_id,
                            "func": "loadProfileDetails",
                            "payload": {"username": target.UserName, "uid": target.UID, "ip": target.IpAddress},
                        },
                    )
                self._enqueue_peer_packet(uid, {"type": "explorer_drives_req", "tabId": tab_id})
            elif action == "getFolderContent":
                self._enqueue_peer_packet(uid, {"type": "explorer_dir_req", "tabId": tab_id, "path": data})
            elif action in ("downloadFile", "secureDownloadFile"):
                is_secure = action == "secureDownloadFile"
                self.call_js("showToast", f"İndirme başlatıldı: {Path(data).name}", "info")
                self._enqueue_peer_packet(uid, {"type": "explorer_download_req", "path": data, "encrypted": is_secure})
            return {"ok": True}

        if plugin_type == "desk":
            self.active_tabs[f"{uid}:desk"] = tab_id
            if action == "requestConnection":
                self._enqueue_peer_packet(uid, {"type": "desktop_request"})
            elif action == "relaySignal":
                self._enqueue_peer_packet(uid, {"type": "rtc_signal", "signal": data})
            elif action == "sendInput":
                self._enqueue_peer_packet(uid, {"type": "desktop_input", "payload": data})
            elif action == "closeConnection":
                self.active_tabs.pop(f"{uid}:desk", None)
                self._enqueue_peer_packet(uid, {"type": "desktop_close"})
            return {"ok": True}

        if plugin_type == "term":
            self.active_tabs[f"{uid}:term"] = tab_id
            if action == "terminalInput":
                self._enqueue_peer_packet(uid, {"type": "terminal_input", "data": data})
            elif action == "terminalClose":
                self._enqueue_peer_packet(uid, {"type": "terminal_close"})
            return {"ok": True}

        return {"ok": False}

    def handle_command(self, command: str, arg: str = "", arg2: str = "", arg3: str = "") -> dict:
        if command == "cefIsReady":
            self._ensure_webkit_webrtc("main")
            threading.Thread(target=self._check_gstreamer_webrtc, daemon=True).start()
            self.join_self()
            self._send_network_interfaces()
            self.call_js("loadPersonalInfo", self.settings.username, self.settings.about, self.settings.uid)
            self.call_js("onDeviceListReceived", self.registry.all_ui())
            def _load_devices_with_saved() -> None:
                devs = get_native_media_devices()
                devs["selected"] = {
                    "camera": self.settings.selected_camera_id,
                    "mic": self.settings.selected_mic_id,
                    "speaker": self.settings.selected_speaker_id,
                }
                self.call_js("loadNativeMediaDevices", devs)

            threading.Thread(target=_load_devices_with_saved, daemon=True).start()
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
            # Only notify when window is unfocused or minimized/hidden in system tray (matches C# Main.cs)
            if self.window_focused and not self.window_hidden:
                return {"ok": True, "suppressed": True}
            now = time.monotonic()
            if now - self._last_notify_at >= 1.5:
                self._last_notify_at = now
                title = arg2 or "HyperArea"
                try:
                    app.notify(title, arg or "", tag=f"hyperarea-msg-{title}")
                except Exception as exc:
                    clog.warn("PY:Notify", f"Desktop notification suppressed: {exc}")
                self.emit_ui("hyperarea:play_sound", {"src": "sounds/default_msg.mp3"})
            return {"ok": True}

        if command == "showDevTools":
            self.call_js("showToast", "DevTools için pencereye sağ tıklayıp 'Öğeyi İncele' (Inspect) seçin.", "info")
            return {"ok": True}

        if command == "openFileDialogSend":
            paths = app.system.pick_files(title="Gönderilecek Dosyaları Seçin")
            if paths:
                self.dropped_files.clear()
                file_infos = []
                for p_str in paths:
                    p = Path(p_str)
                    if not p.is_file():
                        continue
                    self.dropped_files.append(str(p))
                    mime, _ = mimetypes.guess_type(str(p))
                    mime = mime or "application/octet-stream"
                    size = p.stat().st_size
                    info: dict = {"name": p.name, "size": size, "type": mime}
                    if mime.startswith("image/") and size <= 2 * 1024 * 1024:
                        try:
                            b64 = base64.b64encode(p.read_bytes()).decode("ascii")
                            info["previewDataUrl"] = f"data:{mime};base64,{b64}"
                        except OSError:
                            pass
                    file_infos.append(info)
                if file_infos:
                    self.call_js("handleFileDrop", file_infos, arg)
            return {"ok": True}

        if command == "registerDroppedPaths":
            try:
                raw_list = json.loads(arg) if arg else []
                self.dropped_files.clear()
                for item in raw_list:
                    s = str(item).strip()
                    if s.startswith("file://"):
                        s = unquote(urlparse(s).path)
                    p = Path(s)
                    if p.is_file():
                        self.dropped_files.append(str(p))
            except Exception as exc:
                clog.warn("PY:Drop", f"registerDroppedPaths failed: {exc}")
            return {"ok": True}

        if command == "stageDroppedFiles":
            try:
                items = json.loads(arg) if arg else []
                staged_dir = get_cache_dir() / "staged_uploads"
                staged_dir.mkdir(parents=True, exist_ok=True)
                self.dropped_files.clear()
                for item in items:
                    safe_name = Path(str(item.get("name") or "dosya.bin")).name
                    b64_data = str(item.get("dataBase64") or "")
                    if "," in b64_data:
                        b64_data = b64_data.split(",", 1)[1]
                    dst = staged_dir / f"{int(time.time() * 1000)}_{safe_name}"
                    dst.write_bytes(base64.b64decode(b64_data))
                    self.dropped_files.append(str(dst))
            except Exception as exc:
                clog.error("PY:Drop", "stageDroppedFiles failed", exc)
            return {"ok": True}

        if command == "cancelUpload":
            ev = self.upload_cancel_events.pop(arg, None)
            if ev is not None:
                ev.set()
            return {"ok": True}

        if command == "retrySendFile":
            try:
                payload = json.loads(arg)
                old_id = payload.get("oldMessageId", "")
                target_uid = payload.get("targetUserUID", "")
                hist = self.sent_files_history.get(old_id)
                if not hist or not target_uid:
                    self.call_js("showToast", "Yeniden gönderilecek dosya önbellekte bulunamadı.", "warning")
                    return {"ok": False}
                prev_files, _ = hist
                valid = [f for f in prev_files if Path(f).is_file()]
                if not valid:
                    self.call_js("showToast", "Kaynak dosya diskte bulunamadı.", "error")
                    return {"ok": False}
                self.dropped_files.clear()
                file_infos = []
                for f_str in valid:
                    p = Path(f_str)
                    self.dropped_files.append(str(p))
                    mime, _ = mimetypes.guess_type(str(p))
                    mime = mime or "application/octet-stream"
                    file_infos.append({"name": p.name, "size": p.stat().st_size, "type": mime})
                self.call_js("handleFileDrop", file_infos, target_uid)
            except Exception as exc:
                clog.error("PY:FileTransfer", "retrySendFile failed", exc)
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
                if not files:
                    self.call_js("fileUploadComplete", msg_id, False, json.dumps("Gönderilecek dosya bulunamadı."))
                    return {"ok": False}
                self.sent_files_history[msg_id] = (list(files), is_secure)
                target = self.registry.get(target_uid)
                if not target:
                    self.call_js("fileUploadComplete", msg_id, False, json.dumps("Hedef cihaz bulunamadı."))
                    return {"ok": False}
                cancel_ev = threading.Event()
                self.upload_cancel_events[msg_id] = cancel_ev

                def _on_done(m_id: str, ok: bool, message: str, lpath: str) -> None:
                    self.upload_cancel_events.pop(m_id, None)
                    self._emit_transfer_complete(m_id, ok, message, lpath)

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
                        _on_done,
                        False,
                        cancel_ev,
                    ),
                    daemon=True,
                ).start()
            except Exception as exc:
                clog.error("PY:FileTransfer", "initiateSendFile failed", exc)
                self.call_js("showToast", f"Dosya gönderilemedi: {exc}", "error")
            return {"ok": True}

        if command == "handleRequestResponse":
            try:
                payload = json.loads(arg)
                self.pending_requests.resolve(payload["messageId"], payload.get("response") == "accept")
            except (ValueError, KeyError) as exc:
                clog.warn("PY:FileTransfer", f"Invalid handleRequestResponse payload: {exc}")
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

        # --- Real Remote Explorer (tab.html + exp.html) ---
        if command == "startRemoteExpConnection":
            target = self.registry.get(arg)
            title = f"Gezgin: {target.UserName if target else arg}"
            tab_id = f"exp_{arg}"
            self.active_tabs[f"{arg}:exp"] = tab_id
            self.emit_ui("hyperarea:open_tab", {"tabId": tab_id, "title": title, "uid": arg, "pluginType": "exp", "html": _load_plugin_html("exp")})
            return {"ok": True}

        # --- Real Remote Desktop (tab.html + desk.html) ---
        if command == "startRemoteDesktop":
            target = self.registry.get(arg)
            title = f"Masaüstü: {target.UserName if target else arg}"
            tab_id = f"desk_{arg}"
            self.active_tabs[f"{arg}:desk"] = tab_id
            self.emit_ui("hyperarea:open_tab", {"tabId": tab_id, "title": title, "uid": arg, "pluginType": "desk", "html": _load_plugin_html("desk")})
            return {"ok": True}

        if command == "acceptDeskConnection":
            self.desk_input_manager.start_session(arg)
            self._enqueue_peer_packet(arg, {"type": "desktop_accept"})
            return {"ok": True}

        if command == "stopDeskHostSession":
            self.desk_input_manager.stop_session(arg)
            return {"ok": True}

        if command == "rejectDeskConnection":
            self._enqueue_peer_packet(arg, {"type": "desktop_reject"})
            return {"ok": True}

        # --- Real Voice / Video Call (separate native window) ---
        if command in ("requestCall", "retryCall"):
            target = self.registry.get(arg)
            if not target:
                self.call_js("showToast", "Aranacak cihaz bulunamadı.", "error")
                return {"ok": False}
            clog.info("PY:Call", f"Outgoing {command} -> {target.UserName} ({arg})")
            self.active_call_uid = arg
            self.open_call_window(
                {
                    "isIncoming": False,
                    "remoteUser": target.to_ui_dict(),
                    "localUserName": self.settings.username,
                    "camId": self.settings.selected_camera_id,
                    "micId": self.settings.selected_mic_id,
                    "spkId": self.settings.selected_speaker_id,
                },
                target.UserName,
            )
            self._enqueue_peer_packet(arg, {"type": "call_request"})
            return {"ok": True}

        if command == "hangUp":
            if self.active_call_uid:
                uid = self.active_call_uid
                clog.info("PY:Call", f"Local hangUp -> {uid}")
                self._enqueue_peer_packet(uid, {"type": "call_end"})
            self.close_call_window()
            return {"ok": True}

        if command == "sendRtcData":
            target_uid = arg2
            sig_type = ""
            try:
                sig = json.loads(arg)
                sig_type = str(sig.get("type", ""))
                if not target_uid:
                    target_uid = sig.get("targetUID", "")
            except (ValueError, TypeError) as exc:
                clog.warn("PY:Call", f"Non-JSON sendRtcData payload: {exc}")
            if not target_uid and self.active_call_uid:
                target_uid = self.active_call_uid
            if target_uid:
                if sig_type and sig_type != "candidate":
                    clog.info("PY:Call", f"Outgoing rtc_signal ({sig_type}) -> {target_uid}")
                self._enqueue_peer_packet(target_uid, {"type": "rtc_signal", "signal": arg})
            return {"ok": True}

        if command == "startRemoteTermConnection":
            target = self.registry.get(arg)
            title = f"Terminal: {target.UserName if target else arg}"
            tab_id = f"term_{arg}"
            self.active_tabs[f"{arg}:term"] = tab_id
            self.emit_ui("hyperarea:open_tab", {"tabId": tab_id, "title": title, "uid": arg, "pluginType": "term", "html": _load_plugin_html("term")})
            self._enqueue_peer_packet(arg, {"type": "terminal_start"})
            return {"ok": True}

        if command == "logBatch":
            if not arg:
                return {"ok": True}
            raw_text = str(arg).strip()
            if raw_text.startswith("[") and raw_text.endswith("]") and "\n" not in raw_text:
                try:
                    entries = json.loads(raw_text)
                    if isinstance(entries, list):
                        for entry in entries:
                            if isinstance(entry, dict):
                                lvl = str(entry.get("level", "INFO")).upper()
                                if lvl in ("ERROR", "WARN", "WARNING", "FATAL"):
                                    clog.log_js(
                                        lvl,
                                        "ui",
                                        str(entry.get("module", "Logger")),
                                        str(entry.get("message", "")),
                                        json.dumps(entry.get("data"), ensure_ascii=False) if entry.get("data") is not None else "",
                                    )
                        return {"ok": True}
                except json.JSONDecodeError as exc:
                    clog.warn("PY:LogBatch", f"Falling back to plain-text logBatch parser: {exc}")
            # logger.js sends newline-delimited formatted log lines
            for line in raw_text.splitlines():
                if "[ERROR]" in line or "JS EXCEPTION" in line:
                    clog.log_js("ERROR", "ui", "Logger", line)
                elif "[WARN]" in line:
                    clog.log_js("WARN", "ui", "Logger", line)
            return {"ok": True}

        return {"ok": False, "command": command}

    def _send_network_interfaces(self) -> None:
        active_ip = self.discovery.local_ip if self.discovery else self.settings.ip
        for iface in get_active_network_interfaces():
            ui_dict = iface.to_ui_dict()
            ui_dict["IsSelected"] = iface.IpAddress == active_ip
            self.call_js("loadNetworkInterface", ui_dict)

    def _send_message(self, target_uid: str, msg_json: str) -> None:
        try:
            msg_obj = json.loads(msg_json)
            msg_id = msg_obj.get("id", "")
        except Exception:
            return

        if target_uid == self.settings.uid:
            # Self-chat (Saved Messages): acknowledge cleanly without mutating peer Signal ratchet
            self.call_js("onSendMessageStatus", True, msg_id)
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
            clog.error("PY:Signal", f"Signal send failed to {target_uid}", exc)
            self.call_js("onSendMessageStatus", False, msg_id)


backend = HyperAreaBackend()


@app.on_bootstrap
def _bootstrap(ctx: Any) -> None:
    if not ctx.single_instance():
        ctx.abort("HyperArea zaten çalışıyor.")
        return
    backend.start()


@app.on("central_log")
def _on_central_log(payload: Any) -> None:
    if not isinstance(payload, dict):
        return
    clog.log_js(
        str(payload.get("level", "ERROR")),
        str(payload.get("page", "ui")),
        str(payload.get("source", "JS")),
        str(payload.get("message", "")),
        str(payload.get("detail", "")),
    )


@app.on("window_focus")
def _on_window_focus(payload: Any) -> None:
    focused = bool(payload.get("focused", False)) if isinstance(payload, dict) else bool(payload)
    backend.window_focused = focused
    if focused:
        backend.window_hidden = False


@app.on("call_window_ready")
def _on_call_window_ready(_payload: Any = None) -> None:
    if backend.pending_call_init:
        app.emit("hyperarea:call_init", backend.pending_call_init, window="call")
    backend.call_window_ready = True
    while backend.pending_call_signals:
        sig_payload = backend.pending_call_signals.pop(0)
        app.emit("hyperarea:call_signal", sig_payload, window="call")


@app.on("window-hidden")
def _on_window_hidden(_payload: Any = None) -> None:
    backend.window_hidden = True
    backend.window_focused = False
    try:
        app.notify("HyperArea", "Sistem tepsisinde çalışıyor.", tag="hyperarea-tray")
    except Exception as exc:
        clog.warn("PY:Tray", f"Tray notification skipped: {exc}")


@app.on("call_window_closed")
def _on_call_window_closed(_payload: Any = None) -> None:
    if backend.active_call_uid:
        uid = backend.active_call_uid
        clog.info("PY:Call", f"Native call window closed -> sending call_end to {uid}")
        backend._enqueue_peer_packet(uid, {"type": "rtc_signal", "signal": json.dumps({"type": "call-end"})})
        backend._enqueue_peer_packet(uid, {"type": "call_end"})
        backend.active_call_uid = None
        backend.pending_call_init = None
        backend.call_window_ready = False
        backend.pending_call_signals.clear()


@app.on("second-instance")
def _on_second_instance(_payload: Any = None) -> None:
    backend.window_hidden = False
    backend.window_focused = True
    app.window.show()
    app.window.focus()


@app.on("notification-click")
def _on_notification_click(_payload: Any = None) -> None:
    backend.window_hidden = False
    backend.window_focused = True
    app.window.show()
    app.window.focus()


@app.on("tray")
def _on_tray(payload: Any) -> None:
    if not isinstance(payload, dict):
        return
    ev = payload.get("event")
    item_id = payload.get("id")
    if item_id == "quit":
        app.quit()
    elif item_id == "show" or ev in ("click", "activate", "double-click"):
        backend.window_hidden = False
        backend.window_focused = True
        app.window.show()
        app.window.focus()


@app.on_shutdown
def _shutdown() -> None:
    backend.stop()


@app.bind
def process_command(command: str = "", arg: str = "", arg2: str = "", arg3: str = "") -> dict:
    return backend.handle_command(command, arg, arg2, arg3)


@app.bind
def handle_plugin_action(tab_id: str = "", uid: str = "", plugin_type: str = "", action: str = "", data: str = "") -> dict:
    return backend.handle_plugin_action(tab_id, uid, plugin_type, action, data)


@app.bind
def ensure_webrtc_ready(win_id: str = "call") -> dict:
    backend._ensure_webkit_webrtc(win_id, force_reload=False)
    return {"ok": True}


if __name__ == "__main__":
    raise SystemExit(app.run())
