/* HyperArea Native HTML UI Host + Custom Titlebar Controller
 * Embeds the real call.html and tab.html (which hosts exp.html, desk.html & term) below the custom titlebar.
 */
(function () {
  "use strict";

  const sp = window.__spectra__;
  if (!sp) return;

  // --- Custom Frameless Titlebar Controls ---
  document.addEventListener("DOMContentLoaded", function () {
    const minBtn = document.getElementById("tb-min");
    const maxBtn = document.getElementById("tb-max");
    const closeBtn = document.getElementById("tb-close");
    if (minBtn) minBtn.onclick = () => sp.invoke("window.minimize").catch(() => {});
    if (maxBtn) maxBtn.onclick = () => sp.invoke("window.toggleMaximize").catch(() => {});
    if (closeBtn) closeBtn.onclick = () => sp.invoke("window.close").catch(() => {});
  });

  let callContainer = null;
  let callFrame = null;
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
    document.body.appendChild(tabsContainer);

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

  function openCallHost(initData) {
    if (!callContainer) {
      callContainer = document.createElement("div");
      callContainer.id = "hyper-call-host";
      callContainer.style.cssText = "position:fixed;top:36px;left:0;right:0;bottom:0;z-index:9500;background:#000;";
      document.body.appendChild(callContainer);
    }
    callContainer.innerHTML = "";
    callContainer.style.display = "block";

    callFrame = document.createElement("iframe");
    callFrame.src = "call.html";
    callFrame.allow = "camera; microphone; display-capture; autoplay";
    callFrame.style.cssText = "width:100%;height:100%;border:0;";
    callFrame.onload = function () {
      const cw = callFrame.contentWindow;
      if (cw && typeof cw.initializeUI === "function") {
        // call.js calls JSON.parse(initialData.rUser), so remoteUser MUST be a JSON string
        const rUserStr = typeof initData.remoteUser === "string"
          ? initData.remoteUser
          : JSON.stringify(initData.remoteUser || {});
        cw.initializeUI(
          !!initData.isIncoming,
          rUserStr,
          initData.localUserName || "",
          initData.camId || "",
          initData.micId || "",
          initData.spkId || ""
        );
      }
    };
    callContainer.appendChild(callFrame);
  }

  function closeCallHost() {
    if (callContainer) {
      callContainer.style.display = "none";
      callContainer.innerHTML = "";
    }
    callFrame = null;
  }

  sp.listen("hyperarea:open_call", function (pl) {
    if (pl) openCallHost(pl);
  });

  sp.listen("hyperarea:call_signal", function (pl) {
    if (!pl || !callFrame || !callFrame.contentWindow) return;
    if (typeof callFrame.contentWindow.receiveSignal === "function") {
      const msg = typeof pl.signal === "string" ? pl.signal : JSON.stringify(pl.signal);
      callFrame.contentWindow.receiveSignal(msg);
    }
  });

  sp.listen("hyperarea:close_call", function () {
    closeCallHost();
  });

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
})();
