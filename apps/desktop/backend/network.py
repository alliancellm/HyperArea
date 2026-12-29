from __future__ import annotations

import ipaddress
import json
import socket
import subprocess
from dataclasses import dataclass
from typing import List


@dataclass
class NetworkInterfaceInfo:
    Name: str
    Description: str
    IpAddress: str
    BroadcastAddress: str = "255.255.255.255"

    def to_ui_dict(self) -> dict:
        return {
            "Name": self.Name,
            "Description": self.Description,
            "IpAddress": self.IpAddress,
        }


def get_active_network_interfaces() -> List[NetworkInterfaceInfo]:
    interfaces: List[NetworkInterfaceInfo] = []
    try:
        out = subprocess.check_output(["ip", "-j", "-4", "addr", "show", "up"], text=True, timeout=3)
        data = json.loads(out)
        for iface in data:
            name = iface.get("ifname", "")
            if not name or name == "lo":
                continue
            for addr_info in iface.get("addr_info", []):
                if addr_info.get("family") != "inet":
                    continue
                ip = addr_info.get("local")
                prefix = addr_info.get("prefixlen", 24)
                if not ip or ip.startswith("127."):
                    continue
                net = ipaddress.IPv4Interface(f"{ip}/{prefix}").network
                bcast = addr_info.get("broadcast") or str(net.broadcast_address)
                interfaces.append(
                    NetworkInterfaceInfo(
                        Name=name,
                        Description=f"{name} ({ip}/{prefix})",
                        IpAddress=ip,
                        BroadcastAddress=bcast,
                    )
                )
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        from central_logger import clog
        clog.warn("PY:Network", f"ip addr enumeration fallback triggered: {exc}")

    if not interfaces:
        ip = get_primary_ip()
        interfaces.append(
            NetworkInterfaceInfo(
                Name="default",
                Description=f"Default ({ip})",
                IpAddress=ip,
                BroadcastAddress="255.255.255.255",
            )
        )
    return interfaces


def get_primary_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def get_broadcast_for_ip(ip_address: str) -> str:
    for iface in get_active_network_interfaces():
        if iface.IpAddress == ip_address:
            return iface.BroadcastAddress
    return "255.255.255.255"
