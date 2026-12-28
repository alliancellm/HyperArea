using System;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using CefSharp;
using CefSharp.WinForms;
using HyperArea.CEF;
using HyperArea.Core;
using HyperArea.NetworkTools;
using HyperArea.Tcp;

namespace HyperArea
{
    public partial class Plugins : Form
    {
        private static Plugins _instance;
        public static Plugins Instance => _instance ?? (_instance = new Plugins());

        private Plugins()
        {
            InitializeComponent();
            this.FormClosed += (s, e) => _instance = null;
            this.MinimumSize = new System.Drawing.Size(900,800);
        }

        public static void RequestOrShow(string mode, string targetUID)
        {
            if (Instance == null || Instance.IsDisposed)
            {
                _instance = new Plugins();
            }
            Instance.Show();
            Instance.Activate();
            Instance.AddPluginTab(mode, targetUID);
        }

        private ChromiumWebBrowser browser;

        private void Plugins_Load(object sender, EventArgs e)
        {
            browser = new ChromiumWebBrowser();
            browser.JavascriptObjectRepository.Settings.LegacyBindingEnabled = true;
            browser.JavascriptObjectRepository.Register("bridge", new JsBridge(this), isAsync: true, options: BindingOptions.DefaultBinder);

            this.Controls.Add(browser);
            browser.Dock = DockStyle.Fill;
            browser.LoadHtml(HyperUIEmbedHtml.Load("tab"), "http://plugins/ui");
        }

        public void AddPluginTab(string mode, string targetUID)
        {
            DeviceInfo target = DeviceInfoList.GetDeviceInfoByUID(targetUID);
            if (target == null) { Logger.Error($"Plugins: Geçersiz hedef UID: {targetUID}"); return; }

            string pluginType = "";
            switch (mode) { case "0": pluginType = "exp"; break; case "1": pluginType = "desk"; break; default: Logger.Warn("Plugins: Geçersiz mod."); return; }

            string tabId = $"{pluginType}_{targetUID}";
            string title = pluginType == "exp" ? $"Gezgin: {target.UserName}" : $"Masaüstü: {target.UserName}";

            var options = new PluginTabOptions
            {
                Title = title,
                Uid = targetUID,
                PluginType = pluginType,
                Html = HyperUIEmbedHtml.Load(pluginType),
                TabId = tabId
            };

            string jsonOptions = JsonSerializer.Serialize(options);
            // DÜZELTME: JavaScript'te var olan 'addTab' fonksiyonu çağrılıyor.
            ExecuteJsWhenReady("addTab", jsonOptions);
        }

        public void DeliverEventToTab(string targetUID, string pluginType, string eventType, string payload)
        {
            string tabId = $"{pluginType}_{targetUID}";
            Logger.Info($"[Plugins] Olay '{eventType}' ilgili sekmeye yönlendiriliyor: {tabId}");
            CallJsFunction(tabId, eventType, payload);
        }

        public void CallJsFunction(string tabId, string functionName, object data)
        {
            if (browser == null || !browser.IsBrowserInitialized || this.IsDisposed) return;
            string dataAsJson;
            if (data is string s && (s.Trim().StartsWith("{") || s.Trim().StartsWith("[")))
            {
                dataAsJson = s;
            }
            else
            {
                dataAsJson = JsonSerializer.Serialize(data ?? "null");
            }

            string script = $"window.handleCSharpResponse('{tabId}', '{functionName}', {dataAsJson});";
            Logger.Debug($"[C# -> JS] Script çalıştırılıyor: {script}");
            this.Invoke((Action)(() => browser.ExecuteScriptAsync(script)));
        }

        private void ExecuteJsWhenReady(string functionName, params object[] args)
        {
            if (browser.IsBrowserInitialized && browser.CanExecuteJavascriptInMainFrame)
            {
                browser.ExecuteScriptAsync(functionName, args);
            }
            else
            {
                browser.FrameLoadEnd += OnFrameLoadEnd;
                void OnFrameLoadEnd(object sender, FrameLoadEndEventArgs e)
                {
                    if (e.Frame.IsMain)
                    {
                        browser.ExecuteScriptAsync(functionName, args);
                        browser.FrameLoadEnd -= OnFrameLoadEnd;
                    }
                }
            }
        }

        private void button1_Click(object sender, EventArgs e)
        {
            browser.ShowDevTools();
        }
    }

    public class PluginTabOptions
    {
        public string Title { get; set; }
        public string Html { get; set; }
        public string Uid { get; set; }
        public string PluginType { get; set; }
        public string TabId { get; set; }
    }

    public class JsBridge
    {
        private readonly Plugins _pluginsForm;
        public JsBridge(Plugins form) { _pluginsForm = form; }

        public async Task HandlePluginAction(string tabId, string targetUid, string pluginType, string action, string data)
        {
            switch (pluginType)
            {
                case "exp": await HandleFileExplorerAction(tabId, targetUid, action, data); break;
                case "desk": await HandleRemoteDesktopAction(tabId, targetUid, action, data); break;
            }
        }

        // Plugins.cs dosyasının sadece değişen metodu

        private async Task HandleFileExplorerAction(string tabId, string targetUid, string action, string data)
        {
            try
            {
                var client = await ConnectionManager.GetOrCreateConnectionAsync(targetUid, null);
                var targetDevice = DeviceInfoList.GetDeviceInfoByUID(targetUid);
                if (targetDevice == null) throw new Exception("Hedef cihaz bulunamadı.");

                ResponsePacket response;
                switch (action)
                {
                    case "getDrives":
                        // DÜZELTME: İsteği kimin yaptığını belirtmek için ClientUID eklendi.
                        var requestDrives = new RequestPacket
                        {
                            RequestType = "RemoteExplorer",
                            Command = "getDrives",
                            ClientUID = ClientConfig.UserUID
                        };
                        response = await client.SendRequestAsync(requestDrives, targetDevice.PublicKey);
                        if (response.IsSuccess)
                        {
                            var profileDetails = new { username = targetDevice.UserName, uid = targetDevice.UID, ip = targetDevice.IpAddress, rsa = targetDevice.PublicKey };
                            _pluginsForm.CallJsFunction(tabId, "loadDrives", response.Data);
                            _pluginsForm.CallJsFunction(tabId, "loadProfileDetails", profileDetails);
                        }
                        else { _pluginsForm.CallJsFunction(tabId, "showError", new { title = "Sürücüler alınamadı", message = response.Data }); }
                        break;
                    case "getFolderContent":
                        // DÜZELTME: İsteği kimin yaptığını belirtmek için ClientUID eklendi.d
                        var requestContent = new RequestPacket
                        {
                            RequestType = "RemoteExplorer",
                            Command = "getDirectoryContent",
                            Args = new[] { data },
                            ClientUID = ClientConfig.UserUID
                        };
                        response = await client.SendRequestAsync(requestContent, targetDevice.PublicKey);
                        if (response.IsSuccess) { _pluginsForm.CallJsFunction(tabId, "loadFolderContents", response.Data); }
                        else { _pluginsForm.CallJsFunction(tabId, "showError", new { title = "Klasör içeriği alınamadı", message = response.Data }); }
                        break;
                }
            }
            catch (Exception ex) { _pluginsForm.CallJsFunction(tabId, "showError", new { title = "İstemci Hatası", message = ex.Message }); }
        }

        private async Task HandleRemoteDesktopAction(string tabId, string targetUid, string action, string data)
        {
            try
            {
                var client = await ConnectionManager.GetOrCreateConnectionAsync(targetUid, null);
                var targetDevice = DeviceInfoList.GetDeviceInfoByUID(targetUid);
                if (targetDevice == null) throw new Exception("Hedef cihaz bulunamadı.");

                switch (action)
                {
                    case "requestConnection":
                        var requestEvent = new EventPacket { SenderUID = ClientConfig.UserUID, EventType = "RemoteDesktopRequest" };
                        await client.SendEventAsync(requestEvent, targetDevice.PublicKey);
                        break;
                    case "relaySignal":
                        var signalEvent = new EventPacket { SenderUID = ClientConfig.UserUID, EventType = "RtcSignalRelay", Payload = data };
                        await client.SendEventAsync(signalEvent, targetDevice.PublicKey);
                        break;
                    case "sendInput":
                        var inputEvent = new EventPacket
                        {
                            SenderUID = ClientConfig.UserUID,
                            EventType = "RemoteDesktopInput",
                            Payload = data
                        };
                        await client.SendEventAsync(inputEvent, targetDevice.PublicKey);
                        break;
                }
            }
            catch (Exception ex) { _pluginsForm.CallJsFunction(tabId, "showError", new { title = "Uzak Masaüstü Hatası", message = ex.Message }); }
        }
    }
}