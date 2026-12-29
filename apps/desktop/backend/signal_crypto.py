from __future__ import annotations

import base64
import hmac
import hashlib
import json
import os
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Optional, Tuple

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

SIGNAL_PROTO_VERSION = "signal-v1"
MAX_SKIP = 64


def _b64e(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def _b64d(s: str) -> bytes:
    return base64.b64decode(s)


def _x25519_pub_bytes(priv: X25519PrivateKey) -> bytes:
    return priv.public_key().public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )


def _x25519_priv_bytes(priv: X25519PrivateKey) -> bytes:
    return priv.private_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PrivateFormat.Raw,
        encryption_algorithm=serialization.NoEncryption(),
    )


def _ed25519_pub_bytes(priv: Ed25519PrivateKey) -> bytes:
    return priv.public_key().public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )


def _ed25519_priv_bytes(priv: Ed25519PrivateKey) -> bytes:
    return priv.private_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PrivateFormat.Raw,
        encryption_algorithm=serialization.NoEncryption(),
    )


def _kdf_rk(rk: bytes, dh_out: bytes) -> Tuple[bytes, bytes]:
    derived = HKDF(
        algorithm=hashes.SHA256(),
        length=64,
        salt=rk,
        info=b"HyperArea-Signal-DR-RK",
    ).derive(dh_out)
    return derived[:32], derived[32:]


def _kdf_ck(ck: bytes) -> Tuple[bytes, bytes]:
    next_ck = hmac.new(ck, b"\x02", hashlib.sha256).digest()
    msg_key = hmac.new(ck, b"\x01", hashlib.sha256).digest()
    return next_ck, msg_key


def _x3dh_kdf(ikm: bytes) -> bytes:
    return HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b"\x00" * 32,
        info=b"HyperArea-Signal-X3DH",
    ).derive(ikm)


@dataclass
class RatchetSession:
    rk: bytes
    dhs_priv: bytes
    dhs_pub: bytes
    dhr_pub: Optional[bytes]
    cks: Optional[bytes]
    ckr: Optional[bytes]
    ns: int = 0
    nr: int = 0
    pn: int = 0
    peer_ik_dh: bytes = b""
    init_ek_pub: Optional[bytes] = None  # Attached on PreKey messages until peer replies
    mk_skipped: Dict[str, bytes] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "rk": _b64e(self.rk),
            "dhs_priv": _b64e(self.dhs_priv),
            "dhs_pub": _b64e(self.dhs_pub),
            "dhr_pub": _b64e(self.dhr_pub) if self.dhr_pub else None,
            "cks": _b64e(self.cks) if self.cks else None,
            "ckr": _b64e(self.ckr) if self.ckr else None,
            "ns": self.ns,
            "nr": self.nr,
            "pn": self.pn,
            "peer_ik_dh": _b64e(self.peer_ik_dh) if self.peer_ik_dh else "",
            "init_ek_pub": _b64e(self.init_ek_pub) if self.init_ek_pub else None,
            "mk_skipped": {k: _b64e(v) for k, v in self.mk_skipped.items()},
        }

    @classmethod
    def from_dict(cls, d: dict) -> "RatchetSession":
        return cls(
            rk=_b64d(d["rk"]),
            dhs_priv=_b64d(d["dhs_priv"]),
            dhs_pub=_b64d(d["dhs_pub"]),
            dhr_pub=_b64d(d["dhr_pub"]) if d.get("dhr_pub") else None,
            cks=_b64d(d["cks"]) if d.get("cks") else None,
            ckr=_b64d(d["ckr"]) if d.get("ckr") else None,
            ns=int(d.get("ns", 0)),
            nr=int(d.get("nr", 0)),
            pn=int(d.get("pn", 0)),
            peer_ik_dh=_b64d(d["peer_ik_dh"]) if d.get("peer_ik_dh") else b"",
            init_ek_pub=_b64d(d["init_ek_pub"]) if d.get("init_ek_pub") else None,
            mk_skipped={k: _b64d(v) for k, v in d.get("mk_skipped", {}).items()},
        )


class SignalProtocolEngine:
    """Signal Protocol (X3DH + Double Ratchet + AES-256-GCM) engine for HyperArea."""

    def __init__(self, data_dir: Path, self_uid: str) -> None:
        data_dir.mkdir(parents=True, exist_ok=True)
        self._data_dir = data_dir
        self._self_uid = self_uid
        self._identity_file = data_dir / "signal_identity.json"
        self._sessions_file = data_dir / "signal_sessions.json"
        self._lock = threading.Lock()

        self._ik_dh_priv: X25519PrivateKey
        self._ik_sign_priv: Ed25519PrivateKey
        self._spk_priv: X25519PrivateKey
        self._spk_sig: bytes
        self._sessions: Dict[str, RatchetSession] = {}

        self._load_or_create_identity()
        self._load_sessions()

    def _load_or_create_identity(self) -> None:
        if self._identity_file.exists():
            raw = json.loads(self._identity_file.read_text(encoding="utf-8"))
            self._ik_dh_priv = X25519PrivateKey.from_private_bytes(_b64d(raw["ik_dh_priv"]))
            self._ik_sign_priv = Ed25519PrivateKey.from_private_bytes(_b64d(raw["ik_sign_priv"]))
            self._spk_priv = X25519PrivateKey.from_private_bytes(_b64d(raw["spk_priv"]))
            self._spk_sig = _b64d(raw["spk_sig"])
            return

        self._ik_dh_priv = X25519PrivateKey.generate()
        self._ik_sign_priv = Ed25519PrivateKey.generate()
        self._spk_priv = X25519PrivateKey.generate()
        self._spk_sig = self._ik_sign_priv.sign(_x25519_pub_bytes(self._spk_priv))

        payload = {
            "proto": SIGNAL_PROTO_VERSION,
            "ik_dh_priv": _b64e(_x25519_priv_bytes(self._ik_dh_priv)),
            "ik_sign_priv": _b64e(_ed25519_priv_bytes(self._ik_sign_priv)),
            "spk_priv": _b64e(_x25519_priv_bytes(self._spk_priv)),
            "spk_sig": _b64e(self._spk_sig),
        }
        self._identity_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        try:
            os.chmod(self._identity_file, 0o600)
        except OSError:
            pass

    def _load_sessions(self) -> None:
        if not self._sessions_file.exists():
            return
        try:
            raw = json.loads(self._sessions_file.read_text(encoding="utf-8"))
            for peer_uid, s_dict in raw.items():
                self._sessions[peer_uid] = RatchetSession.from_dict(s_dict)
        except (OSError, ValueError, KeyError) as exc:
            from central_logger import clog
            clog.warn("PY:Signal", f"Corrupted signal_sessions.json reset: {exc}")
            self._sessions = {}

    def _save_sessions(self) -> None:
        data = {uid: sess.to_dict() for uid, sess in self._sessions.items()}
        self._sessions_file.write_text(json.dumps(data, indent=2), encoding="utf-8")
        try:
            os.chmod(self._sessions_file, 0o600)
        except OSError:
            pass

    def get_public_bundle_json(self) -> str:
        return json.dumps(
            {
                "proto": SIGNAL_PROTO_VERSION,
                "ik_dh": _b64e(_x25519_pub_bytes(self._ik_dh_priv)),
                "ik_sign": _b64e(_ed25519_pub_bytes(self._ik_sign_priv)),
                "spk": _b64e(_x25519_pub_bytes(self._spk_priv)),
                "spk_sig": _b64e(self._spk_sig),
            },
            separators=(",", ":"),
        )

    @staticmethod
    def parse_and_verify_bundle(bundle_json: str) -> Tuple[bytes, bytes]:
        bundle = json.loads(bundle_json)
        if bundle.get("proto") != SIGNAL_PROTO_VERSION:
            raise ValueError("Unsupported Signal bundle version")
        ik_dh = _b64d(bundle["ik_dh"])
        ik_sign = _b64d(bundle["ik_sign"])
        spk = _b64d(bundle["spk"])
        spk_sig = _b64d(bundle["spk_sig"])
        Ed25519PublicKey.from_public_bytes(ik_sign).verify(spk_sig, spk)
        return ik_dh, spk

    def _init_alice_session(self, peer_uid: str, peer_bundle_json: str) -> RatchetSession:
        peer_ik_dh_bytes, peer_spk_bytes = self.parse_and_verify_bundle(peer_bundle_json)
        peer_ik_pub = X25519PublicKey.from_public_bytes(peer_ik_dh_bytes)
        peer_spk_pub = X25519PublicKey.from_public_bytes(peer_spk_bytes)

        ek_priv = X25519PrivateKey.generate()
        ek_pub_bytes = _x25519_pub_bytes(ek_priv)

        # X3DH: DH1 = DH(IK_A, SPK_B), DH2 = DH(EK_A, IK_B), DH3 = DH(EK_A, SPK_B)
        dh1 = self._ik_dh_priv.exchange(peer_spk_pub)
        dh2 = ek_priv.exchange(peer_ik_pub)
        dh3 = ek_priv.exchange(peer_spk_pub)
        sk = _x3dh_kdf(dh1 + dh2 + dh3)

        dhs_priv = X25519PrivateKey.generate()
        dhs_pub_bytes = _x25519_pub_bytes(dhs_priv)
        rk, cks = _kdf_rk(sk, dhs_priv.exchange(peer_spk_pub))

        sess = RatchetSession(
            rk=rk,
            dhs_priv=_x25519_priv_bytes(dhs_priv),
            dhs_pub=dhs_pub_bytes,
            dhr_pub=peer_spk_bytes,
            cks=cks,
            ckr=None,
            ns=0,
            nr=0,
            pn=0,
            peer_ik_dh=peer_ik_dh_bytes,
            init_ek_pub=ek_pub_bytes,
        )
        self._sessions[peer_uid] = sess
        return sess

    def _init_bob_session(self, peer_uid: str, alice_ik_dh_bytes: bytes, alice_ek_bytes: bytes) -> RatchetSession:
        alice_ik_pub = X25519PublicKey.from_public_bytes(alice_ik_dh_bytes)
        alice_ek_pub = X25519PublicKey.from_public_bytes(alice_ek_bytes)

        # X3DH receiver side: DH1 = DH(SPK_B, IK_A), DH2 = DH(IK_B, EK_A), DH3 = DH(SPK_B, EK_A)
        dh1 = self._spk_priv.exchange(alice_ik_pub)
        dh2 = self._ik_dh_priv.exchange(alice_ek_pub)
        dh3 = self._spk_priv.exchange(alice_ek_pub)
        sk = _x3dh_kdf(dh1 + dh2 + dh3)

        sess = RatchetSession(
            rk=sk,
            dhs_priv=_x25519_priv_bytes(self._spk_priv),
            dhs_pub=_x25519_pub_bytes(self._spk_priv),
            dhr_pub=None,
            cks=None,
            ckr=None,
            ns=0,
            nr=0,
            pn=0,
            peer_ik_dh=alice_ik_dh_bytes,
            init_ek_pub=None,
        )
        self._sessions[peer_uid] = sess
        return sess

    def _dh_ratchet(self, sess: RatchetSession, header_dh_bytes: bytes) -> None:
        sess.pn = sess.ns
        sess.ns = 0
        sess.nr = 0
        sess.dhr_pub = header_dh_bytes
        sess.init_ek_pub = None

        dhs_priv = X25519PrivateKey.from_private_bytes(sess.dhs_priv)
        peer_dh = X25519PublicKey.from_public_bytes(header_dh_bytes)
        sess.rk, sess.ckr = _kdf_rk(sess.rk, dhs_priv.exchange(peer_dh))

        new_dhs = X25519PrivateKey.generate()
        sess.dhs_priv = _x25519_priv_bytes(new_dhs)
        sess.dhs_pub = _x25519_pub_bytes(new_dhs)
        sess.rk, sess.cks = _kdf_rk(sess.rk, new_dhs.exchange(peer_dh))

    def _skip_message_keys(self, sess: RatchetSession, until: int) -> None:
        if sess.ckr is None or sess.dhr_pub is None:
            return
        if sess.nr + MAX_SKIP < until:
            raise ValueError("Too many skipped Signal messages")
        while sess.nr < until:
            sess.ckr, mk = _kdf_ck(sess.ckr)
            sess.mk_skipped[f"{_b64e(sess.dhr_pub)}:{sess.nr}"] = mk
            sess.nr += 1

    def encrypt_for_peer(self, peer_uid: str, peer_bundle_json: str, plaintext: bytes) -> str:
        with self._lock:
            sess = self._sessions.get(peer_uid)
            if sess is None:
                sess = self._init_alice_session(peer_uid, peer_bundle_json)
            if sess.cks is None:
                if sess.dhr_pub is None:
                    sess = self._init_alice_session(peer_uid, peer_bundle_json)
                else:
                    new_dhs = X25519PrivateKey.generate()
                    sess.dhs_priv = _x25519_priv_bytes(new_dhs)
                    sess.dhs_pub = _x25519_pub_bytes(new_dhs)
                    peer_dh = X25519PublicKey.from_public_bytes(sess.dhr_pub)
                    sess.rk, sess.cks = _kdf_rk(sess.rk, new_dhs.exchange(peer_dh))

            assert sess.cks is not None
            sess.cks, mk = _kdf_ck(sess.cks)
            header = {
                "dh": _b64e(sess.dhs_pub),
                "pn": sess.pn,
                "n": sess.ns,
            }
            sess.ns += 1

            envelope: dict = {
                "proto": SIGNAL_PROTO_VERSION,
                "sender_uid": self._self_uid,
                "header": header,
            }
            if sess.init_ek_pub is not None:
                envelope["prekey"] = {
                    "ik_dh": _b64e(_x25519_pub_bytes(self._ik_dh_priv)),
                    "ek": _b64e(sess.init_ek_pub),
                }

            nonce = os.urandom(12)
            aad = json.dumps(header, sort_keys=True, separators=(",", ":")).encode("utf-8")
            ct = AESGCM(mk).encrypt(nonce, plaintext, aad)
            envelope["nonce"] = _b64e(nonce)
            envelope["ciphertext"] = _b64e(ct)

            self._save_sessions()
            return json.dumps(envelope, separators=(",", ":"))

    def decrypt_from_peer(self, envelope_json: str) -> Tuple[str, bytes]:
        with self._lock:
            env = json.loads(envelope_json)
            if env.get("proto") != SIGNAL_PROTO_VERSION:
                raise ValueError("Not a Signal Protocol packet")

            sender_uid = env["sender_uid"]
            header = env["header"]
            header_dh = _b64d(header["dh"])
            pn = int(header["pn"])
            n = int(header["n"])
            nonce = _b64d(env["nonce"])
            ct = _b64d(env["ciphertext"])
            aad = json.dumps(header, sort_keys=True, separators=(",", ":")).encode("utf-8")

            sess = self._sessions.get(sender_uid)
            if "prekey" in env:
                pk = env["prekey"]
                alice_ik = _b64d(pk["ik_dh"])
                alice_ek = _b64d(pk["ek"])
                # Re-initialize if no session or new X3DH handshake
                if sess is None or (sess.nr == 0 and sess.dhr_pub is None) or sess.peer_ik_dh != alice_ik:
                    sess = self._init_bob_session(sender_uid, alice_ik, alice_ek)

            if sess is None:
                raise ValueError(f"No Signal session for peer {sender_uid}")

            skip_key = f"{header['dh']}:{n}"
            if skip_key in sess.mk_skipped:
                mk = sess.mk_skipped.pop(skip_key)
                pt = AESGCM(mk).decrypt(nonce, ct, aad)
                self._save_sessions()
                return sender_uid, pt

            if sess.dhr_pub != header_dh:
                self._skip_message_keys(sess, pn)
                self._dh_ratchet(sess, header_dh)

            self._skip_message_keys(sess, n)
            assert sess.ckr is not None
            sess.ckr, mk = _kdf_ck(sess.ckr)
            sess.nr += 1
            pt = AESGCM(mk).decrypt(nonce, ct, aad)
            self._save_sessions()
            return sender_uid, pt

    def derive_file_key_for_peer(self, peer_bundle_json: str) -> Tuple[bytes, str]:
        """Ephemeral X25519 ECDH key derivation for encrypted file transfers."""
        _peer_ik, peer_spk = self.parse_and_verify_bundle(peer_bundle_json)
        eph_priv = X25519PrivateKey.generate()
        shared = eph_priv.exchange(X25519PublicKey.from_public_bytes(peer_spk))
        key = HKDF(
            algorithm=hashes.SHA256(),
            length=32,
            salt=None,
            info=b"HyperArea-Signal-FileKey",
        ).derive(shared)
        return key, _b64e(_x25519_pub_bytes(eph_priv))

    def derive_file_key_from_ephemeral(self, eph_pub_b64: str) -> bytes:
        eph_pub = X25519PublicKey.from_public_bytes(_b64d(eph_pub_b64))
        shared = self._spk_priv.exchange(eph_pub)
        return HKDF(
            algorithm=hashes.SHA256(),
            length=32,
            salt=None,
            info=b"HyperArea-Signal-FileKey",
        ).derive(shared)
