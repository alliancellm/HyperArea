from __future__ import annotations

import ctypes
import json
import os
import shutil
import subprocess
import threading
from typing import Dict, Optional, Set

from central_logger import clog

# JS KeyboardEvent.code -> X11 KeySym name mapping (parity with C# KeyCodeMapper.cs)
_JS_CODE_TO_KEYSYM: Dict[str, str] = {
    "Backspace": "BackSpace",
    "Tab": "Tab",
    "Enter": "Return",
    "NumpadEnter": "KP_Enter",
    "ShiftLeft": "Shift_L",
    "ShiftRight": "Shift_R",
    "ControlLeft": "Control_L",
    "ControlRight": "Control_R",
    "AltLeft": "Alt_L",
    "AltRight": "Alt_R",
    "MetaLeft": "Super_L",
    "MetaRight": "Super_R",
    "CapsLock": "Caps_Lock",
    "Escape": "Escape",
    "Space": "space",
    "PageUp": "Prior",
    "PageDown": "Next",
    "End": "End",
    "Home": "Home",
    "ArrowLeft": "Left",
    "ArrowUp": "Up",
    "ArrowRight": "Right",
    "ArrowDown": "Down",
    "Insert": "Insert",
    "Delete": "Delete",
    "Minus": "minus",
    "Equal": "equal",
    "BracketLeft": "bracketleft",
    "BracketRight": "bracketright",
    "Backslash": "backslash",
    "Semicolon": "semicolon",
    "Quote": "apostrophe",
    "Backquote": "grave",
    "Comma": "comma",
    "Period": "period",
    "Slash": "slash",
}

for _ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
    _JS_CODE_TO_KEYSYM[f"Key{_ch}"] = _ch.lower()
for _d in "0123456789":
    _JS_CODE_TO_KEYSYM[f"Digit{_d}"] = _d
    _JS_CODE_TO_KEYSYM[f"Numpad{_d}"] = f"KP_{_d}"
for _fn in range(1, 13):
    _JS_CODE_TO_KEYSYM[f"F{_fn}"] = f"F{_fn}"


class _X11TestBackend:
    """Zero-dependency Linux X11/XWayland input synthesis via libX11 + libXtst."""

    def __init__(self) -> None:
        self._available = False
        self._x11 = None
        self._xtst = None
        self._dpy = None
        if not os.environ.get("DISPLAY"):
            return
        try:
            x11 = ctypes.CDLL("libX11.so.6")
            xtst = ctypes.CDLL("libXtst.so.6")

            x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
            x11.XOpenDisplay.restype = ctypes.c_void_p
            x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
            x11.XCloseDisplay.restype = ctypes.c_int
            x11.XFlush.argtypes = [ctypes.c_void_p]
            x11.XFlush.restype = ctypes.c_int
            x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
            x11.XStringToKeysym.restype = ctypes.c_ulong
            x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
            x11.XKeysymToKeycode.restype = ctypes.c_uint

            xtst.XTestFakeMotionEvent.argtypes = [
                ctypes.c_void_p,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_ulong,
            ]
            xtst.XTestFakeMotionEvent.restype = ctypes.c_int
            xtst.XTestFakeButtonEvent.argtypes = [
                ctypes.c_void_p,
                ctypes.c_uint,
                ctypes.c_int,
                ctypes.c_ulong,
            ]
            xtst.XTestFakeButtonEvent.restype = ctypes.c_int
            xtst.XTestFakeKeyEvent.argtypes = [
                ctypes.c_void_p,
                ctypes.c_uint,
                ctypes.c_int,
                ctypes.c_ulong,
            ]
            xtst.XTestFakeKeyEvent.restype = ctypes.c_int

            dpy = x11.XOpenDisplay(None)
            if dpy:
                self._x11 = x11
                self._xtst = xtst
                self._dpy = dpy
                self._available = True
        except OSError as exc:
            clog.warn("PY:RemoteInput", f"X11/XTest libraries unavailable: {exc}")

    @property
    def available(self) -> bool:
        return self._available

    def move_mouse(self, x: int, y: int) -> None:
        if not self._available:
            return
        self._xtst.XTestFakeMotionEvent(self._dpy, -1, max(0, int(x)), max(0, int(y)), 0)
        self._x11.XFlush(self._dpy)

    def mouse_button(self, x11_button: int, pressed: bool) -> None:
        if not self._available:
            return
        self._xtst.XTestFakeButtonEvent(self._dpy, int(x11_button), 1 if pressed else 0, 0)
        self._x11.XFlush(self._dpy)

    def wheel(self, delta: float) -> None:
        if not self._available or delta == 0:
            return
        btn = 4 if delta < 0 else 5
        self._xtst.XTestFakeButtonEvent(self._dpy, btn, 1, 0)
        self._xtst.XTestFakeButtonEvent(self._dpy, btn, 0, 0)
        self._x11.XFlush(self._dpy)

    def key_event(self, keysym_name: str, pressed: bool) -> Optional[int]:
        if not self._available:
            return None
        ks = self._x11.XStringToKeysym(keysym_name.encode("ascii", errors="ignore"))
        if not ks:
            return None
        kc = int(self._x11.XKeysymToKeycode(self._dpy, ks))
        if not kc:
            return None
        self._xtst.XTestFakeKeyEvent(self._dpy, kc, 1 if pressed else 0, 0)
        self._x11.XFlush(self._dpy)
        return kc

    def release_keycode(self, keycode: int) -> None:
        if not self._available:
            return
        self._xtst.XTestFakeKeyEvent(self._dpy, int(keycode), 0, 0)
        self._x11.XFlush(self._dpy)

    def close(self) -> None:
        if self._available and self._dpy and self._x11:
            self._x11.XCloseDisplay(self._dpy)
            self._dpy = None
            self._available = False


class LinuxRemoteDesktopManager:
    """Linux port of C# RemoteDesktopManager + SendInputController."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._active_sessions: Set[str] = set()
        self._pressed_buttons: Set[int] = set()
        self._pressed_keycodes: Set[int] = set()
        self._x11: Optional[_X11TestBackend] = None
        self._xdotool = shutil.which("xdotool")

    def _ensure_backend(self) -> _X11TestBackend:
        if self._x11 is None:
            self._x11 = _X11TestBackend()
        return self._x11

    def start_session(self, peer_uid: str) -> None:
        with self._lock:
            self._active_sessions.add(peer_uid)
        clog.info("PY:RemoteInput", f"Remote Desktop host session enabled for {peer_uid}")

    def stop_session(self, peer_uid: str) -> None:
        with self._lock:
            self._active_sessions.discard(peer_uid)
            should_release = len(self._active_sessions) == 0
        if should_release:
            self.release_all_input()
        clog.info("PY:RemoteInput", f"Remote Desktop host session stopped for {peer_uid}")

    def stop_all(self) -> None:
        with self._lock:
            self._active_sessions.clear()
        self.release_all_input()
        if self._x11 is not None:
            self._x11.close()
            self._x11 = None

    def release_all_input(self) -> None:
        with self._lock:
            backend = self._x11
            if backend and backend.available:
                for btn in list(self._pressed_buttons):
                    backend.mouse_button(btn, False)
                for kc in list(self._pressed_keycodes):
                    backend.release_keycode(kc)
            self._pressed_buttons.clear()
            self._pressed_keycodes.clear()

    @staticmethod
    def _map_js_button(js_button: int) -> int:
        # JS: 0=Left, 1=Middle, 2=Right -> X11: 1=Left, 2=Middle, 3=Right
        if js_button == 0:
            return 1
        if js_button == 1:
            return 2
        if js_button == 2:
            return 3
        return 0

    def execute_input(self, requester_uid: str, raw_payload: str | dict) -> None:
        with self._lock:
            if requester_uid not in self._active_sessions:
                return

        try:
            outer = json.loads(raw_payload) if isinstance(raw_payload, str) else raw_payload
            if not isinstance(outer, dict):
                return
            cmd_type = str(outer.get("type", ""))
            data = outer.get("payload") or {}
            if isinstance(data, str):
                data = json.loads(data)
            if not isinstance(data, dict):
                return

            with self._lock:
                backend = self._ensure_backend()
                if backend.available:
                    if cmd_type == "mousemove":
                        backend.move_mouse(int(data.get("x", 0)), int(data.get("y", 0)))
                    elif cmd_type == "mousedown":
                        btn = self._map_js_button(int(data.get("button", 0)))
                        if btn:
                            self._pressed_buttons.add(btn)
                            backend.mouse_button(btn, True)
                    elif cmd_type == "mouseup":
                        btn = self._map_js_button(int(data.get("button", 0)))
                        if btn:
                            self._pressed_buttons.discard(btn)
                            backend.mouse_button(btn, False)
                    elif cmd_type == "wheel":
                        backend.wheel(float(data.get("delta", 0)))
                    elif cmd_type in ("keydown", "keyup"):
                        code = str(data.get("code", ""))
                        ks_name = _JS_CODE_TO_KEYSYM.get(code)
                        if not ks_name:
                            key_val = str(data.get("key", ""))
                            if len(key_val) == 1 and key_val.isalnum():
                                ks_name = key_val.lower()
                        if ks_name:
                            pressed = cmd_type == "keydown"
                            kc = backend.key_event(ks_name, pressed)
                            if kc:
                                if pressed:
                                    self._pressed_keycodes.add(kc)
                                else:
                                    self._pressed_keycodes.discard(kc)
                    elif cmd_type == "sendText":
                        text = str(data.get("text", ""))
                        for ch in text:
                            if ch.isalnum():
                                backend.key_event(ch.lower(), True)
                                backend.key_event(ch.lower(), False)
                elif self._xdotool:
                    self._fallback_xdotool(cmd_type, data)
        except Exception as exc:
            clog.error("PY:RemoteInput", f"Remote input command failed from {requester_uid}", exc)

    def _fallback_xdotool(self, cmd_type: str, data: dict) -> None:
        if not self._xdotool:
            return
        if cmd_type == "mousemove":
            subprocess.run([self._xdotool, "mousemove", str(int(data.get("x", 0))), str(int(data.get("y", 0)))], check=False)
        elif cmd_type == "mousedown":
            btn = self._map_js_button(int(data.get("button", 0)))
            if btn:
                subprocess.run([self._xdotool, "mousedown", str(btn)], check=False)
        elif cmd_type == "mouseup":
            btn = self._map_js_button(int(data.get("button", 0)))
            if btn:
                subprocess.run([self._xdotool, "mouseup", str(btn)], check=False)
        elif cmd_type == "sendText":
            text = str(data.get("text", ""))
            if text:
                subprocess.run([self._xdotool, "type", "--clearmodifiers", text], check=False)
