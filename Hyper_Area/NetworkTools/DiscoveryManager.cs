using Hyper.NetworkTools;
using HyperArea.Core; // Logger sınıfımızı ekliyoruz
using HyperArea.NetworkTools;
using System;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using static HyperArea.NetworkTools.DeviceInfoList;

namespace HyperArea.NetworkTools
{
    public class DiscoveryManager : IDisposable
    {
        private UdpClient _udpClient;
        private int _port;
        private bool _listening;
        private System.Timers.Timer _broadcastTimer;
        private System.Timers.Timer _fullInfoQueryTimer;

        private readonly IPAddress _localIpAddress;
        private readonly IPAddress _broadcastAddress;

        public event Action<DeviceInfo> OnDeviceDiscoveredOrUpdated;

        private const double BROADCAST_INTERVAL_SECONDS = 5;
        private const double FULL_INFO_QUERY_INTERVAL_MINUTES = 5;

        private static readonly JsonSerializerOptions _jsonSerializerOptions;

        static DiscoveryManager()
        {
            _jsonSerializerOptions = new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true,
                AllowTrailingCommas = true,
                Converters = { new DiscoveryBaseMessageConverter() }
            };
        }

        public DiscoveryManager(string localIpAddress)
        {
            // EKLENDİ: Yapıcı metodun başladığını belirten bir log.
            Logger.Debug("DiscoveryManager oluşturuluyor... IP :"+localIpAddress);

            var helper = new NetworkInterfaceHelper();
            var availableInterfaces = helper.GetActiveNetworkInterfaces();

            bool ipExists = availableInterfaces.Exists(ni => ni.IpAddress == localIpAddress);

            if (!ipExists)
            {
                localIpAddress = SystemInfoHelper.GetLocalIPAddress();
                Logger.Warn($"Kaydedilmiş arayüz sistemdeki aktif arayüzlerde bulunamadı. Yerel IP adresi kullanılacak : '{localIpAddress}'");
                Settings.Current.IP = localIpAddress;
            }

            if (string.IsNullOrWhiteSpace(localIpAddress) || !IPAddress.TryParse(localIpAddress, out _localIpAddress))
            {
                // EKLENDİ: Fırlatılacak hatadan hemen önce kritik bir hata logu.
                Logger.Error($"Geçersiz bir yerel IP adresi sağlandı: '{localIpAddress}'. DiscoveryManager başlatılamadı.");
                throw new ArgumentException("Geçerli bir yerel IP adresi sağlanmalıdır.", nameof(localIpAddress));
            }

            _port = NetworkConfig.DiscoveryPort;
            var localEndPoint = new IPEndPoint(_localIpAddress, _port);

            _udpClient = new UdpClient(AddressFamily.InterNetwork); // bind etmeden yarat
            _udpClient.ExclusiveAddressUse = true;                  // önce ayar
            _udpClient.EnableBroadcast = true;
            _udpClient.DontFragment = true;

            _udpClient.Client.Bind(localEndPoint);                  // sonra bind

            _broadcastAddress = SystemInfoHelper.GetBroadcastAddressForIp(_localIpAddress);


            InitializeTimers();
            Logger.Info($"'{_localIpAddress}' arayüzü üzerinden başlatıldı. Yayın adresi: '{_broadcastAddress}'");
        }

        private void InitializeTimers()
        {
            _broadcastTimer = new System.Timers.Timer(BROADCAST_INTERVAL_SECONDS * 1000);
            _broadcastTimer.Elapsed += async (sender, e) => {
                try
                {
                    if (!_broadcastTimer.Enabled) return;
                    // EKLENDİ: Zamanlayıcının çalıştığını gösteren DEBUG seviyesinde log.
                    Logger.Debug("Broadcast zamanlayıcısı tetiklendi.");
                    await BroadcastHelloAsync();
                }
                catch (Exception ex)
                {
                    Logger.Error(ex, "Broadcast zamanlayıcısında beklenmedik hata");
                }
            };
            _broadcastTimer.AutoReset = true;
            _broadcastTimer.Start();
            Logger.Info($"Hello yayın zamanlayıcısı başlatıldı ({BROADCAST_INTERVAL_SECONDS} saniyede bir).");

            _fullInfoQueryTimer = new System.Timers.Timer(FULL_INFO_QUERY_INTERVAL_MINUTES * 60 * 1000);
            _fullInfoQueryTimer.Elapsed += async (sender, e) => {
                try
                {
                    if (!_fullInfoQueryTimer.Enabled) return;
                    // EKLENDİ: Zamanlayıcının çalıştığını gösteren DEBUG seviyesinde log.
                    Logger.Debug("Full Info Query zamanlayıcısı tetiklendi.");
                    await QueryAllKnownDevicesForFullInfoAsync();
                }
                catch (Exception ex)
                {
                    Logger.Error(ex, "Full Info Query zamanlayıcısında beklenmedik hata");
                }
            };
            _fullInfoQueryTimer.AutoReset = true;
            _fullInfoQueryTimer.Start();
            Logger.Info($"Tam bilgi sorgulama zamanlayıcısı başlatıldı ({FULL_INFO_QUERY_INTERVAL_MINUTES} dakikada bir).");
        }

        public void StartListening()
        {
            if (_listening)
            {
                Logger.Info("Dinleme zaten başlatılmış, tekrar başlatılmıyor.");
                return;
            }
            _listening = true;
            Logger.Info("UDP Dinleme başlatıldı.");

            Task.Run(async () =>
            {
                while (_listening)
                {
                    try
                    {
                        var result = await _udpClient.ReceiveAsync();
                        string messageJson = Encoding.UTF8.GetString(result.Buffer);
                        IPEndPoint remoteEndPoint = result.RemoteEndPoint;

                        // EKLENDİ: Gelen her paketi ham haliyle logla (hata ayıklama için çok faydalı).
                        Logger.Debug($"UDP paketi alındı. Gönderen: {remoteEndPoint.Address}, Boyut: {result.Buffer.Length} bytes, İçerik: {messageJson}");

                        DiscoveryBaseMessage receivedMessage = null;
                        try
                        {
                            receivedMessage = JsonSerializer.Deserialize<DiscoveryBaseMessage>(messageJson, _jsonSerializerOptions);
                        }
                        catch (JsonException jsonEx)
                        {
                            Logger.Error(jsonEx, $"JSON çözümleme hatası. Gönderen IP: {remoteEndPoint.Address}, Gelen Mesaj: {messageJson}");
                            continue;
                        }
                        catch (Exception ex)
                        {
                            Logger.Error(ex, $"Mesaj deserializasyonunda beklenmedik hata. Gelen Mesaj: {messageJson}");
                            continue;
                        }


                        if (receivedMessage.UID == ClientConfig.UserUID)
                        {                     
                            continue;
                        }

                        if (receivedMessage == null || string.IsNullOrEmpty(receivedMessage.UID))
                        {
                            Logger.Warn($"Geçersiz veya eksik keşif mesajı alındı. Gönderen: {remoteEndPoint.Address}");
                            continue;
                        }


                        await ProcessIncomingDiscoveryMessage(receivedMessage, remoteEndPoint);
                    }
                    catch (ObjectDisposedException)
                    {
                        Logger.Info("UDP istemcisi kapatıldı (normal çıkış), dinleme döngüsü sonlandırılıyor.");
                        break;
                    }
                    catch (Exception ex)
                    {
                        Logger.Error(ex, "Dinleme döngüsünde genel hata");
                    }
                }
            });
        }

        private async Task ProcessIncomingDiscoveryMessage(DiscoveryBaseMessage message, IPEndPoint remoteEndPoint)
        {
            try
            {
                // DÜZELTİLDİ: Bu log çok sık tekrarlanacağı için seviyesi DEBUG'a düşürüldü.
                Logger.Debug($"Mesaj işleniyor: Tip={message.Type}, UID={message.UID}, IP={remoteEndPoint.Address}");

                switch (message.Type)
                {
                    case DiscoveryMessageType.Hello:
                        if (message is DiscoveryHelloMessage helloMessage) await HandleHelloMessage(helloMessage, remoteEndPoint);
                        else Logger.Error($"Hello mesajı yanlış türe dönüştürüldü: Gelen Tip={message.GetType().Name}");
                        break;
                    case DiscoveryMessageType.QueryInfo:
                        if (message is DiscoveryQueryInfoMessage queryMessage) await HandleQueryInfoMessage(queryMessage, remoteEndPoint);
                        else Logger.Error($"QueryInfo mesajı yanlış türe dönüştürüldü: Gelen Tip={message.GetType().Name}");
                        break;
                    case DiscoveryMessageType.InfoUpdate:
                        if (message is DiscoveryInfoUpdateMessage update) HandleInfoUpdateMessage(update);
                        break;
                    case DiscoveryMessageType.InfoResponse:
                        if (message is DiscoveryInfoResponseMessage responseMessage) HandleInfoResponseMessage(responseMessage, remoteEndPoint);
                        else Logger.Error($"InfoResponse mesajı yanlış türe dönüştürüldü: Gelen Tip={message.GetType().Name}");
                        break;
                    default:
                        Logger.Warn($"Bilinmeyen mesaj tipi alındı: {message.Type}");
                        break;
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Gelen keşif mesajı işlenirken genel hata");
            }
        }

        private void HandleInfoUpdateMessage(DiscoveryInfoUpdateMessage message)
        {
            var deviceToUpdate = DeviceInfoList.GetDeviceInfoByUID(message.UID);
            if (deviceToUpdate == null)
            {
                Logger.Warn($"Bilinmeyen bir cihazdan (UID: {message.UID}) bilgi güncelleme isteği geldi, yoksayılıyor.");
                return;
            }

            // EKLENDİ: Hangi cihaz için güncelleme denendiğini logla.
            Logger.Debug($"'{deviceToUpdate.UserName ?? message.UID}' cihazı için '{message.PropertyName}' güncellemesi işleniyor.");

            try
            {
                PropertyInfo property = typeof(DeviceInfo).GetProperty(message.PropertyName, BindingFlags.IgnoreCase | BindingFlags.Public | BindingFlags.Instance);

                if (property != null && property.CanWrite)
                {
                    object valueToSet;
                    if (message.NewValue is JsonElement jsonElement)
                    {
                        valueToSet = JsonSerializer.Deserialize(jsonElement.GetRawText(), property.PropertyType);
                    }
                    else
                    {
                        valueToSet = Convert.ChangeType(message.NewValue, property.PropertyType);
                    }

                    property.SetValue(deviceToUpdate, valueToSet);
                    deviceToUpdate.LastSeen = DateTime.Now;
                    deviceToUpdate.IsOnline = true;

                    DeviceInfoList.AddOrUpdateDeviceInfo(deviceToUpdate);
                    Logger.Info($"'{deviceToUpdate.UserName}' cihazının '{message.PropertyName}' özcceğer: '{valueToSet}'");
                }
                else
                {
                    Logger.Warn($"'DeviceInfo' sınıfında '{message.PropertyName}' adında güncellenebilir bir özellik bulunamadı.");
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"Cihaz bilgisi güncellenirken hata oluştu: Property={message.PropertyName}");
            }
        }

        private async Task BroadcastToAllInterfacesAsync(DiscoveryBaseMessage message)
        {
            // Yukarıdaki yardımcı metottan tüm broadcast adreslerini al
            var allBroadcastIPs = SystemInfoHelper.GetAllBroadcastAddresses();

            string messageJson = JsonSerializer.Serialize(message, _jsonSerializerOptions);
            byte[] bytes = Encoding.UTF8.GetBytes(messageJson);

            foreach (var broadcastIp in allBroadcastIPs)
            {
                try
                {
                    IPEndPoint broadcastEP = new IPEndPoint(broadcastIp, _port);
                    await _udpClient.SendAsync(bytes, bytes.Length, broadcastEP);
                    Logger.Debug($"Mesaj '{broadcastIp}' adresine başarıyla yayınlandı.");
                }
                catch (Exception ex)
                {
                    Logger.Error(ex, $"'{broadcastIp}' adresine yayın yapılamadı.");
                }
            }
        }

        public async Task BroadcastHelloAsync()
        {
            // EKLENDİ: Hangi eylemin yapıldığını belirten log.
            Logger.Debug("Hello mesajı yayınlanıyor...");
            var helloMessage = new DiscoveryHelloMessage
            {
                Type = DiscoveryMessageType.Hello,
                UID = ClientConfig.UserUID,
                IpAddress = _localIpAddress.ToString()
            };
            await BroadcastMessageAsync(helloMessage);
        }

        public async Task BroadcastInfoUpdateAsync(string propertyName, object newValue)
        {
            var updateMessage = new DiscoveryInfoUpdateMessage
            {
                Type = DiscoveryMessageType.InfoUpdate,
                UID = ClientConfig.UserUID,
                PropertyName = propertyName,
                NewValue = newValue
            };
            await BroadcastMessageAsync(updateMessage);
            Logger.Info($"'{propertyName}' değişikliği ağa duyuruldu.");
        }

        public async Task SendQueryInfoAsync(string targetIp, string targetUid)
        {
            if (string.IsNullOrEmpty(ClientConfig.UserUID) || string.IsNullOrEmpty(Settings.Current.IP))
            {
                Logger.Warn("Kendi UID veya IP'niz bilinmediği için bilgi sorgusu gönderilemiyor.");
                return;
            }

            var queryMessage = new DiscoveryQueryInfoMessage
            {
                Type = DiscoveryMessageType.QueryInfo,
                UID = ClientConfig.UserUID,
                RequesterIpAddress = Settings.Current.IP
            };

            string messageJson = JsonSerializer.Serialize(queryMessage, _jsonSerializerOptions);
            byte[] bytes = Encoding.UTF8.GetBytes(messageJson);

            try
            {
                IPEndPoint targetEP = new IPEndPoint(IPAddress.Parse(targetIp), _port);
                await _udpClient.SendAsync(bytes, bytes.Length, targetEP);
                Logger.Info($"'{targetUid}'({targetIp}) cihazına bilgi sorgusu gönderildi.");
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"Bilgi sorgusu gönderilemedi ({targetIp})");
            }
        }

        private async Task BroadcastMessageAsync(DiscoveryBaseMessage message)
        {
            if (_udpClient == null || _udpClient.Client == null)
            {
                Logger.Warn("UDP istemcisi başlatılmamış veya kapatılmış, yayın yapılamıyor.");
                return;
            }

            string messageJson = JsonSerializer.Serialize(message, _jsonSerializerOptions);
            byte[] bytes = Encoding.UTF8.GetBytes(messageJson);
            IPEndPoint broadcastEP = new IPEndPoint(_broadcastAddress, _port);

            try
            {
                await _udpClient.SendAsync(bytes, bytes.Length, broadcastEP);
                // EKLENDİ: Başarılı yayın işlemini DEBUG seviyesinde logla.
                Logger.Debug($"'{message.Type}' tipindeki mesaj '{broadcastEP}' adresine başarıyla yayınlandı.");
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"{message.Type} yayını gönderilemedi");
            }
        }

        private async Task HandleHelloMessage(DiscoveryHelloMessage message, IPEndPoint remoteEndPoint)
        {
            var existingDevice = DeviceInfoList.GetDeviceInfoByUID(message.UID);
            bool isNewDevice = existingDevice == null;

            DeviceInfo deviceToUpdate = isNewDevice ? new DeviceInfo { UID = message.UID } : existingDevice;

            deviceToUpdate.IpAddress = message.IpAddress;
            deviceToUpdate.LastSeen = DateTime.Now;
            deviceToUpdate.IsOnline = true;

            if (isNewDevice)
            {
                Logger.Info($"Yeni cihaz keşfedildi (UID: {message.UID}, IP: {message.IpAddress}). Bilgi sorgulanıyor...");
                DeviceInfoList.AddOrUpdateDeviceInfo(deviceToUpdate);
                await SendQueryInfoAsync(remoteEndPoint.Address.ToString(), message.UID);
            }
            else
            {
                DeviceInfoList.AddOrUpdateDeviceInfo(deviceToUpdate);
                Logger.Debug($"Mevcut cihazdan Hello alındı ve güncellendi (UID: {message.UID}, IP: {message.IpAddress}).");
            }

            OnDeviceDiscoveredOrUpdated?.Invoke(deviceToUpdate);
        }

        private async Task HandleQueryInfoMessage(DiscoveryQueryInfoMessage message, IPEndPoint remoteEndPoint)
        {
            Logger.Info($"'{message.UID}'({remoteEndPoint.Address}) cihazından bilgi sorgusu alındı.");

            var myDeviceInfo = new DiscoveryInfoResponseMessage
            {
                Type = DiscoveryMessageType.InfoResponse,
                UID = ClientConfig.UserUID,
                UserName = Settings.Current.UserName,
                About = Settings.Current.About,
                IpAddress = Settings.Current.IP,
                PublicKey = ClientConfig.RSAPublicKey,
                IsOnline = true
            };

            string responseJson = JsonSerializer.Serialize(myDeviceInfo, _jsonSerializerOptions);
            byte[] responseBytes = Encoding.UTF8.GetBytes(responseJson);

            try
            {
                await _udpClient.SendAsync(responseBytes, responseBytes.Length, remoteEndPoint);
                Logger.Info($"Bilgi sorgusuna yanıt gönderildi: {remoteEndPoint.Address}");
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Bilgi sorgusuna yanıt gönderilemedi");
            }
        }

        private void HandleInfoResponseMessage(DiscoveryInfoResponseMessage message, IPEndPoint remoteEndPoint)
        {
            Logger.Info($"'{message.UID}'({remoteEndPoint.Address}) cihazından tam bilgi yanıtı alındı.");
            DeviceInfo fullDeviceInfo = new DeviceInfo
            {
                UID = message.UID,
                IpAddress = message.IpAddress,
                UserName = message.UserName,
                About = message.About,
                PublicKey = message.PublicKey,
                LastSeen = DateTime.Now,
                IsOnline = true
            };
            DeviceInfoList.AddOrUpdateDeviceInfo(fullDeviceInfo);
            OnDeviceDiscoveredOrUpdated?.Invoke(fullDeviceInfo);
        }

        private async Task QueryAllKnownDevicesForFullInfoAsync()
        {
            Logger.Info("Periyodik tam bilgi sorgulama başlatıldı.");
            var devicesToQuery = DeviceInfoList.GetDeviceInfoList().Where(d => d.IsOnline && d.UID != ClientConfig.UserUID).ToList();

            // EKLENDİ: Kaç cihazın sorgulanacağını logla.
            if (!devicesToQuery.Any())
            {
                Logger.Debug("Sorgulanacak aktif cihaz bulunamadı.");
                return;
            }

            Logger.Debug($"{devicesToQuery.Count} adet bilinen cihaz sorgulanacak...");

            foreach (var device in devicesToQuery)
            {
                // EKLENDİ: Hangi cihazın sorgulandığını DEBUG seviyesinde logla.
                Logger.Debug($"Sorgulanıyor: {device.UserName} ({device.IpAddress})");
                await SendQueryInfoAsync(device.IpAddress, device.UID);
            }
        }

       
        public void Stop()
        {
            if (!_listening && _udpClient == null) return;
            Logger.Info("Kapatma işlemi başlatıldı...");

            _broadcastTimer?.Stop();
            _fullInfoQueryTimer?.Stop();
            Logger.Info("Zamanlayıcılar durduruldu.");

            _listening = false;

            _udpClient?.Close();
        }
        public void Dispose()
        {
            Logger.Debug("Dispose çağrıldı. Kaynaklar serbest bırakılıyor...");
            Stop();

            _broadcastTimer?.Dispose();
            _fullInfoQueryTimer?.Dispose();
            _udpClient?.Dispose();

            _broadcastTimer = null;
            _fullInfoQueryTimer = null;
            _udpClient = null;

            Logger.Info("Tüm kaynaklar serbest bırakıldı.");
            GC.SuppressFinalize(this);
        }
    }
}