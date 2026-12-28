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

  // Top-level main window callback dispatcher
  if (window.parent === window && window.__spectra__ && typeof window.__spectra__.listen === "function") {
    window.__spectra__.listen("hyperarea:call", function (payload) {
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
  }
})();
