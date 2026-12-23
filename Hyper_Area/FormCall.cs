using CefSharp;
using CefSharp.WinForms;
using HyperArea.CEF;
using HyperArea.Core;
using HyperArea.NetworkTools;
using HyperArea.Tcp;
using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace HyperArea
{
    // Artık ICommandProcessor'u implement ETMİYOR.
    public partial class FormCall : Form,ICommandProcessor
    {
        private readonly DeviceInfo _remoteUser;
        private readonly UnifiedClient _client;
        private readonly bool _isIncomingCall;

        //ID's
        private readonly string _camID;
        private readonly string _micID;
        private readonly string _spkID;

        private bool _isBrowserReady = false;
        private readonly List<string> _signalQueue = new List<string>();

        public FormCall(DeviceInfo remoteUser, UnifiedClient client, bool isIncomingCall,string camID,string micID,string spkID)
        {
            _remoteUser = remoteUser;
            _client = client;
            _isIncomingCall = isIncomingCall;
            _camID = camID;
            _micID = micID; 
            _spkID = spkID;
            InitializeComponent();
        }

        private void FormCall_Load(object sender, EventArgs e)
        {
            if(_isIncomingCall)
                this.Text = $"Gelen Arama : {_remoteUser.UserName}";
            else
                this.Text = $"Aranıyor : {_remoteUser.UserName}";


            Main.ActiveCalls[_remoteUser.UID] = this;

            browser.PermissionHandler = new CustomRequestHandler();
            this.Controls.Add(browser);
            this.MinimumSize = new System.Drawing.Size(450,450);

            browser.JavascriptObjectRepository.Register("bridge", new jsBridge(form: this), isAsync: true, options: BindingOptions.DefaultBinder);

            browser.LoadHtml(HyperUIEmbedHtml.Load("call"), "https://hyperarea.app/call");

            // FormCall_Load içindeki mevcut browser.LoadingStateChanged olayını BUNUNLA DEĞİŞTİR
            browser.LoadingStateChanged += (s, args) =>
            {
                if (!args.IsLoading)
                {
                    // Tarayıcı yüklenmeyi yeni bitirdi.

                    // 1. C#'tan JS'e ilk başlangıç bilgilerini gönder.
                    string remoteUserUID = _remoteUser.UID;

                    Logger.Info($"Tarayıcı yüklendi. JS'e initializeUI komutu gönderiliyor. Gelen Arama: {_isIncomingCall}");

                    string script = $"initializeUI({_isIncomingCall.ToString().ToLower()}, '{EscapeJsString(System.Text.Json.JsonSerializer.Serialize(_remoteUser))}'," +
                    $"'{EscapeJsString(Settings.Current.UserName)}','{_camID}','{_micID}','{_spkID}');";

                    browser.ExecuteScriptAsync(script);

                    lock (_signalQueue)
                    {
                        Logger.Info($"Browser artık hazır. Kuyruktaki {_signalQueue.Count} adet bekleyen sinyal gönderiliyor.");
                        _isBrowserReady = true;
                        foreach (var queuedSignal in _signalQueue)
                        {
                            FlushSingleSignal(queuedSignal);
                        }
                        _signalQueue.Clear();
                    }
                }
            };
        }

        public async Task processCommand(string command, string arg, string arg2, string arg3)
        {
            if (InvokeRequired)
            {
                this.Invoke(new Action(async () => await processCommand(command, arg, arg2, arg3)));
                return;
            }

            Logger.Info($"JS'ten komut alındı: '{command}', Arg1: '{arg}', Arg2: '{arg2}'");
            switch (command)
            {
                case "sendRtcData": SendSignalToRemote(arg); break;
                case "hangUp": stopCall();break;
                default:
                    Logger.Warn($"Eşleşen komut bulunamadı: {command}");
                    break;
            }

        }

        private void stopCall()
        {
            if (Main.ActiveCalls.TryGetValue(_remoteUser.UID, out var call) && call == this)
            {
                Main.ActiveCalls.TryRemove(_remoteUser.UID, out _);
            }

            Dispose();
            Close();
        }

        // --- FormCall.cs sınıfının içine bu metodu ekle ---d
        private string EscapeJsString(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\")
                    .Replace("\"", "\\\"")
                    .Replace("'", "\\'")
                    .Replace("\n", "\\n")
                    .Replace("\r", "\\r")
                    .Replace("\t", "\\t")
                    .Replace("\b", "\\b")
                    .Replace("\f", "\\f");
        }
        public void DeliverSignal(string rtcJsonData)
        {
            // lock, birden fazla sinyal aynı anda gelirse listeye yazarken sorun çıkmasını engeller.
            lock (_signalQueue)
            {
                if (_isBrowserReady)
                {
                    // Tarayıcı hazırsa, sinyali doğrudan ve güvenli bir şekilde gönder.
                    Logger.Info($"Browser hazır. Sinyal doğrudan gönderiliyor.");
                    FlushSingleSignal(rtcJsonData);
                }
                else
                {
                    // Tarayıcı hazır değilse, sinyali daha sonra göndermek üzere kuyruğa ekle.
                    Logger.Warn($"Browser hazır değil. Sinyal kuyruğa ekleniyor.");
                    _signalQueue.Add(rtcJsonData);
                }
            }
        }

        // YENİ YARDIMCI METOT: Sinyali JS'e gönderen asıl işi yapar.
        // Bu metodu DeliverSignal'ın hemen altına veya sınıfın uygun bir yerine ekle.
        private void FlushSingleSignal(string rtcJsonData)
        {
            // NOT: DeliverSignal'daki eski kodun aynısı, sadece
            // JSON içindeki özel karakterleri kaçıran EscapeJsString metodu kullanılıyor.
            string script = $"receiveSignal('{EscapeJsString(rtcJsonData)}')";

            // UI thread'inde çalıştığından emin olmak için Invoke kullanıyoruz.
            this.Invoke((Action)(() =>
            {
                if (browser != null && !browser.IsDisposed && browser.IsBrowserInitialized)
                {
                    browser.ExecuteScriptAsync(script);
                }
            }));
        }
        public void SendSignalToRemote(string rtcJsonData)
        {
            var eventPacket = new EventPacket
            {
                SenderUID = ClientConfig.UserUID,
                EventType = "RtcSignalRelay",
                Payload = rtcJsonData
            };

            Logger.Info($"Sinyal gönderiliyor: {_remoteUser.UID} -> Tip: {eventPacket.EventType}");
            _ = _client.SendEventAsync(eventPacket, _remoteUser.PublicKey);
        }

        private void FormCall_FormClosing(object sender, FormClosingEventArgs e)
        {
            // Formun kapanmasının TEK BİR SEBEBİ OLMALI.ç.
            // Kapanırken karşıya sinyal gönderiyoruz.
            if (this.DialogResult != DialogResult.Abort) // Eğer zaten karşıdan gelen sinyal ile kapanmıyorsa
            {
                Logger.Info("Form kapatılıyor, karşı tarafa 'call-end' sinyali gönderiliyor.");
                SendSignalToRemote(
                    System.Text.Json.JsonSerializer.Serialize(new { type = "call-end", from = ClientConfig.UserUID })
                );
            }

            Main.ActiveCalls.TryRemove(_remoteUser.UID, out _);

            if (browser != null && !browser.IsDisposed)
            {
                this.Controls.Remove(browser);
                browser.Dispose();
            }
        }

        private void button1_Click_1(object sender, EventArgs e)
        {
            browser.ShowDevTools();
        }
    }

    public class SignalMessage
    {
        [JsonPropertyName("type")]
        public string Type { get; set; }

        [JsonPropertyName("from")]
        public string From { get; set; }

        [JsonPropertyName("offer")]
        public JsonElement Offer { get; set; }

        [JsonPropertyName("answer")]
        public JsonElement Answer { get; set; }

        [JsonPropertyName("candidate")]
        public JsonElement Candidate { get; set; }
    }


}