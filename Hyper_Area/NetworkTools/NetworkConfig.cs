using HyperArea.Core;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace HyperArea.NetworkTools
{

    #region App Classes
    public static class NetworkConfig
    {
        public const int BufferSize = 9 * 1024 * 1024; 

        public const int TcpMessagePort = 49111;
        public const int DiscoveryPort = 49121;
        public const int FileTransferPort = 49131;
        public const int DataTransferPort = 49141;

    }

    public static class ClientConfig
    {
        public static string UserUID = SystemInfoHelper.GetUserSIDHASH();
        public static string RSAPublicKey;
        public static string RSAPrivateKey;
    }

    public class DeviceInfo
    {
        public string IpAddress { get; set; }
        public string UserName { get; set; }
        public string About { get; set; }
        public string UID { get; set; }
        public string PublicKey { get; set; }
        public DateTime LastSeen { get; set; }
        public bool IsOnline { get; set; }

        public DeviceInfo()
        {
            LastSeen = DateTime.MinValue;
            IsOnline = false;
        }
    }
    #endregion

    public static class DeviceInfoList
    {
        private static Dictionary<string, DeviceInfo> deviceInfoDict = new Dictionary<string, DeviceInfo>();
        private static readonly object _lock = new object();
        private static System.Timers.Timer _onlineStatusTimer;
        private const double OFFLINE_THRESHOLD_SECONDS = 3;

        public static event Action OnListUpdated;

        // Bu bölümde loglama gerekmiyor..
        #region Mesaj Sınıfları ve JsonConverter
        public enum DiscoveryMessageType { Hello, QueryInfo, InfoResponse, InfoUpdate }
        public class DiscoveryInfoUpdateMessage : DiscoveryBaseMessage
        {
            // Hangi özelliğin değiştiğini tutar (örn: "UserName", "About")
            public string PropertyName { get; set; }

            // Özelliğin yeni değerini tutar
            public object NewValue { get; set; }
        }
        public abstract class DiscoveryBaseMessage
        {
            public DiscoveryMessageType Type { get; set; }
            public string UID { get; set; }
        }
        public class DiscoveryHelloMessage : DiscoveryBaseMessage { public string IpAddress { get; set; } }
        public class DiscoveryQueryInfoMessage : DiscoveryBaseMessage { public string RequesterIpAddress { get; set; } }
        public class DiscoveryInfoResponseMessage : DiscoveryBaseMessage
        {
            public string UserName { get; set; }
            public string About { get; set; }
            public string IpAddress { get; set; }
            public string PublicKey { get; set; }
            public bool IsOnline { get; set; }
        }

        public class DiscoveryBaseMessageConverter : JsonConverter<DiscoveryBaseMessage>
        {
            public override DiscoveryBaseMessage Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
            {
                using (JsonDocument doc = JsonDocument.ParseValue(ref reader))
                {
                    if (!doc.RootElement.TryGetProperty("Type", out JsonElement typeElement))
                        throw new JsonException("Discovery message must have a 'Type' property.");

                    DiscoveryMessageType messageType = (DiscoveryMessageType)typeElement.GetInt32();
                    string rawJson = doc.RootElement.GetRawText();

                    switch (messageType)
                    {
                        case DiscoveryMessageType.Hello:
                            return JsonSerializer.Deserialize<DiscoveryHelloMessage>(rawJson, options);
                        case DiscoveryMessageType.QueryInfo:
                            return JsonSerializer.Deserialize<DiscoveryQueryInfoMessage>(rawJson, options);
                        case DiscoveryMessageType.InfoResponse:
                            return JsonSerializer.Deserialize<DiscoveryInfoResponseMessage>(rawJson, options);
                        case DiscoveryMessageType.InfoUpdate:
                            return JsonSerializer.Deserialize<DiscoveryInfoUpdateMessage>(rawJson, options);
                        default:
                            throw new NotSupportedException($"Unsupported DiscoveryMessageType: {messageType}");
                    }
                }
            }
            public override void Write(Utf8JsonWriter writer, DiscoveryBaseMessage value, JsonSerializerOptions options)
            {
                JsonSerializer.Serialize(writer, value, value.GetType(), options);
            }
        }
        #endregion

        static DeviceInfoList()
        {
            InitializeOnlineStatusTimer();
        }

        private static void InitializeOnlineStatusTimer()
        {
            _onlineStatusTimer = new System.Timers.Timer(2000);
            _onlineStatusTimer.Elapsed += OnTimerElapsed;
            _onlineStatusTimer.AutoReset = false;
            _onlineStatusTimer.Start();
            Logger.Info("Çevrimiçi durum kontrol zamanlayıcısı başlatıldı.");
        }

        private static void OnTimerElapsed(object sender, System.Timers.ElapsedEventArgs e)
        {
            try
            {
                CheckOnlineStatuses();
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Zamanlayıcı (OnTimerElapsed) hatası");
            }
            finally
            {
                _onlineStatusTimer?.Start();
            }
        }

        public static List<DeviceInfo> GetDeviceInfoList()
        {
            lock (_lock)
            {
                return deviceInfoDict.Values.ToList();
            }
        }

        public static void AddOrUpdateDeviceInfo(DeviceInfo value)
        {
            if (value == null || string.IsNullOrWhiteSpace(value.UID))
            {
                Logger.Warn("Geçersiz cihaz bilgisi ile güncelleme denendi: UID boş veya nesne null.");
                return;
            }

            bool listChanged = false;

            lock (_lock)
            {
                if (deviceInfoDict.TryGetValue(value.UID, out var existingDevice))
                {
                    bool wasOffline = !existingDevice.IsOnline;

                    existingDevice.IpAddress = value.IpAddress;
                    existingDevice.LastSeen = value.LastSeen;

                    if (!string.IsNullOrWhiteSpace(value.UserName)) { existingDevice.UserName = value.UserName; }
                    if (!string.IsNullOrWhiteSpace(value.PublicKey)) { existingDevice.PublicKey = value.PublicKey; }

                    existingDevice.IsOnline = true;

                    if (wasOffline)
                    {
                        Logger.Info($"Cihaz tekrar çevrimiçi oldu: {existingDevice.UserName ?? "N/A"} (UID:{existingDevice.UID})");
                    }

                    listChanged = true;
                }
                else
                {
                    value.IsOnline = true;
                    deviceInfoDict.Add(value.UID, value);
                    listChanged = true;
                    Logger.Info($"Yeni cihaz eklendi: {value.UserName ?? "N/A"} (UID:{value.UID}) {value.About}");
                }
            }

            if (listChanged)
            {
                OnListUpdated?.Invoke();
            }
        }

        public static DeviceInfo GetDeviceInfoByUID(string uid)
        {
            lock (_lock)
            {
                deviceInfoDict.TryGetValue(uid, out var device);
                return device;
            }
        }

        public static string GetIpByUID(string uid) => GetDeviceInfoByUID(uid)?.IpAddress;
        public static string GetPublicKeyByUID(string uid) => GetDeviceInfoByUID(uid)?.PublicKey;
        public static string GetUserNameByUID(string uid) => GetDeviceInfoByUID(uid)?.UserName;

        /// <summary>
        /// Belirtilen UID'ye sahip cihazı listeden ve dosyadan kalıcı olarak siler.
        /// </summary>
        /// <param name="uid">Silinecek cihazın UID'si.</param>
        /// <returns>Silme işlemi başarılı olursa true, aksi takdirde false döner.</returns>
        public static bool RemoveDeviceByUID(string uid)
        {
            if (string.IsNullOrWhiteSpace(uid))
            {
                Logger.Warn("Geçersiz UID ile silme işlemi denendi.");
                return false;
            }

            bool removed = false;
            lock (_lock)
            {
                // Dictionary'den UID'ye göre silmeyi dene.
                // Remove metodu, eleman bulunup silinirse true döner.
                removed = deviceInfoDict.Remove(uid);
            }

            // Eğer silme işlemi başarılı olduysa...
            if (removed)
            {
                Logger.Info($"Cihaz listeden silindi. UID: {uid}");

                // Değişikliği UI ve diğer dinleyicilere bildir.
                OnListUpdated?.Invoke();

            }
            else
            {
                Logger.Warn($"Silinmek istenen cihaz listede bulunamadı. UID: {uid}");
            }

            return removed;
        }


        public static void CheckOnlineStatuses()
        {
            bool statusChanged = false;
            lock (_lock)
            {
                foreach (var device in deviceInfoDict.Values)
                {
                    if (device.UID == ClientConfig.UserUID) continue;

                    if (device.IsOnline && (DateTime.Now - device.LastSeen).TotalSeconds > OFFLINE_THRESHOLD_SECONDS)
                    {
                        device.IsOnline = false;
                        statusChanged = true;
                        Logger.Info($"Cihaz çevrimdışı oldu: {device.UserName ?? device.UID}");
                    }
                }

                if (statusChanged)
                {
                    OnListUpdated?.Invoke();
                }
            }
        }        
        
    }
}