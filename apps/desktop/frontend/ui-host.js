/* HyperArea Native HTML UI Host + Custom Titlebar Controller
 * Manages custom titlebar controls and the embedded tab.html host (exp.html, desk.html, term).
 * Call UI (call.html) opens as a separate native Spectra window.
 */
(function () {
  "use strict";

  const sp = window.__spectra__;
  if (!sp) return;

  // Sync chat card when a file request is accepted/rejected from a KDE desktop notification
  window.applyFileRequestDecision = function (messageId, action) {
    const btn = document.querySelector(
      `.message[data-id="${messageId}"] [data-action="${action}"]`
    );
    if (btn) btn.click();
  };

  // Populate native Linux camera / mic / speaker dropdowns in Settings
  window.loadNativeMediaDevices = function (devices) {
    if (!devices) return;
    const fill = (selectId, list, emptyText) => {
      const sel = document.getElementById(selectId);
      if (!sel) return;
      sel.innerHTML = "";
      if (!Array.isArray(list) || list.length === 0) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = emptyText;
        sel.appendChild(opt);
        return;
      }
      list.forEach((d) => {
        const opt = document.createElement("option");
        opt.value = d.deviceId || d.label;
        opt.textContent = d.label || d.deviceId;
        sel.appendChild(opt);
      });
    };
    fill("camera-select", devices.cameras, "Kamera bulunamadı");
    fill("mic-select", devices.mics, "Mikrofon bulunamadı");
    fill("audio-output-select", devices.speakers, "Hoparlör bulunamadı");
  };

  // --- Custom Frameless Titlebar Controls ---
  document.addEventListener("DOMContentLoaded", function () {
    const minBtn = document.getElementById("tb-min");
    const maxBtn = document.getElementById("tb-max");
    const closeBtn = document.getElementById("tb-close");
    if (minBtn) minBtn.onclick = () => sp.invoke("window.minimize").catch(() => {});
    if (maxBtn) maxBtn.onclick = () => sp.invoke("window.toggleMaximize").catch(() => {});
    if (closeBtn) closeBtn.onclick = () => sp.invoke("window.close").catch(() => {});
  });

  let tabsContainer = null;
  let tabsFrame = null;
  let tabsReady = false;
  const pendingTabCalls = [];

  function ensureTabsHost() {
    if (tabsContainer) return;
    tabsContainer = document.createElement("div");
    tabsContainer.id = "hyper-tabs-host";
    tabsContainer.style.cssText =
      "display:none;position:fixed;top:36px;left:0;right:0;bottom:0;z-index:9000;background:#111;flex-direction:column;";

    const backBar = document.createElement("div");
    backBar.style.cssText =
      "height:32px;background:#181a20;color:#e2e8f0;display:flex;align-items:center;justify-content:space-between;padding:0 12px;font:12px system-ui,sans-serif;border-bottom:1px solid #2a2f3d;";
    backBar.innerHTML = `
      <button id="hyper-tabs-back-btn" style="background:#2d3345;color:#fff;border:0;border-radius:5px;padding:3px 10px;cursor:pointer;font-size:12px;">← Sohbete Dön</button>
      <span style="opacity:.75;">HyperArea Eklentiler</span>
      <span></span>`;
    tabsContainer.appendChild(backBar);

    tabsFrame = document.createElement("iframe");
    tabsFrame.src = "tab.html";
    tabsFrame.allow = "camera; microphone; display-capture; autoplay";
    tabsFrame.style.cssText = "flex:1;width:100%;border:0;background:#fff;";
    tabsFrame.onload = function () {
      tabsReady = true;
      while (pendingTabCalls.length > 0) {
        const fn = pendingTabCalls.shift();
        try { fn(); } catch (e) { console.error(e); }
      }
    };
    tabsContainer.appendChild(tabsFrame);
    (document.getElementById("hyper-shell") || document.body).appendChild(tabsContainer);

    backBar.querySelector("#hyper-tabs-back-btn").onclick = function () {
      tabsContainer.style.display = "none";
    };
  }

  function runInTabs(fn) {
    ensureTabsHost();
    tabsContainer.style.display = "flex";
    if (tabsReady && tabsFrame && tabsFrame.contentWindow) {
      fn(tabsFrame.contentWindow);
    } else {
      pendingTabCalls.push(() => fn(tabsFrame.contentWindow));
    }
  }

  sp.listen("hyperarea:open_tab", function (pl) {
    if (!pl) return;
    runInTabs(function (tw) {
      if (typeof tw.addTab === "function") {
        tw.addTab({
          Title: pl.title,
          Html: pl.html || "",
          TabId: pl.tabId,
          Uid: pl.uid,
          PluginType: pl.pluginType,
        });
      }
    });
  });

  sp.listen("hyperarea:tab_response", function (pl) {
    if (!pl) return;
    runInTabs(function (tw) {
      if (typeof tw.handleCSharpResponse === "function") {
        tw.handleCSharpResponse(pl.tabId, pl.func, pl.payload);
      }
    });
  });

  // Fallback embedded call host for Spectra < 0.6.0 (without multi-window)
  let callFallbackBox = null;
  let callFallbackFrame = null;

  function closeFallbackCall() {
    if (callFallbackBox) {
      callFallbackBox.style.display = "none";
      callFallbackBox.innerHTML = "";
    }
    callFallbackFrame = null;
  }

  sp.listen("hyperarea:open_call_fallback", function (pl) {
    if (!pl) return;
    if (!callFallbackBox) {
      callFallbackBox = document.createElement("div");
      callFallbackBox.id = "hyper-call-fallback";
      callFallbackBox.style.cssText =
        "display:flex;position:fixed;top:36px;left:0;right:0;bottom:0;z-index:9500;background:#000;flex-direction:column;";
      document.body.appendChild(callFallbackBox);
    }
    callFallbackBox.innerHTML = "";
    callFallbackBox.style.display = "flex";

    const bar = document.createElement("div");
    bar.style.cssText =
      "height:34px;background:#181a20;color:#e2e8f0;display:flex;align-items:center;justify-content:space-between;padding:0 12px;font:12px system-ui,sans-serif;border-bottom:1px solid #2a2f3d;";
    bar.innerHTML = `
      <button id="ha-call-back" style="background:#e5484d;color:#fff;border:0;border-radius:5px;padding:4px 12px;cursor:pointer;font-size:12px;">← Aramayı Kapat</button>
      <span style="opacity:.75;">HyperArea Arama</span>
      <span></span>`;
    bar.querySelector("#ha-call-back").onclick = function () {
      sp.invoke("process_command", { command: "hangUp", arg: "", arg2: "", arg3: "" }).catch(() => {});
      closeFallbackCall();
    };
    callFallbackBox.appendChild(bar);

    callFallbackFrame = document.createElement("iframe");
    callFallbackFrame.src = "call.html";
    callFallbackFrame.allow = "camera; microphone; display-capture; autoplay";
    callFallbackFrame.style.cssText = "flex:1;width:100%;border:0;";
    callFallbackFrame.onload = function () {
      const cw = callFallbackFrame.contentWindow;
      if (cw && typeof cw.initializeUI === "function") {
        const rUserStr = typeof pl.remoteUser === "string" ? pl.remoteUser : JSON.stringify(pl.remoteUser || {});
        cw.initializeUI(!!pl.isIncoming, rUserStr, pl.localUserName || "", pl.camId || "", pl.micId || "", pl.spkId || "");
      }
    };
    callFallbackBox.appendChild(callFallbackFrame);
  });

  sp.listen("hyperarea:call_signal_fallback", function (pl) {
    if (!pl || !callFallbackFrame || !callFallbackFrame.contentWindow) return;
    if (typeof callFallbackFrame.contentWindow.receiveSignal === "function") {
      callFallbackFrame.contentWindow.receiveSignal(typeof pl.signal === "string" ? pl.signal : JSON.stringify(pl.signal));
    }
  });

  sp.listen("hyperarea:close_call_fallback", closeFallbackCall);
})();
