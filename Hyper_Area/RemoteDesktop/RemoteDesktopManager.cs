using HyperArea.Core;
using HyperArea.RemoteDesktop;
using System;
using System.Collections.Concurrent;
using System.Text.Json;
using System.Windows.Forms;

namespace HyperArea
{
    /// <summary>
    /// Aktif uzak masaüstü HOST oturumlarını yönetir ve gelen kontrol komutlarını işler.
    /// Bu sınıf Form1 içinde tek bir örnek olarak oluşturulur.
    /// </summary>
    public class RemoteDesktopManager
    {
        private readonly SendInputController _sendInputController;
        private readonly ConcurrentDictionary<string, bool> _activeSessions;

        public RemoteDesktopManager()
        {
            _sendInputController = new SendInputController();
            _activeSessions = new ConcurrentDictionary<string, bool>();
        }

        /// <summary>
        /// Belirtilen kullanıcı için yeni bir uzak masaüstü oturumu başlatır.
        /// </summary>
        public void StartSession(string remoteUserUID)
        {
            Logger.Info($"'{remoteUserUID}' için Uzak Masaüstü HOST oturumu aktif edildi.");
            _activeSessions.TryAdd(remoteUserUID, true);
        }

        /// <summary>
        /// Belirtilen kullanıcının uzak masaüstü oturumunu sonlandırır.
        /// </summary>
        public void StopSession(string remoteUserUID)
        {
            Logger.Info($"'{remoteUserUID}' için Uzak Masaüstü HOST oturumu sonlandırılıyor.");
            _sendInputController.ReleaseAllInput(); // Oturum bitince basılı tuşları temizle
            _activeSessions.TryRemove(remoteUserUID, out _);
        }

        // RemoteDesktopManager.cs -> Bu metodun içeriğinin böyle olduğundan emin ol.

        public void ExecuteInputCommand(string requesterUID, string commandType, string jsonData)
        {
            Logger.Info($"[RDManager] Girdi komutu alındı. Gönderen: {requesterUID}, Tip: {commandType}, Veri: {jsonData}");

            if (!_activeSessions.ContainsKey(requesterUID))
            {
                Logger.Warn($"'{requesterUID}' için aktif oturum yok, komut ('{commandType}') yok sayıldı.");
                return;
            }

            try
            {
                var data = JsonDocument.Parse(jsonData).RootElement;

                switch (commandType)
                {
                    case "mousemove":
                        _sendInputController.MoveMouseAbsolute(data.GetProperty("x").GetInt32(), data.GetProperty("y").GetInt32());
                        break;
                    case "mousedown":
                        _sendInputController.MouseDown(MapMouseButton(data.GetProperty("button").GetInt32()));
                        break;
                    case "mouseup":
                        _sendInputController.MouseUp(MapMouseButton(data.GetProperty("button").GetInt32()));
                        break;
                    case "wheel":
                        _sendInputController.MouseWheelScroll(data.GetProperty("delta").GetInt32() * -1);
                        break;

                    // --- KLAVYE KISMI ---
                    case "keydown":
                        if (data.TryGetProperty("code", out var codeProp) && KeyCodeMapper.TryConvert(codeProp.GetString(), out Keys resultKeyDown))
                        {
                            _sendInputController.KeyDown(resultKeyDown);
                        }
                        break;
                    case "keyup":
                        if (data.TryGetProperty("code", out var codePropUp) && KeyCodeMapper.TryConvert(codePropUp.GetString(), out Keys resultKeyUp))
                        {
                            _sendInputController.KeyUp(resultKeyUp);
                        }
                        break;
                    case "sendText":
                        _sendInputController.SendText(data.GetProperty("text").GetString());
                        break;
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"Uzak girdi komutu ('{commandType}') işlenirken hata oluştu.");
            }
        }

        private MouseButtons MapMouseButton(int jsButton)
        {
            switch (jsButton) { case 0: return MouseButtons.Left; case 1: return MouseButtons.Middle; case 2: return MouseButtons.Right; default: return MouseButtons.None; }
        }
    }
}