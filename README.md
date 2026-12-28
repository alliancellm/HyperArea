# HyperArea

**HyperArea**, merkezi sunucu (WAN) ve yerel ağ (LAN/P2P) modlarını birleştiren, uçtan uca **Signal Protocol (X3DH + Double Ratchet + AES-256-GCM)** şifrelemeli çapraz platform iletişim ve uzak yönetim ekosistemidir.

## Temel Özellikler

- **Signal Protocol E2EE:** `X25519` + `Ed25519` imzalı PreKey Bundle değişimi, X3DH ilk el sıkışma, Double Ratchet ileri/geri gizlilik ve `AES-256-GCM` kimlik doğrulamalı şifreleme.
- **Yerel Ağ (LAN/P2P) Modu:** İnternet gerektirmeden UDP yayın (`49121`) ile otomatik cihaz keşfi, doğrudan şifreli mesajlaşma (`49111`) ve onaylı şifreli dosya transferi (`49131`).
- **Uzak Yönetim Araçları (`49141` Signal Birleşik Kanal):**
  - **Uzak Terminal:** Linux `pty` (`/bin/bash`) tabanlı etkileşimli uzak kabuk.
  - **Uzak Dosya Gezgini:** Uzak disk ve dizin gezintisi.
  - **Sesli / Görüntülü Arama & Uzak Masaüstü:** Signal şifreli kanal üzerinden WebRTC sinyalleşme.
- **Merkezi Sunucu (WAN) Modu:** Node.js + Socket.io + MongoDB + Redis + Firebase Cloud Messaging (FCM) ile çevrimdışı bildirim ve mesajlaşma altyapısı.

---

## Depo Yapısı

```text
HyperArea/
├── apps/
│   ├── desktop/                 # Yeni çapraz platform masaüstü istemcisi (Python + Spectra v0.6 + Signal Protocol)
│   ├── desktop-windows/         # Eski Windows masaüstü referans projeleri (.NET 4.7.2 + CefSharp)
│   │   ├── Hyper_Area/
│   │   ├── HyperTerminal/
│   │   └── Hyper_Area_CLI/
│   └── android/
│       ├── server-client/       # Güncel merkezi sunucu tabanlı Android istemcisi (Java + WebView + Signal + Room)
│       └── lan-client/          # Yerel ağ (LAN/P2P) Android istemcisi
├── server/                      # Merkezi Node.js backend sunucusu (Express, Socket.io, MongoDB, Redis, FCM)
├── assets/                      # Ortak logo, ikon ve SVG varlıkları
└── docs/                        # Planlama ve özellik notları
```

---

## Hızlı Başlangıç (Linux Masaüstü — Spectra)

### Gereksinimler
- Python 3.10+
- Linux WebKitGTK (`WebKit2 4.1`)
- `cryptography` ve `spectra` (proje içi `.venv` ile yönetilir)

### Kurulum ve Dev Çalıştırma
```bash
cd apps/desktop
python3 -m venv --system-site-packages .venv
.venv/bin/pip install cryptography git+https://github.com/SIRIUS-B1T3/spectra.git@v0.6.0
./run_dev.sh
```

Spectra **Prism DevKit** ile profilleme ve canlı IPC/VFS izleme:
```bash
cd apps/desktop
.venv/bin/spectra devkit install
./run_dev.sh --inspect balanced
```

### İki Bilgisayar Arası LAN Testi İçin Portlar
| Port | Protokol | Amaç |
| :--- | :--- | :--- |
| `49121` | UDP | LAN cihaz keşfi ve Signal PreKey Bundle değişimi |
| `49111` | TCP | Signal E2EE mesajlaşma |
| `49131` | TCP | X25519 ECDH + AES-256-CTR şifreli dosya transferi |
| `49141` | TCP | Birleşik Signal kanalı (Uzak Terminal, Gezgin, WebRTC Sinyalleşme) |

---

## Sunucu (`server/`) Başlatma
```bash
cd server
cp env.example .env   # MongoDB, Redis ve Firebase ayarlarını düzenleyin
npm install
npm start
```

## Android (`apps/android/server-client/`) Derleme
```bash
cd apps/android/server-client
./gradlew assembleDebug
```
