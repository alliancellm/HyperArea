/* Spectra <-> HyperArea UI Bridge Shim
 * Adapts HyperArea's existing CefSharp bridge calls (`CefSharp.BindObjectAsync`, `window.bridge.processCommand`)
 * to Spectra's native RPC (`window.__spectra__.invoke` / `window.__spectra__.listen`).
 */
(function () {
  "use strict";

  function getSpectra() {
    if (!window.__spectra__) {
      throw new Error("[hyperarea-bridge] window.__spectra__ is not initialized");
    }
    return window.__spectra__;
  }

  const bridgeImpl = {
    processCommand: function (command, arg, arg2, arg3) {
      return getSpectra().invoke("process_command", {
        command: command == null ? "" : String(command),
        arg: arg == null ? "" : String(arg),
        arg2: arg2 == null ? "" : String(arg2),
        arg3: arg3 == null ? "" : String(arg3),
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

  function dispatchBackendCall(payload) {
    if (!payload || !payload.fn) return;
    const fn = window[payload.fn];
    if (typeof fn === "function") {
      try {
        fn.apply(window, Array.isArray(payload.args) ? payload.args : []);
      } catch (err) {
        console.error("[hyperarea-bridge] callback error in " + payload.fn, err);
      }
    } else {
      console.warn("[hyperarea-bridge] missing global handler:", payload.fn);
    }
  }

  if (window.__spectra__ && typeof window.__spectra__.listen === "function") {
    window.__spectra__.listen("hyperarea:call", dispatchBackendCall);
  }
})();
