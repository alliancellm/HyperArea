from __future__ import annotations

import json
import socket
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable, Dict, List, Optional

from central_logger import clog
from config import AppSettings, NetworkConfig
from network import get_active_network_interfaces, get_broadcast_for_ip, get_primary_ip

MSG_HELLO = 0
MSG_QUERY_INFO = 1
MSG_INFO_RESPONSE = 2
MSG_INFO_UPDATE = 3


@dataclass
class DeviceInfo:
    IpAddress: str
    UserName: str
    About: str
    UID: str
    PublicKey: str
    LastSeen: float
    IsOnline: bool = True

    def to_ui_dict(self) -> dict:
        iso_seen = datetime.fromtimestamp(self.LastSeen, tz=timezone.utc).isoformat()
        return {
            "IpAddress": self.IpAddress,
            "UserName": self.UserName,
            "About": self.About,
            "UID": self.UID,
            "PublicKey": self.PublicKey,
            "LastSeen": iso_seen,
            "IsOnline": self.IsOnline,
        }


class DeviceRegistry:
    OFFLINE_TIMEOUT_SECONDS = 12.0

    def __init__(self, on_updated: Callable[[List[dict]], None]) -> None:
        self._devices: Dict[str, DeviceInfo] = {}
        self._lock = threading.Lock()
        self._on_updated = on_updated

    def upsert(self, dev: DeviceInfo) -> None:
        with self._lock:
            self._devices[dev.UID] = dev
            snapshot = [d.to_ui_dict() for d in self._devices.values()]
        self._on_updated(snapshot)

    def get(self, uid: str) -> Optional[DeviceInfo]:
        with self._lock:
            return self._devices.get(uid)

    def all_ui(self) -> List[dict]:
        with self._lock:
            return [d.to_ui_dict() for d in self._devices.values()]

    def touch(self, uid: str, ip_address: str) -> bool:
        """Returns True if device is unknown or missing PublicKey (needs QueryInfo)."""
        now = time.time()
        changed = False
        needs_query = False
        with self._lock:
            dev = self._devices.get(uid)
            if dev is None:
                needs_query = True
            else:
                dev.LastSeen = now
                if dev.IpAddress != ip_address:
                    dev.IpAddress = ip_address
                    changed = True
                if not dev.IsOnline:
                    dev.IsOnline = True
                    changed = True
                if not dev.PublicKey:
                    needs_query = True
            snapshot = [d.to_ui_dict() for d in self._devices.values()] if changed else None
        if snapshot is not None:
            self._on_updated(snapshot)
        return needs_query

    def update_field(self, uid: str, prop_name: str, new_value: str) -> None:
        changed = False
        with self._lock:
            dev = self._devices.get(uid)
            if dev is not None and prop_name in ("UserName", "About", "IpAddress"):
                setattr(dev, prop_name, str(new_value))
                dev.LastSeen = time.time()
                changed = True
            snapshot = [d.to_ui_dict() for d in self._devices.values()] if changed else None
        if snapshot is not None:
            self._on_updated(snapshot)

    def check_offline(self, self_uid: str) -> None:
        now = time.time()
        changed = False
        with self._lock:
            for uid, dev in self._devices.items():
                if uid == self_uid:
                    dev.IsOnline = True
                    dev.LastSeen = now
                    continue
                if dev.IsOnline and (now - dev.LastSeen) > self.OFFLINE_TIMEOUT_SECONDS:
                    dev.IsOnline = False
                    changed = True
            snapshot = [d.to_ui_dict() for d in self._devices.values()] if changed else None
        if snapshot is not None:
            self._on_updated(snapshot)


class DiscoveryManager:
    BROADCAST_INTERVAL = 4.0

    def __init__(
        self,
        settings: AppSettings,
        public_key_xml: str,
        registry: DeviceRegistry,
    ) -> None:
        self._settings = settings
        self._public_key_xml = public_key_xml
        self._registry = registry
        self._stop_event = threading.Event()
        self._sock: Optional[socket.socket] = None
        self._local_ip = self._resolve_ip(settings.ip)
        self._broadcast_ip = get_broadcast_for_ip(self._local_ip)
        self._threads: List[threading.Thread] = []

    @property
    def local_ip(self) -> str:
        return self._local_ip

    def _resolve_ip(self, preferred: str) -> str:
        active = get_active_network_interfaces()
        if preferred and any(i.IpAddress == preferred for i in active):
            return preferred
        chosen = active[0].IpAddress if active else get_primary_ip()
        self._settings.ip = chosen
        self._settings.save()
        return chosen

    def start(self) -> None:
        self._stop_event.clear()
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if hasattr(socket, "SO_REUSEPORT"):
            try:
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
            except OSError:
                pass
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        sock.settimeout(1.0)
        sock.bind(("0.0.0.0", NetworkConfig.DISCOVERY_PORT))
        self._sock = sock

        self._threads = [
            threading.Thread(target=self._listen_loop, name="discovery-listen", daemon=True),
            threading.Thread(target=self._broadcast_loop, name="discovery-bcast", daemon=True),
        ]
        for t in self._threads:
            t.start()
        self.broadcast_hello()

    def stop(self) -> None:
        self._stop_event.set()
        if self._sock:
            try:
                self._sock.close()
            except OSError:
                pass
            self._sock = None

    def _send_json(self, payload: dict, target_ip: str) -> None:
        if not self._sock:
            return
        try:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self._sock.sendto(data, (target_ip, NetworkConfig.DISCOVERY_PORT))
        except OSError:
            pass

    def _get_broadcast_targets(self) -> List[str]:
        targets = {self._broadcast_ip, "255.255.255.255"}
        for iface in get_active_network_interfaces():
            if iface.BroadcastAddress:
                targets.add(iface.BroadcastAddress)
        return sorted(targets)

    def broadcast_hello(self) -> None:
        payload = {
            "Type": MSG_HELLO,
            "UID": self._settings.uid,
            "IpAddress": self._local_ip,
        }
        for bcast_ip in self._get_broadcast_targets():
            self._send_json(payload, bcast_ip)

    def broadcast_info_update(self, prop_name: str, new_value: str) -> None:
        payload = {
            "Type": MSG_INFO_UPDATE,
            "UID": self._settings.uid,
            "PropertyName": prop_name,
            "NewValue": new_value,
        }
        for bcast_ip in self._get_broadcast_targets():
            self._send_json(payload, bcast_ip)

    def _send_query_info(self, target_ip: str) -> None:
        self._send_json(
            {
                "Type": MSG_QUERY_INFO,
                "UID": self._settings.uid,
                "RequesterIpAddress": self._local_ip,
            },
            target_ip,
        )

    def _send_info_response(self, target_ip: str) -> None:
        self._send_json(
            {
                "Type": MSG_INFO_RESPONSE,
                "UID": self._settings.uid,
                "UserName": self._settings.username,
                "About": self._settings.about,
                "IpAddress": self._local_ip,
                "PublicKey": self._public_key_xml,
                "IsOnline": True,
            },
            target_ip,
        )

    def _broadcast_loop(self) -> None:
        while not self._stop_event.wait(self.BROADCAST_INTERVAL):
            self.broadcast_hello()
            self._registry.check_offline(self._settings.uid)

    def _listen_loop(self) -> None:
        while not self._stop_event.is_set() and self._sock:
            try:
                raw, addr = self._sock.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break

            sender_ip = addr[0]
            try:
                msg = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                clog.warn("PY:Discovery", f"Malformed UDP discovery packet from {sender_ip}: {exc}")
                continue

            uid = msg.get("UID")
            msg_type = msg.get("Type")
            if not uid or uid == self._settings.uid:
                continue

            if msg_type == MSG_HELLO:
                peer_ip = msg.get("IpAddress") or sender_ip
                if self._registry.touch(uid, peer_ip):
                    self._send_query_info(peer_ip)
            elif msg_type == MSG_QUERY_INFO:
                req_ip = msg.get("RequesterIpAddress") or sender_ip
                self._send_info_response(req_ip)
            elif msg_type == MSG_INFO_RESPONSE:
                peer_ip = msg.get("IpAddress") or sender_ip
                self._registry.upsert(
                    DeviceInfo(
                        IpAddress=peer_ip,
                        UserName=msg.get("UserName") or uid,
                        About=msg.get("About") or "",
                        UID=uid,
                        PublicKey=msg.get("PublicKey") or "",
                        LastSeen=time.time(),
                        IsOnline=True,
                    )
                )
            elif msg_type == MSG_INFO_UPDATE:
                prop = msg.get("PropertyName")
                val = msg.get("NewValue")
                if prop and val is not None:
                    self._registry.update_field(uid, prop, str(val))
