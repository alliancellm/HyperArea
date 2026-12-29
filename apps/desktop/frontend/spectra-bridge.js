/* Spectra <-> HyperArea UI Bridge Shim
 * Works in top-level index.html as well as call.html and tab.html iframes.
 */
(function () {
  "use strict";

  function getSpectra() {
    const sp = window.__spectra__ || (window.parent && window.parent !== window && window.parent.__spectra__);
    if (!sp) {
      throw new Error("[hyperarea-bridge] __spectra__ is not initialized");
    }
    return sp;
  }

  // --- Centralized silent JS error capture (no blocking UI overlays) ---
  const _pageName = (window.location.pathname || "index.html").split("/").pop() || "index.html";
  function _sendCentralLog(level, source, message, detail) {
    try {
      const sp = window.__spectra__ || (window.parent && window.parent !== window && window.parent.__spectra__);
      if (sp && typeof sp.emit === "function") {
        sp.emit("central_log", {
          level: level || "ERROR",
          page: _pageName,
          source: source || "UI",
          message: String(message == null ? "" : message),
          detail: detail ? String(detail).slice(0, 1200) : "",
        });
      }
    } catch (_) {}
  }

  window.addEventListener("error", function (e) {
    _sendCentralLog("ERROR", "window.error", e.message || "Uncaught error", (e.filename || "") + ":" + (e.lineno || 0));
    // Suppress Spectra dev overlay popup on UI
    const ov = document.getElementById("__fw_overlay");
    if (ov) ov.remove();
  }, true);

  window.addEventListener("unhandledrejection", function (e) {
    const r = e.reason;
    _sendCentralLog("ERROR", "unhandledrejection", (r && r.message) || String(r), r && r.stack ? r.stack : "");
    e.preventDefault();
    const ov = document.getElementById("__fw_overlay");
    if (ov) ov.remove();
  }, true);

  // Periodically remove any Spectra dev error overlay if injected before our handler
  const _origConsoleError = console.error.bind(console);
  console.error = function (...args) {
    _sendCentralLog("ERROR", "console.error", args.map((a) => (typeof a === "object" ? (a && a.message) || String(a) : String(a))).join(" "), "");
    return _origConsoleError(...args);
  };

  const bridgeImpl = {
    processCommand: function (command, arg, arg2, arg3) {
      return getSpectra().invoke("process_command", {
        command: command == null ? "" : String(command),
        arg: arg == null ? "" : String(arg),
        arg2: arg2 == null ? "" : String(arg2),
        arg3: arg3 == null ? "" : String(arg3),
      });
    },
    handlePluginAction: function (tabId, uid, pluginType, action, data) {
      return getSpectra().invoke("handle_plugin_action", {
        tab_id: tabId == null ? "" : String(tabId),
        uid: uid == null ? "" : String(uid),
        plugin_type: pluginType == null ? "" : String(pluginType),
        action: action == null ? "" : String(action),
        data: data == null ? "" : (typeof data === "string" ? data : JSON.stringify(data)),
      });
    },
  };

  window.bridge = bridgeImpl;
  window.CefSharp = {
    BindObjectAsync: function (name) {
      if (name === "bridge") {
        window.bridge = bridgeImpl;
      }
      return Promise.resolve(true);
    },
  };

  // Top-level window dispatcher (index.html OR standalone call.html window)
  if (window.parent === window && window.__spectra__) {
    const sp = window.__spectra__;
    const isCallWindow = /\/call\.html(\?|#|$)/i.test(window.location.pathname || window.location.href);

    if (!isCallWindow) {
      function reportFocus(focused) {
        try {
          sp.emit("window_focus", { focused: !!focused && document.visibilityState === "visible" });
        } catch (_) {}
      }

      window.addEventListener("focus", () => reportFocus(true));
      window.addEventListener("blur", () => reportFocus(false));
      document.addEventListener("visibilitychange", () => {
        reportFocus(document.visibilityState === "visible" && document.hasFocus());
      });
      window.addEventListener("DOMContentLoaded", () => {
        reportFocus(document.hasFocus());
      });
    } else {
      window.addEventListener("DOMContentLoaded", () => {
        const hasRTC = typeof (window.RTCPeerConnection || window.webkitRTCPeerConnection) !== "undefined";
        _sendCentralLog(
          hasRTC ? "INFO" : "WARN",
          "CallWindowInit",
          `call.html loaded: RTCPeerConnection=${hasRTC} secureContext=${!!window.isSecureContext} origin=${window.location.origin}`
        );
        if (!hasRTC && !sessionStorage.getItem("ha_rtc_reloaded")) {
          sessionStorage.setItem("ha_rtc_reloaded", "1");
          try {
            sp.invoke("ensure_webrtc_ready", { win_id: "call" }).finally(() => {
              window.location.reload();
            });
            return;
          } catch (_) {}
        }
        sessionStorage.removeItem("ha_rtc_reloaded");
        window.addEventListener("beforeunload", () => {
          if (!sessionStorage.getItem("ha_rtc_reloaded")) {
            try { sp.emit("call_window_closed", {}); } catch (_) {}
          }
        });
        setTimeout(() => {
          try { sp.emit("call_window_ready", {}); } catch (_) {}
        }, 80);
      });
    }

    if (typeof sp.listen === "function") {
      sp.listen("hyperarea:call", function (payload) {
        if (!payload || !payload.fn) return;
        const fn = window[payload.fn];
        if (typeof fn === "function") {
          try {
            fn.apply(window, Array.isArray(payload.args) ? payload.args : []);
          } catch (err) {
            console.error("[hyperarea-bridge] callback error in " + payload.fn, err);
          }
        }
      });

      sp.listen("hyperarea:call_init", function (pl) {
        if (!pl || typeof window.initializeUI !== "function") return;
        const rUserStr = typeof pl.remoteUser === "string"
          ? pl.remoteUser
          : JSON.stringify(pl.remoteUser || {});
        window.initializeUI(
          !!pl.isIncoming,
          rUserStr,
          pl.localUserName || "",
          pl.camId || "",
          pl.micId || "",
          pl.spkId || ""
        );
      });

      sp.listen("hyperarea:call_signal", function (pl) {
        if (!pl || typeof window.receiveSignal !== "function") return;
        const msg = typeof pl.signal === "string" ? pl.signal : JSON.stringify(pl.signal);
        window.receiveSignal(msg);
      });

      sp.listen("hyperarea:play_sound", function (payload) {
        try {
          const src = (payload && payload.src) || "sounds/default_msg.mp3";
          const audio = new Audio(src);
          audio.volume = 0.7;
          audio.play().catch(() => {});
        } catch (_) {}
      });
    }
  }
})();
