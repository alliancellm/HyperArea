using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using System.Windows.Forms;
using CefSharp;
using CefSharp.WinForms;
using Hyper.NetworkTools;
using HyperArea.CEF;
using HyperArea.Core;
using HyperArea.FileTransfer;
using HyperArea.NetworkTools;
using HyperArea.Security;
using HyperArea.Tcp;

namespace HyperArea
{
    public partial class Main : Form, ICommandProcessor
    {

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        private bool isFormFocused()
        {
            IntPtr foreWindow = GetForegroundWindow();
            GetWindowThreadProcessId(foreWindow, out uint processId);
            bool odakta = processId == (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
            return odakta && this.WindowState != FormWindowState.Minimized;
        }

        //Network
        private TcpServer _tcpServer;
        private DiscoveryManager _discoveryManager;
        private RSAManager _rsaManager;
        private SecureMessenger _secureMessenger;
        private UnifiedServer _unifiedServer;
        private UnifiedFileTransferListener _unifiedFileTransferListener;
        private ConsoleManager _consoleManager;
        private RemoteDesktopManager _deskManager;
        private readonly PendingRequestManager _pendingRequestManager = new PendingRequestManager();

        private readonly ConcurrentDictionary<string, string> _clientSessionMap = new ConcurrentDictionary<string, string>();
        private ConcurrentDictionary<string, TerminalSessionInfo> _serverSessionMap = new ConcurrentDictionary<string, TerminalSessionInfo>();

        public class TerminalSessionInfo
        {
            public string RequesterUID { get; set; }
            public string LastCommand { get; set; }
        }

        //Call and desk controls variables
        public static ConcurrentDictionary<string, FormCall> ActiveCalls = new ConcurrentDictionary<string, FormCall>();

        //Javasciprt
        private JsFileLogger _jsFileLogger;

        private const int WM_SHOWME = 0x8001;
        private bool reallyExit = false;

        // DÜZELTME: List<string> thread-safe değildir. ConcurrentQueue kullanıldı.
        public static ConcurrentQueue<string> DroppedFilePaths { get; set; } = new ConcurrentQueue<string>();

        public Main()
        {
            InitializeComponent();
            Logger.Info("Form constructor'ı başlatıldı.");
        }
        private async void Form1_Load(object sender, EventArgs e)
        {
            Logger.Info("Form yükleniyor...");
            await InitializeApplication();
            Logger.Info("Form başarıyla yüklendi ve tüm servisler başlatıldı.");
        }

        private void ExitMenuItem_Click(object sender, EventArgs e)
        {
            Logger.Info("Kapat menüsüne tıklandı, uygulama kapatılıyor.");
            reallyExit = true;
            Application.Exit();
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_SHOWME)
            {
                Logger.Info("WM_SHOWME mesajı alındı, uygulama penceresi gösteriliyor.");
                this.Invoke((Action)(() =>
                {
                    this.Show();
                    this.WindowState = FormWindowState.Normal;
                    this.BringToFront();
                    notifyIcon1.Visible = false;
                }));
            }
            base.WndProc(ref m);
        }

        private async Task InitializeApplication()
        {
            try
            {
                Logger.Info("Uygulama başlatma süreci başlıyor...");
                InitializeCefSharpBrowser();
                DeviceInfoList.OnListUpdated += () =>
                {
                    Logger.Info($"DeviceInfoList.OnListUpdated çalıştı!");
                    if (this.IsDisposed || !this.IsHandleCreated) { Logger.Warn("Cihaz listesi güncellendi ancak Form yanıt vermiyor, UI güncellenemedi."); return; }
                    if (InvokeRequired) this.BeginInvoke(new Action(() => UpdateDeviceListUI())); else UpdateDeviceListUI();
                };
                this.MinimumSize = new System.Drawing.Size(1100, 600);

                Logger.Info("Arka planda temel bileşenler (RSA, Config, Messenger) başlatılıyor.");
                await Task.Run(() =>
                {
                    if (string.IsNullOrEmpty(Settings.Current.IP))
                        Settings.Current.IP = SystemInfoHelper.GetLocalIPAddress();
                    if (string.IsNullOrEmpty(Settings.Current.About))
                        Settings.Current.About = "Merhaba, ben bir hiperalan kullanıcısıyım.";
                    if (string.IsNullOrEmpty(Settings.Current.UserName))
                        Settings.Current.UserName = Environment.MachineName;

                    HyperSound.Initialize();
                    HyperSound.ErrorOccurred += (ex) => this.Invoke((Action)(() => MessageBox.Show(ex.Message, "HyperSound Hatası")));
                    HyperSound.ResourceBasePath = "HyperArea.Sounds.";
                    _rsaManager = new RSAManager();
                    ClientConfig.RSAPrivateKey = _rsaManager.PrivateKeyXml;
                    ClientConfig.RSAPublicKey = _rsaManager.PublicKeyXml;
                    ClientConfig.UserUID = Settings.Current.UserUID;
                    _consoleManager = new ConsoleManager();
                    _deskManager = new RemoteDesktopManager();
                    _secureMessenger = new SecureMessenger(_rsaManager.PrivateKeyXml);
                    _jsFileLogger = new JsFileLogger();
                    _unifiedServer = new UnifiedServer(NetworkConfig.DataTransferPort);
                    _discoveryManager = new DiscoveryManager(Settings.Current.IP);
                    _tcpServer = new TcpServer();

                    var contextMenu = new ContextMenuStrip();
                    var exitMenuItem = new ToolStripMenuItem("Kapat");
                    var openMenuItem = new ToolStripMenuItem("Aç");
                    exitMenuItem.Click += ExitMenuItem_Click;
                    openMenuItem.Click += notifyIcon1_DoubleClick;
                    contextMenu.Items.Add(openMenuItem);
                    contextMenu.Items.Add(exitMenuItem);
                    notifyIcon1.ContextMenuStrip = contextMenu;
                });
                Logger.Info("Temel bileşenlerin başlatılması tamamlandı.");

                _unifiedServer.OnRequestReceived += HandleUnifiedRequestAsync;
                _unifiedServer.OnEventReceived += HandleUnifiedServerEventAsync;
                _unifiedServer.Start();
                Logger.Info("Unified sunucusu başlatılıyor...");

                _consoleManager.MessageReceived += ConsoleManager_OnMessageReceived;
                _consoleManager.SessionClosed += ConsoleManager_SessionClosed;

                Logger.Info("Olay dinleyicileri (event handlers) atanıyor.");
                _tcpServer.OnMessageReceived = async (jsonMessage) => await ProcessIncomingTcpMessage(jsonMessage);

                Logger.Info("TCP sunucusu başlatılıyor...");
                _tcpServer.Start();

                Logger.Info("Discovery Manager dinlemesi başlatılıyor...");
                _discoveryManager.StartListening();

                Func<FileTransferRequest, string, Task<(string, bool)>> displayRequestFunc = (request, type) =>
                {
                    string messageId = $"req_{Guid.NewGuid()}";
                    var requestDetails = new { fileName = request.FileCount > 1 ? $"{request.FileCount} adet dosya" : request.Files.FirstOrDefault()?.FileName, fileCount = request.FileCount, totalSize = request.TotalSize };
                    var messagePayload = new { id = messageId, time = DateTime.UtcNow.ToString("o"), sender = "other", type = "request", requestDetails };
                    string messageJson = JsonSerializer.Serialize(messagePayload);
                    string fromUser = request.UserName;

                    this.Invoke((MethodInvoker)delegate
                    {
                        string script = $"onMessageReceived('{EscapeForJs(fromUser)}', {messageJson});";
                        browser.GetMainFrame().ExecuteJavaScriptAsync(script);
                    });
                    Logger.Info($"Sadeleştirilmiş dosya isteği UI'a gönderildi. ID: {messageId}. Yanıt bekleniyor...");
                    return _pendingRequestManager.Add(messageId);
                };

                Action<string, string, bool, string> completeAction = (messageId, message, success, localPath) => {
                    CallJsFinalizeTransfer(messageId, success, message, localPath);
                };

                Action<string, long, long, int> progressAction = (messageId, transferred, total, progress) => {
                    CallJsUpdateFileTransferProgress(messageId, transferred, total, progress);
                };

                Logger.Info("Dosya transferi dinleyicisi oluşturuluyor ve başlatılıyor.");
                _unifiedFileTransferListener = new UnifiedFileTransferListener(ClientConfig.RSAPrivateKey, displayRequestFunc, progressAction, completeAction);
                _unifiedFileTransferListener.StartListening(NetworkConfig.FileTransferPort);

               
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Uygulama başlatılırken kritik bir hata oluştu!");
                MessageBox.Show("Uygulama başlatılırken ciddi bir hata oluştu. Lütfen logları kontrol edin.", "Başlatma Hatası", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Application.Exit();
            }
        }

        private void CallJsUpdateFileTransferProgress(string messageId, long transferredSize, long totalSize, int overallProgress)
        {
            if (this.IsDisposed || !this.IsHandleCreated || browser == null || !browser.IsBrowserInitialized) return;
            var progressData = new { overallProgress, transferredSize, totalSize };
            string progressJson = JsonSerializer.Serialize(progressData);
            this.Invoke((MethodInvoker)delegate { browser.ExecuteScriptAsync($"window.updateFileTransferProgress('{messageId}', '{EscapeForJs(progressJson)}');"); });
        }

        private async void ConsoleManager_OnMessageReceived(string sessionId, string message)
        {
            try
            {
                if (_serverSessionMap.TryGetValue(sessionId, out TerminalSessionInfo sessionInfo))
                {
                    var payloadContent = JsonSerializer.Deserialize<TerminalEventPayload>(message);
                    string outputData = payloadContent.Data.Trim();
                    string lastCommand = sessionInfo.LastCommand?.Trim();

                    if (!string.IsNullOrEmpty(lastCommand) && outputData.Equals(lastCommand, StringComparison.OrdinalIgnoreCase))
                    {
                        Logger.Info($"Komut yankısı (echo) filtrelendi ve gönderilmedi: '{outputData}'");
                        sessionInfo.LastCommand = null;
                        return;
                    }
                    var evt = new EventPacket { SenderUID = ClientConfig.UserUID, EventType = payloadContent.Type, Payload = payloadContent.Data };
                    await _unifiedServer.SendEventToClientAsync(sessionInfo.RequesterUID, evt);
                    return;
                }

                var clientMapEntry = _clientSessionMap.FirstOrDefault(kvp => kvp.Value == sessionId);
                if (!string.IsNullOrEmpty(clientMapEntry.Key))
                {
                    string targetUID = clientMapEntry.Key;
                    var commandPayload = new { type = "terminalCommand", data = message };
                    await SendTerminalEventAsync(targetUID, commandPayload);
                }
            }
            catch (JsonException jex) { Logger.Error(jex, $"ConsoleManager'dan gelen mesaj deserialize edilemedi: {message}"); }
            catch (Exception ex) { Logger.Error(ex, "ConsoleManager_OnMessageReceived içinde beklenmedik hata."); }
        }

        private void ConsoleManager_SessionClosed(string sessionId)
        {
            var clientMapEntry = _clientSessionMap.FirstOrDefault(kvp => kvp.Value == sessionId);
            if (!string.IsNullOrEmpty(clientMapEntry.Key))
            {
                _clientSessionMap.TryRemove(clientMapEntry.Key, out _);
                Logger.Info($"İstemci terminal oturumu kapatıldı: {clientMapEntry.Key} -> {sessionId}");
                return;
            }

            if (_serverSessionMap.TryRemove(sessionId, out TerminalSessionInfo sessionInfo))
            {
                Logger.Info($"Sunucu terminal oturumu kapatıldı: {sessionInfo.RequesterUID} <- {sessionId}");
            }
        }

        private Task<ResponsePacket> HandleUnifiedRequestAsync(RequestPacket request)
        {
            ResponsePacket response;
            if (request.RequestType == "RemoteExplorer")
            {
                switch (request.Command)
                {
                    case "getDrives":
                        response = new ResponsePacket { IsSuccess = true, Data = RemoteExplorer.getDrives() };
                        break;
                    case "getDirectoryContent":
                        response = new ResponsePacket { IsSuccess = true, Data = RemoteExplorer.getDirectoryContent(request.Args[0]) };
                        break;
                    default:
                        response = new ResponsePacket { IsSuccess = false, Data = "Bilinmeyen RemoteExplorer komutu." };
                        break;
                }
            }
            else { response = new ResponsePacket { IsSuccess = false, Data = $"'{request.RequestType}' türü istekler desteklenmiyor." }; }

            response.CorrelationId = request.CorrelationId;
            return Task.FromResult(response);
        }

        private async Task HandleUnifiedServerEventAsync(EventPacket evt)
        {
            Logger.Info($"[SERVER] Event alındı: Tip='{evt.EventType}', Gönderen='{evt.SenderUID}'.");
            try
            {
                switch (evt.EventType)
                {
                    case "CallRequest":
                        await HandleIncomingCallRequest(evt);
                        break;
                    case "RemoteDesktopRequest":
                        this.Invoke((Action)(() => {
                            var requester = DeviceInfoList.GetDeviceInfoByUID(evt.SenderUID);
                            if (requester == null) return;
                            browser.ExecuteScriptAsync($"showConnectionRequest('{EscapeForJs(requester.UID)}','{EscapeForJs(requester.UserName)}');");
                        }));
                        break;
                    case "RemoteDesktopInput": // *** YENİ EKLENDİ ***
                        var inputData = JsonSerializer.Deserialize<JsonElement>(evt.Payload);
                        string commandType = inputData.GetProperty("type").GetString();
                        string commandJson = inputData.GetProperty("payload").GetRawText();
                        _deskManager.ExecuteInputCommand(evt.SenderUID, commandType, commandJson);
                        break;
                    case "RemoteDesktopAccepted":
                        this.Invoke((Action)(() => {
                            Plugins.Instance?.DeliverEventToTab(evt.SenderUID, "desk", evt.EventType, evt.Payload);
                        }));
                        break;
                    case "RtcSignalRelay":
                        if (ActiveCalls.TryGetValue(evt.SenderUID, out FormCall targetCallWindow))
                        {
                            targetCallWindow.DeliverSignal(evt.Payload);
                        }
                        else
                        {
                            this.Invoke((Action)(() => {
                                Plugins.Instance?.DeliverEventToTab(evt.SenderUID, "desk", evt.EventType, evt.Payload);
                            }));
                        }
                        break;
                    case "terminalEvent":
                        using (var doc = JsonDocument.Parse(evt.Payload))
                        {
                            await ProcessTerminalTcpCommands(doc.RootElement, evt.SenderUID);
                        }
                        break;
                    default:
                        Logger.Info($"Ignoring event type '{evt.EventType}' as it's not relevant to this client instance.");
                        break;
                }
            }
            catch (Exception ex) { Logger.Error(ex, $"Sunucu olayı işlenirken hata: {evt.EventType}"); }
        }

        private async Task HandleUnifiedClientEventAsync(EventPacket evt)
        {
            Logger.Info($"[CLIENT] Event alındı: Tip='{evt.EventType}', Gönderen='{evt.SenderUID}'.");
            try
            {
                switch (evt.EventType)
                {
                    case "RtcSignalRelay":
                        this.Invoke((Action)(() => {
                            Plugins.Instance?.DeliverEventToTab(evt.SenderUID, "desk", evt.EventType, evt.Payload);
                        }));
                        break;
                    case "Output":
                    case "Prompt":
                    case "Error":
                        if (_clientSessionMap.TryGetValue(evt.SenderUID, out string localSessionId))
                        {
                            var payloadToSend = new TerminalEventPayload { Type = evt.EventType, Data = evt.Payload };
                            string jsonPayload = JsonSerializer.Serialize(payloadToSend);
                            var session = _consoleManager.GetSession(localSessionId);
                            if (session != null)
                            {
                                await session.WriteLineAsync(jsonPayload);
                            }
                        }
                        break;
                }
            }
            catch (Exception ex) { Logger.Error(ex, $"İstemci olayı işlenirken hata: {evt.EventType}"); }
        }

        private async Task RelayRtcSignal(string rtcJsonData)
        {
            try
            {
                var signal = JsonSerializer.Deserialize<JsonElement>(rtcJsonData);
                string targetUID = signal.GetProperty("targetUID").GetString();
                var eventPacket = new EventPacket { SenderUID = ClientConfig.UserUID, EventType = "RtcSignalRelay", Payload = rtcJsonData };
                await _unifiedServer.SendEventToClientAsync(targetUID, eventPacket);
            }
            catch (Exception ex) { Logger.Error(ex, "RTC sinyali yönlendirilirken hata oluştu."); }
        }

        private void InitializeCefSharpBrowser()
        {
            Logger.Info("CefSharp tarayıcı ayarları yapılıyor ve bridge kaydediliyor.");
            browser.PermissionHandler = new CustomRequestHandler();
            browser.DragHandler = new Draghandler();
            browser.JavascriptObjectRepository.Register("bridge", new jsBridge(form: this), isAsync: true, options: BindingOptions.DefaultBinder);
            browser.LoadingStateChanged += OnBrowserLoadingStateChanged;
            browser.IsBrowserInitializedChanged += OnIsBrowserInitializedChanged;
            Logger.Info($"Tarayıcıya HTML yükleniyor.");
            browser.LoadHtml(HyperUIEmbedHtml.Load("main"), "https://hyperarea.app/main");
        }

        private void OnIsBrowserInitializedChanged(object sender, EventArgs e)
        {
            if (browser.IsBrowserInitialized) { Logger.Info("C# cef'in temel olarak oldugunu tetikledi"); }
        }

        private void OnBrowserLoadingStateChanged(object sender, CefSharp.LoadingStateChangedEventArgs e)
        {
            if (!e.IsLoading) { Logger.Info("C# cef'in hazir oldugunu tetikledi"); }
        }

        private async Task HandleIncomingCallRequest(EventPacket evt)
        {
            string callerUID = evt.SenderUID;
            var callerDevice = DeviceInfoList.GetDeviceInfoByUID(callerUID);

            if (callerDevice == null) { Logger.Warn($"Received a call request from an unknown device UID: {callerUID}. Ignoring."); return; }

            Logger.Info($"Incoming call request from user: {callerDevice.UserName} ({callerUID}).");

            var clientConnection = await ConnectionManager.GetOrCreateConnectionAsync(
                callerUID,
                (packet) => {
                    this.BeginInvoke((Action)(async () => await HandleUnifiedClientEventAsync(packet)));
                    return Task.CompletedTask;
                }).ConfigureAwait(false);

            this.Invoke((Action)(() =>
            {
                if (ActiveCalls.ContainsKey(callerDevice.UID)) { Logger.Warn($"Received a call request from {callerDevice.UserName}, but a call is already active. Ignoring."); return; }

                var callForm = new FormCall(callerDevice, clientConnection, isIncomingCall: true, Settings.Current.selectedCameraID, Settings.Current.selectedMicID, Settings.Current.selectedSpeakerID);
                ActiveCalls[callerDevice.UID] = callForm;
                callForm.FormClosed += (s, args) => ActiveCalls.TryRemove(callerDevice.UID, out _);
                callForm.Show();
            }));
        }

        private async Task ProcessIncomingTcpMessage(string jsonMessage)
        {
            try
            {
                var decryptedResult = await Task.Run(() => {
                    bool success = _secureMessenger.DecryptMessage(jsonMessage, out var fromUser, out var timeStamp, out var messageContent);
                    return new { Success = success, FromUser = fromUser, MessageContent = messageContent };
                });

                if (decryptedResult.Success)
                {
                    string safeFromUID = Encoding.UTF8.GetString(Convert.FromBase64String(decryptedResult.FromUser));
                    string originalMessageJson = Encoding.UTF8.GetString(Convert.FromBase64String(decryptedResult.MessageContent));
                    string safeFrom = EscapeForJs(safeFromUID);
                    string script = $"onMessageReceived('{safeFrom}', {originalMessageJson});";
                    browser.ExecuteScriptAsync(script);
                    Logger.Info($"Mesaj JSON'u olduğu gibi alıcı JS'e iletildi: from='{safeFrom}'");
                }
                else { Logger.Warn("Gelen TCP mesajının şifresi çözülemedi veya mesaj geçersiz."); }
            }
            catch (Exception ex) { Logger.Error(ex, "Gelen mesaj işlenirken genel bir hata oluştu."); }
        }

        string EscapeForJs(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("'", "\\'").Replace("\"", "\\\"").Replace("\r", "\\r").Replace("\n", "\\n");
        }

        private void UpdateDeviceListUI()
        {
            try
            {
                Logger.Info($"Cihaz listesi UI'a gönderilicek");
                var allKnownDevices = DeviceInfoList.GetDeviceInfoList();
                string json = JsonSerializer.Serialize(allKnownDevices);
                browser.ExecuteScriptAsync($"onDeviceListReceived({json})");
            }
            catch (Exception ex) { Logger.Error(ex, "UpdateDeviceListUI içinde kritik bir hata oluştu!"); }
        }

        private void Form1_FormClosing(object sender, FormClosingEventArgs e)
        {
            Logger.Info($"Form kapatılıyor. Sebep: {e.CloseReason}, Gerçek Çıkış: {reallyExit}");
            if (!reallyExit && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                this.Hide();
                notifyIcon1.Visible = true;
                notifyIcon1.ShowBalloonTip(3000, "Hyper Area", "Sistem tepsisinde çalışıyor.", ToolTipIcon.None);
                Logger.Info("Uygulama sistem tepsisine küçültüldü.");
            }
            else
            {
                Logger.Info("Uygulama kaynakları temizleniyor ve çıkış yapılıyor...");
                notifyIcon1.Visible = false;
                _discoveryManager?.Stop();
                _discoveryManager?.Dispose();
                _tcpServer?.Stop();
                (_tcpServer as IDisposable)?.Dispose();
                (_unifiedFileTransferListener as IDisposable)?.Dispose();
                _jsFileLogger?.Dispose();
                _consoleManager?.Dispose();
            }
        }

        public async Task processCommand(string command, string arg, string arg2, string arg3)
        {
            if (InvokeRequired)
            {
                await (Task)this.Invoke(new Func<Task>(() => processCommand(command, arg, arg2, arg3)));
                return;
            }

            Logger.Info($"JS'ten komut alındı: '{command}', Arg1: '{arg}', Arg2: '{arg2}',Arg3: '{arg3}'");
            switch (command)
            {
                case "sendMsg": await sendMSG(arg, arg2); break;
                case "requestCall": await StartCallAsync(arg); break;
                case "notify": showNotify(arg, arg2); break;
                case "logBatch": _jsFileLogger.EnqueueBatch(arg); break;
                case "showDevTools": showDevTools(); break;
                case "openFileDialogSend": openFileDialogSend(arg); break;
                case "startRemoteTermConnection": await startTermConnectionAsync(arg); break;
                case "startRemoteExpConnection": Plugins.RequestOrShow("0", arg); break;
                case "startRemoteDesktop": Plugins.RequestOrShow("1", arg); break;
                case "acceptDeskConnection":
                    Logger.Info($"'{arg}' kullanıcısının uzak masaüstü isteği kabul edildi.");
                    _deskManager.StartSession(arg);
                    browser.ExecuteScriptAsync($"startScreenShare('{arg}')");
                    break;
                case "rejectDeskConnection":
                    var rejectEvent = new EventPacket { EventType = "RemoteDesktopRejected", SenderUID = ClientConfig.UserUID };
                    var client = await ConnectionManager.GetOrCreateConnectionAsync(arg,  (packet) => {
                    this.BeginInvoke((Action)(async () => await HandleUnifiedClientEventAsync(packet)));
                    return Task.CompletedTask;
                }).ConfigureAwait(false);
                    var targetDevice = DeviceInfoList.GetDeviceInfoByUID(arg);
                    if (targetDevice != null) await client.SendEventAsync(rejectEvent, targetDevice.PublicKey);
                    break;//mehmetimi çok seviyorum!!
                case "sendRtcData": await RelayRtcSignal(arg); break;
                case "setPersonalInfo": setPersonalInfo(arg, arg2); break;
                case "cefIsReady": this.BeginInvoke(new Action(() => InitalizeCefData())); break;
                case "handleRequestResponse": HandleRequestResponse(arg); break;
                case "selectNetwork": selectNetwork(arg); break;
                case "selectCamera": selectCamera(arg); break;
                case "openFile": OpenFileByPath(arg2); break;
                case "openFolder": OpenFolderByPath(arg2); break;
                case "saveFileAs": SaveFileAs(arg2); break;
                case "selectMicrophone": selectMicrophone(arg); break;
                case "selectSpeaker": selectSpeaker(arg); break;
                case "loadNetworkInterfaces": loadNetworkInterfaces(); break;
                case "initiateSendFile":
                    try
                    {
                        var payload = JsonSerializer.Deserialize<JsonElement>(arg);
                        string messageId = payload.GetProperty("messageId").GetString();
                        string targetUID = payload.GetProperty("targetUserUID").GetString();
                        bool isSecure = payload.GetProperty("isEncrypted").GetBoolean();
                        await InitiateFileSend(messageId, targetUID, isSecure);
                    }
                    catch (Exception ex) { Logger.Error(ex, "initiateSendFile komutu işlenirken JSON parse hatası."); }
                    break;
                default:
                    Logger.Warn($"Eşleşen komut bulunamadı: {command}");
                    break;
            }
        }

        private void OpenFolderByPath(string path)
        {
            if (string.IsNullOrEmpty(path)) return;
            string parentFolder = Path.GetDirectoryName(path);
            if (Directory.Exists(parentFolder))
            {
                System.Diagnostics.Process.Start("explorer.exe", parentFolder);
            }
        }

        public void openFileDialogSend(string targetUID)
        {
            using (OpenFileDialog ofd = new OpenFileDialog { Multiselect = true, Filter = "Tüm Dosyalar (*.*)|*.*", Title = "Dosyaları Seçiniz" })
            {
                if (ofd.ShowDialog() == DialogResult.OK)
                {
                    var fileInfos = ofd.FileNames.Select(path => {
                        var fi = new FileInfo(path);
                        return new { name = fi.Name, size = fi.Length, type = GetMimeType(fi.Extension) };
                    }).ToList();

                    foreach (var path in ofd.FileNames) { DroppedFilePaths.Enqueue(path); }

                    string jsonFiles = JsonSerializer.Serialize(fileInfos);
                    string script = $"handleFileDrop({jsonFiles}, '{targetUID}');";
                    browser.ExecuteScriptAsync(script);
                }
            }
        }

        private string GetMimeType(string extension)
        {
            extension = extension.ToLowerInvariant();
            switch (extension)
            {
                case ".jpg": case ".jpeg": return "image/jpeg";
                case ".png": return "image/png";
                case ".gif": return "image/gif";
                case ".pdf": return "application/pdf";
                case ".txt": return "text/plain";
                case ".mp3": return "audio/mpeg";
                case ".mp4": return "video/mp4";
                default: return "application/octet-stream";
            }
        }

        private void OpenFileByPath(string path)
        {
            if (string.IsNullOrEmpty(path)) { browser.ExecuteScriptAsync("showToast('Dosya yolu bulunamadı.', 'error')"); return; }
            try { Process.Start(new ProcessStartInfo(path) { UseShellExecute = true }); }
            catch (Exception ex) { browser.ExecuteScriptAsync($"showToast('Dosya açılamadı: {ex.Message}', 'error')"); }
        }

        private void SaveFileAs(string sourcePath)
        {
            if (string.IsNullOrEmpty(sourcePath) || !File.Exists(sourcePath)) { browser.ExecuteScriptAsync("showToast('Kopyalanacak kaynak dosya bulunamadı.', 'error')"); return; }
            this.Invoke((MethodInvoker)delegate
            {
                using (SaveFileDialog saveDialog = new SaveFileDialog { FileName = Path.GetFileName(sourcePath), Filter = "Tüm Dosyalar (*.*)|*.*", Title = "Dosyayı Farklı Kaydet" })
                {
                    if (saveDialog.ShowDialog() == DialogResult.OK)
                    {
                        try { File.Copy(sourcePath, saveDialog.FileName, true); browser.ExecuteScriptAsync("showToast('Dosya başarıyla kaydedildi.', 'success')"); }
                        catch (Exception ex) { browser.ExecuteScriptAsync($"showToast('Dosya kaydedilemedi: {ex.Message}', 'error')"); }
                    }
                }
            });
        }
        private void selectCamera(string arg) { Settings.Current.selectedCameraID = arg; browser.ExecuteScriptAsync("showToast('Kamera kaydedildi')"); }
        private void selectMicrophone(string arg) { Settings.Current.selectedMicID = arg; browser.ExecuteScriptAsync("showToast('Mikrofon kaydedildi')"); }
        private void selectSpeaker(string arg) { Settings.Current.selectedSpeakerID = arg; browser.ExecuteScriptAsync("showToast('Ses çıkışı kaydedildi')"); }
        private async Task StartCallAsync(string targetUID)
        {
            try
            {
                var targetDevice = DeviceInfoList.GetDeviceInfoByUID(targetUID);
                if (targetDevice == null) { Logger.Warn("Arama yapılamıyor: Hedef kullanıcı bilgisi bulunamadı."); return; }
                Logger.Info($"Giden arama başlatılıyor -> Hedef: {targetDevice.UserName} ({targetUID})");
                var client = await ConnectionManager.GetOrCreateConnectionAsync(targetUID, (packet) => {
                    this.BeginInvoke((Action)(async () => await HandleUnifiedClientEventAsync(packet)));
                    return Task.CompletedTask;
                }).ConfigureAwait(false);
                var callRequestEvent = new EventPacket { SenderUID = ClientConfig.UserUID, EventType = "CallRequest", Payload = "{}" };
                await client.SendEventAsync(callRequestEvent, targetDevice.PublicKey);
                this.Invoke((Action)(() => {
                    var callForm = new FormCall(targetDevice, client, false, Settings.Current.selectedCameraID, Settings.Current.selectedMicID, Settings.Current.selectedSpeakerID);
                    ActiveCalls[targetUID] = callForm;
                    callForm.Show();
                }));
            }
            catch (Exception ex) { MessageBox.Show($"'{targetUID}' kullanıcısı ile arama başlatılamadı: {ex.Message}", "Arama Hatası", MessageBoxButtons.OK, MessageBoxIcon.Error); }
        }

        private async Task ProcessTerminalTcpCommands(JsonElement message, string fromUserUID)
        {
            if (!message.TryGetProperty("type", out JsonElement typeElement)) return;
            string type = typeElement.GetString();
            Logger.Info("TERMINAL"+type);
            switch (type)
            {
                case "startTerminalSessionRequest":
                    var remoteSession = _consoleManager.CreateProcessSessionForServer();
                    _serverSessionMap[remoteSession.SessionId] = new TerminalSessionInfo { RequesterUID = fromUserUID };
                    break;
                case "terminalCommand":
                    var sessionPair = _serverSessionMap.FirstOrDefault(kvp => kvp.Value.RequesterUID == fromUserUID);
                    if (!string.IsNullOrEmpty(sessionPair.Key))
                    {
                        string command = message.GetProperty("data").GetString();
                        sessionPair.Value.LastCommand = command;
                        await _consoleManager.SendToRemoteProcessAsync(sessionPair.Key, command);
                    }
                    break;
                case "terminalOutput":
                    if (_clientSessionMap.TryGetValue(fromUserUID, out string localSessionId) && message.TryGetProperty("output", out JsonElement outputElement))
                    {
                        await _consoleManager.SendToProxyClientAsync(localSessionId, outputElement.GetString());
                    }
                    break;
            }
        }

        private async Task startTermConnectionAsync(string targetUID)
        {
            try
            {
                if (_clientSessionMap.ContainsKey(targetUID)) return;
                var localSession = await _consoleManager.CreateProxySessionForClientAsync(Path.Combine(Application.StartupPath, "HyperTerminal.exe"));
                _clientSessionMap[targetUID] = localSession.SessionId;
                await SendTerminalEventAsync(targetUID, new { type = "startTerminalSessionRequest" });
            }
            catch (Exception ex)
            {
                if (_clientSessionMap.TryRemove(targetUID, out string sessionId)) { _consoleManager.CloseSession(sessionId); }
                MessageBox.Show("Terminal arayüzü başlatılamadı.", "Hata", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private async Task SendTerminalEventAsync(string targetUID, object payloadContent)
        {
            try
            {
                var client = await ConnectionManager.GetOrCreateConnectionAsync(targetUID, (packet) => {
                    this.BeginInvoke((Action)(async () => await HandleUnifiedClientEventAsync(packet)));
                    return Task.CompletedTask;
                }).ConfigureAwait(false);
                var targetDevice = DeviceInfoList.GetDeviceInfoByUID(targetUID);
                var evt = new EventPacket { SenderUID = ClientConfig.UserUID, EventType = "terminalEvent", Payload = JsonSerializer.Serialize(payloadContent) };
                await client.SendEventAsync(evt, targetDevice.PublicKey);
            }
            catch (Exception ex) { Logger.Error(ex, $"Terminal verisi gönderilemedi. Hedef: {targetUID}"); }
        }

        public void HandleRequestResponse(string jsonPayload)
        {
            if (InvokeRequired) { this.Invoke(new Action(() => HandleRequestResponse(jsonPayload))); return; }
            try
            {
                var payload = JsonSerializer.Deserialize<JsonElement>(jsonPayload);
                string messageId = payload.GetProperty("messageId").GetString();
                string response = payload.GetProperty("response").GetString();
                if (string.IsNullOrEmpty(messageId)) return;
                _pendingRequestManager.SetResponse(messageId, response == "accept");
            }
            catch (Exception ex) { Logger.Error(ex, "JavaScript yanıtı (handleRequestResponse) işlenirken hata oluştu."); }
        }

        private void setPersonalInfo(string username, string about)
        {
            Settings.Current.UserName = username;
            Settings.Current.About = about;
            joinMe();
            _discoveryManager?.BroadcastInfoUpdateAsync(nameof(DeviceInfo.UserName), username);
            _discoveryManager?.BroadcastInfoUpdateAsync(nameof(DeviceInfo.About), about);
        }

        public void showNotify(string message, string title)
        {
            if (message == null || title == null) return;
            if (!isFormFocused())
            {
                bool wasVisible = notifyIcon1.Visible;
                if (!wasVisible) notifyIcon1.Visible = true;
                HyperSound.Play("default_msg.mp3");
                notifyIcon1.ShowBalloonTip(3000, title, message, ToolTipIcon.None);
                if (!wasVisible) notifyIcon1.Visible = false;
            }
        }

        private async Task sendMSG(string UID, string msgJson)
        {
            if (string.IsNullOrWhiteSpace(UID) || string.IsNullOrWhiteSpace(msgJson)) return;
            MessageDto messagePayload;
            try { messagePayload = JsonSerializer.Deserialize<MessageDto>(msgJson); } catch { return; }
            string messageId = messagePayload.id;
            var targetDevice = DeviceInfoList.GetDeviceInfoByUID(UID);
            if (targetDevice == null || string.IsNullOrWhiteSpace(targetDevice.IpAddress) || string.IsNullOrWhiteSpace(targetDevice.PublicKey))
            {
                CallJsSendMessageStatus(false, messageId); return;
            }
            try
            {
                string base64Message = Convert.ToBase64String(Encoding.UTF8.GetBytes(msgJson));
                string base64From = Convert.ToBase64String(Encoding.UTF8.GetBytes(ClientConfig.UserUID));
                string encryptedMessage = await Task.Run(() => _secureMessenger.EncryptMessage(base64From, base64Message, targetDevice.PublicKey));
                if (encryptedMessage == null) { CallJsSendMessageStatus(false, messageId); return; }
                bool success = await TcpClientManager.SendAsync(targetDevice.IpAddress, encryptedMessage);
                CallJsSendMessageStatus(success, messageId);
            }
            catch (Exception) { CallJsSendMessageStatus(false, messageId); }
        }

        private void CallJsOnResponseReceived(string messageId, bool accepted)
        {
            if (this.IsDisposed || !this.IsHandleCreated || browser == null || !browser.IsBrowserInitialized) return;
            this.Invoke((MethodInvoker)delegate { browser.ExecuteScriptAsync($"window.onFileTransferResponse('{messageId}', {accepted.ToString().ToLower()});"); });
        }

        private void loadNetworkInterfaces()
        {
            try
            {
                NetworkInterfaceHelper helper = new NetworkInterfaceHelper();
                List<NetworkInterfaceHelper.NetworkInterfaceInfo> interfaces = helper.GetActiveNetworkInterfaces();
                foreach (var interfce in interfaces)
                {
                    var jsonInterface = JsonSerializer.Serialize(interfce);
                    browser.ExecuteScriptAsync($"loadNetworkInterface({jsonInterface})");
                }
            }
            catch (Exception ex) { Logger.Error(ex, "Ağ arayüzleri yüklenirken hata oluştu."); }
        }

        #region Diğer Metotlar
        private void InitalizeCefData()
        {
            joinMe();
            loadNetworkInterfaces();
            loadPersonalInfo();
            //if (browser.IsBrowserInitialized) { browser.ExecuteScriptAsync("hideLoader();"); }
        }
        private void loadPersonalInfo()
        {
            browser.ExecuteScriptAsync($"loadPersonalInfo('{Settings.Current.UserName}','{Settings.Current.About}','{ClientConfig.UserUID}')");
            
        }
        private void joinMe()
        {
            DeviceInfo myInitialDeviceInfo = new DeviceInfo { IpAddress = Settings.Current.IP,
UserName = Settings.Current.UserName,
UID = ClientConfig.UserUID,
PublicKey = ClientConfig.RSAPublicKey,
LastSeen = DateTime.Now,
About = Settings.Current.About,
IsOnline = true };
            DeviceInfoList.AddOrUpdateDeviceInfo(myInitialDeviceInfo);
        }
        private void selectNetwork(string newIpAddress)
        {
            RestartIPServices(newIpAddress);
            this.Invoke((MethodInvoker)delegate { browser.ExecuteScriptAsync($"showToast('Ağ arayüzü {newIpAddress} olarak değiştirildi.');"); });
        }
        private void RestartIPServices(string newIpAddress)
        {
            _discoveryManager?.Stop();
            _discoveryManager?.Dispose();
            Settings.Current.IP = newIpAddress;
            _discoveryManager = new DiscoveryManager(newIpAddress);
            _discoveryManager.StartListening();
            joinMe();
        }
        private async Task InitiateFileSend(string messageId, string targetUID, bool isSecure)
        {
            var filesToSend = new List<string>();
            while (DroppedFilePaths.TryDequeue(out var path)) { filesToSend.Add(path); }
            if (filesToSend.Count == 0) { CallJsFileUploadComplete(messageId, false, "Gönderilecek dosya bulunamadı."); return; }
            try
            {
                var targetDevice = DeviceInfoList.GetDeviceInfoByUID(targetUID);
                if (targetDevice == null) { CallJsFileUploadComplete(messageId, false, "Hedef bulunamadı."); return; }
                Action<string, long, long, int> onProgress = (msgId, transferred, total, progress) => { CallJsUpdateFileTransferProgress(msgId, transferred, total, progress); };
                Action<string, bool, string> onComplete = (message, success, localPath) => { CallJsFinalizeTransfer(messageId, success, message, localPath); };
                Action<string, bool> onResponse = (msgId, accepted) => { CallJsOnResponseReceived(msgId, accepted); };
                if (isSecure)
                {
                    if (string.IsNullOrWhiteSpace(targetDevice.PublicKey)) { CallJsFileUploadComplete(messageId, false, "Genel anahtar eksik."); return; }
                    await SecureFileSender.SendAsync(filesToSend, targetDevice.IpAddress, NetworkConfig.FileTransferPort, messageId, ClientConfig.UserUID, targetDevice.PublicKey, onResponse, onProgress, onComplete);
                }
                else { await FileSender.SendAsync(filesToSend, targetDevice.IpAddress, NetworkConfig.FileTransferPort, ClientConfig.UserUID, messageId, onResponse, onProgress, onComplete); }
            }
            catch (Exception ex) { CallJsFileUploadComplete(messageId, false, ex.Message); }
        }
        private void CallJsFinalizeTransfer(string messageId, bool success, string message, string localPath)
        {
            if (this.IsDisposed || !this.IsHandleCreated) return;
            var finalData = new { content = message, localPath = localPath ?? "" };
            string finalMessageJson = JsonSerializer.Serialize(finalData);
            this.Invoke((MethodInvoker)delegate { browser.ExecuteScriptAsync($"window.finalizeTransfer('{messageId}', {success.ToString().ToLower()}, {finalMessageJson});"); });
        }
        private void CallJsFileUploadComplete(string messageId, bool success, object data)
        {
            if (this.IsDisposed || !this.IsHandleCreated) return;
            string jsonData = data != null ? JsonSerializer.Serialize(data) : "{}";
            this.Invoke((MethodInvoker)delegate { browser.ExecuteScriptAsync($"fileUploadComplete('{messageId}', {success.ToString().ToLower()}, {JsonSerializer.Serialize(jsonData)});"); });
        }
        private void showDevTools() { browser.ShowDevTools(); }
        private void CallJsSendMessageStatus(bool success, string messageId)
        {
            if (this.IsDisposed || !this.IsHandleCreated) return;
            browser.ExecuteScriptAsync($"onSendMessageStatus({(success ? "true" : "false")}, '{messageId}');");
        }
        private void notifyIcon1_DoubleClick(object sender, EventArgs e) { showApp(); }
        private void showApp()
        {
            if (this.InvokeRequired) { this.Invoke(new Action(showApp)); return; }
            if (this.WindowState == FormWindowState.Minimized) { this.WindowState = FormWindowState.Normal; }
            this.Show(); this.BringToFront(); notifyIcon1.Visible = false;
        }
        private void notifyIcon1_BalloonTipClicked(object sender, EventArgs e) { showApp(); }
        private void button1_Click(object sender, EventArgs e) { showDevTools(); }
        #endregion

        private void button1_Click_1(object sender, EventArgs e)
        {
            showDevTools();
        }
    }

    // Yardımcı sınıflar (DTOs)
    public class RtcSignalRelayPayload { [JsonPropertyName("targetUID")] public string TargetUID { get; set; } [JsonPropertyName("rtcData")] public string RtcData { get; set; } }
    public class MessageDto { [JsonPropertyName("id")] public string id { get; set; } }
    public class TerminalEventPayload { public string Type { get; set; } public string Data { get; set; } }
}