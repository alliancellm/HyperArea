/* HyperArea Remote Suite Overlay (Terminal PTY, Remote Explorer, WebRTC Call & Screen Share)
 * Runs natively inside Spectra using `window.__spectra__.invoke("remote_send", ...)` and event listeners.
 */
(function () {
  "use strict";

  const sp = window.__spectra__;
  if (!sp) return;

  const state = {
    activeTool: null,
    targetUid: null,
    pc: null,
    localStream: null,
    currentPath: "",
  };

  function ensureModal() {
    let el = document.getElementById("ha-remote-modal");
    if (el) return el;
    el = document.createElement("div");
    el.id = "ha-remote-modal";
    el.style.cssText =
      "display:none;position:fixed;inset:0;z-index:9999;background:rgba(10,12,18,0.78);backdrop-filter:blur(6px);align-items:center;justify-content:center;font-family:system-ui,sans-serif;";
    el.innerHTML = `
      <div style="width:min(920px,92vw);height:min(640px,86vh);background:#151821;color:#e8ecf4;border:1px solid #2b3245;border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.6);">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#1c2130;border-bottom:1px solid #2b3245;">
          <strong id="ha-rm-title">HyperArea Remote</strong>
          <button id="ha-rm-close" style="background:#e74c3c;color:#fff;border:0;border-radius:6px;padding:4px 12px;cursor:pointer;">Kapat</button>
        </div>
        <div id="ha-rm-body" style="flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px;"></div>
      </div>`;
    document.body.appendChild(el);
    el.querySelector("#ha-rm-close").onclick = closeModal;
    return el;
  }

  function closeModal() {
    const el = document.getElementById("ha-remote-modal");
    if (el) el.style.display = "none";
    if (state.activeTool === "terminal" && state.targetUid) {
      sp.invoke("remote_send", { target_uid: state.targetUid, packet: { type: "terminal_close" } });
    }
    if (state.activeTool === "call" && state.targetUid) {
      sp.invoke("remote_send", { target_uid: state.targetUid, packet: { type: "call_end" } });
    }
    cleanupRtc();
    state.activeTool = null;
    state.targetUid = null;
  }

  function cleanupRtc() {
    if (state.pc) {
      try { state.pc.close(); } catch (_) {}
      state.pc = null;
    }
    if (state.localStream) {
      state.localStream.getTracks().forEach((t) => t.stop());
      state.localStream = null;
    }
  }

  function openTerminal(uid) {
    const modal = ensureModal();
    state.activeTool = "terminal";
    state.targetUid = uid;
    modal.style.display = "flex";
    modal.querySelector("#ha-rm-title").textContent = "Uzak Terminal (Signal E2EE) · " + uid;
    const body = modal.querySelector("#ha-rm-body");
    body.innerHTML = `
      <pre id="ha-term-out" style="flex:1;margin:0;padding:12px;background:#0b0d12;color:#7ee787;border-radius:8px;overflow:auto;font:13px/1.45 ui-monospace,monospace;white-space:pre-wrap;"></pre>
      <div style="display:flex;gap:8px;">
        <input id="ha-term-in" type="text" placeholder="Komut yazıp Enter'a basın (örn: ls -la, uname -a)..." style="flex:1;padding:10px;border-radius:8px;border:1px solid #2b3245;background:#0b0d12;color:#fff;font-family:ui-monospace,monospace;" />
        <button id="ha-term-send" style="padding:0 16px;border-radius:8px;border:0;background:#3b82f6;color:#fff;cursor:pointer;">Gönder</button>
      </div>`;
    const input = body.querySelector("#ha-term-in");
    const sendCmd = () => {
      const cmd = input.value;
      input.value = "";
      sp.invoke("remote_send", { target_uid: uid, packet: { type: "terminal_input", data: cmd + "\n" } });
    };
    body.querySelector("#ha-term-send").onclick = sendCmd;
    input.onkeydown = (e) => { if (e.key === "Enter") sendCmd(); };
    input.focus();
  }

  function openExplorer(uid) {
    const modal = ensureModal();
    state.activeTool = "explorer";
    state.targetUid = uid;
    modal.style.display = "flex";
    modal.querySelector("#ha-rm-title").textContent = "Uzak Dosya Gezgini (Signal E2EE) · " + uid;
    const body = modal.querySelector("#ha-rm-body");
    body.innerHTML = `
      <div style="display:flex;gap:8px;">
        <input id="ha-exp-path" type="text" placeholder="/home/..." style="flex:1;padding:8px 10px;border-radius:8px;border:1px solid #2b3245;background:#0b0d12;color:#fff;" />
        <button id="ha-exp-go" style="padding:0 14px;border-radius:8px;border:0;background:#3b82f6;color:#fff;cursor:pointer;">Git</button>
      </div>
      <div id="ha-exp-drives" style="display:flex;gap:8px;flex-wrap:wrap;"></div>
      <div id="ha-exp-list" style="flex:1;overflow:auto;background:#0b0d12;border-radius:8px;padding:10px;font-size:13px;">Yükleniyor...</div>`;
    const go = (p) => sp.invoke("remote_send", { target_uid: uid, packet: { type: "explorer_dir_req", path: p } });
    body.querySelector("#ha-exp-go").onclick = () => go(body.querySelector("#ha-exp-path").value);
    body.querySelector("#ha-exp-path").onkeydown = (e) => { if (e.key === "Enter") go(e.target.value); };
  }

  async function startWebRtc(uid, isOfferer, mode, videoEnabled) {
    cleanupRtc();
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    state.pc = pc;
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sp.invoke("remote_send", { target_uid: uid, packet: { type: "rtc_signal", signal: { type: "candidate", candidate: ev.candidate } } });
      }
    };
    pc.ontrack = (ev) => {
      const vid = document.getElementById("ha-rtc-remote");
      if (vid && ev.streams && ev.streams[0]) {
        vid.srcObject = ev.streams[0];
        vid.play().catch(() => {});
      }
    };
    try {
      if (mode === "desktop") {
        if (!isOfferer && navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
          state.localStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
          state.localStream.getTracks().forEach((t) => pc.addTrack(t, state.localStream));
        }
      } else if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        state.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: !!videoEnabled });
        state.localStream.getTracks().forEach((t) => pc.addTrack(t, state.localStream));
      }
    } catch (e) {
      const st = document.getElementById("ha-rtc-status");
      if (st) st.textContent = "Medya erişim uyarısı: " + e.message;
    }

    if (isOfferer) {
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await pc.setLocalDescription(offer);
      sp.invoke("remote_send", { target_uid: uid, packet: { type: "rtc_signal", signal: { type: "offer", sdp: offer.sdp } } });
    }
  }

  function openRtcModal(tool, uid, statusText) {
    const modal = ensureModal();
    state.activeTool = tool;
    state.targetUid = uid;
    modal.style.display = "flex";
    modal.querySelector("#ha-rm-title").textContent = (tool === "desktop" ? "Uzak Masaüstü" : "Sesli/Görüntülü Arama") + " (Signal E2EE) · " + uid;
    const body = modal.querySelector("#ha-rm-body");
    body.innerHTML = `
      <div id="ha-rtc-status" style="padding:8px 12px;background:#1c2130;border-radius:8px;font-size:13px;">${statusText}</div>
      <video id="ha-rtc-remote" autoplay playsinline style="flex:1;width:100%;background:#000;border-radius:10px;object-fit:contain;"></video>`;
  }

  sp.listen("hyperarea:open_tool", (pl) => {
    if (!pl) return;
    if (pl.tool === "terminal") openTerminal(pl.uid);
    else if (pl.tool === "explorer") openExplorer(pl.uid);
    else if (pl.tool === "call") openRtcModal("call", pl.uid, "Arama isteği gönderildi, yanıt bekleniyor...");
    else if (pl.tool === "desktop") openRtcModal("desktop", pl.uid, "Uzak masaüstü bağlantı isteği gönderildi...");
  });

  sp.listen("hyperarea:terminal", (pl) => {
    const out = document.getElementById("ha-term-out");
    if (out && pl && pl.data) {
      out.textContent += pl.data;
      out.scrollTop = out.scrollHeight;
    }
  });

  sp.listen("hyperarea:explorer", (pl) => {
    if (!pl) return;
    if (pl.kind === "drives") {
      const box = document.getElementById("ha-exp-drives");
      if (!box) return;
      box.innerHTML = "";
      (pl.drives || []).forEach((d) => {
        const btn = document.createElement("button");
        btn.textContent = d.label + " (" + d.letter + ")";
        btn.style.cssText = "padding:6px 12px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;";
        btn.onclick = () => sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "explorer_dir_req", path: d.letter } });
        box.appendChild(btn);
      });
      if (pl.drives && pl.drives[0]) {
        sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "explorer_dir_req", path: pl.drives[0].letter } });
      }
    } else if (pl.kind === "dir") {
      const pathIn = document.getElementById("ha-exp-path");
      const list = document.getElementById("ha-exp-list");
      if (pathIn) pathIn.value = pl.path || "";
      if (!list) return;
      if (pl.error) {
        list.textContent = "Hata: " + pl.error;
        return;
      }
      list.innerHTML = "";
      (pl.entries || []).forEach((item) => {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;justify-content:space-between;padding:6px 8px;border-bottom:1px solid #1e2433;cursor:pointer;";
        row.innerHTML = `<span>${item.Type === "folder" ? "📁 " : "📄 "}${item.Name}</span><span style="opacity:.6;">${item.Type === "file" ? (item.Size + " B") : "Klasör"}</span>`;
        if (item.Type === "folder") {
          row.onclick = () => sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "explorer_dir_req", path: item.Path } });
        }
        list.appendChild(row);
      });
    }
  });

  sp.listen("hyperarea:call_event", (pl) => {
    if (!pl) return;
    if (pl.kind === "incoming") {
      if (confirm((pl.name || pl.uid) + " sizi arıyor. Kabul ediyor musunuz?")) {
        openRtcModal("call", pl.uid, "Bağlanılıyor...");
        sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "call_accept" } });
        startWebRtc(pl.uid, false, "call", pl.video);
      } else {
        sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "call_reject" } });
      }
    } else if (pl.kind === "accepted") {
      const st = document.getElementById("ha-rtc-status");
      if (st) st.textContent = "Bağlantı kabul edildi, WebRTC kuruluyor...";
      startWebRtc(pl.uid, true, "call", false);
    } else if (pl.kind === "rejected" || pl.kind === "ended") {
      if (typeof window.showToast === "function") window.showToast("Arama sonlandırıldı.", "info");
      closeModal();
    }
  });

  sp.listen("hyperarea:desktop", (pl) => {
    if (!pl) return;
    if (pl.kind === "request") {
      if (confirm((pl.name || pl.uid) + " ekranınızı görmek istiyor. İzin veriyor musunuz?")) {
        openRtcModal("desktop", pl.uid, "Ekran paylaşımı başlatılıyor...");
        sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "desktop_accept" } });
        startWebRtc(pl.uid, false, "desktop", true);
      } else {
        sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "desktop_reject" } });
      }
    } else if (pl.kind === "accepted") {
      const st = document.getElementById("ha-rtc-status");
      if (st) st.textContent = "İzin verildi, görüntü bekleniyor...";
      startWebRtc(pl.uid, true, "desktop", true);
    } else if (pl.kind === "rejected") {
      if (typeof window.showToast === "function") window.showToast("Uzak masaüstü isteği reddedildi.", "info");
      closeModal();
    }
  });

  sp.listen("hyperarea:rtc", async (pl) => {
    if (!pl || !pl.signal || !state.pc) return;
    const s = pl.signal;
    try {
      if (s.type === "offer") {
        await state.pc.setRemoteDescription({ type: "offer", sdp: s.sdp });
        const ans = await state.pc.createAnswer();
        await state.pc.setLocalDescription(ans);
        sp.invoke("remote_send", { target_uid: pl.uid, packet: { type: "rtc_signal", signal: { type: "answer", sdp: ans.sdp } } });
      } else if (s.type === "answer") {
        await state.pc.setRemoteDescription({ type: "answer", sdp: s.sdp });
      } else if (s.type === "candidate" && s.candidate) {
        await state.pc.addIceCandidate(s.candidate);
      }
    } catch (e) {
      console.error("[hyperarea-rtc]", e);
    }
  });
})();
