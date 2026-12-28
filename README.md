# HyperArea

Hibrit (Merkezi Sunucu + Yerel LAN/P2P) iletişim ve uzak yönetim ekosistemi.

## Klasör Yapısı

- `apps/`
  - `desktop-windows/` — Mevcut Windows masaüstü projeleri (`.NET Framework 4.7.2` + `CefSharp`)
    - `Hyper_Area/` — Ana masaüstü istemcisi (LAN/P2P, Uzak Masaüstü, Dosya Transferi, Sesli Arama, `HyperUI`)
    - `HyperTerminal/` — Uzak terminal yardımcı konsol istemcisi
    - `Hyper_Area_CLI/` — Eski HTTP/PHP test CLI prototipi
  - `android/`
    - `server-client/` — Güncel merkezi sunucu tabanlı Android istemcisi (Signal Protocol, Socket.io, Room/SQLCipher, FCM, WebView)
    - `lan-client/` — Yerel ağ (LAN/P2P) Android istemcisi (UDP Discovery, RSA/AES, WebView)
- `server/` — Merkezi Node.js backend sunucusu (Express, Socket.io, MongoDB, Redis, FCM)
- `assets/` — Ortak logo ve ikon dosyaları
- `docs/` — Proje notları ve planlama belgeleri
- `_archive/` — Eski `.rar`/`.zip` yedekleri ve eski kopyalar (Git tarafından izlenmez)
