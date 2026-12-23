using System;
using System.Collections.Concurrent;
using System.Threading.Tasks;
using HyperArea.Core;
using HyperArea.NetworkTools;
using HyperArea.Tcp;

namespace HyperArea.NetworkTools
{
    public static class ConnectionManager
    {
        private static readonly ConcurrentDictionary<string, UnifiedClient> _activeConnections = new ConcurrentDictionary<string, UnifiedClient>();

        public static async Task<UnifiedClient> GetOrCreateConnectionAsync(string targetUID, Func<EventPacket, Task> onEventReceivedCallback)
        {
            if (_activeConnections.TryGetValue(targetUID, out var existingClient) && existingClient.IsConnected)
            {
                if (onEventReceivedCallback != null)
                {
                    existingClient.OnEventReceived -= onEventReceivedCallback; // Önceki olası abonelikleri kaldır
                    existingClient.OnEventReceived += onEventReceivedCallback;
                }
                return existingClient;
            }

            var targetDevice = DeviceInfoList.GetDeviceInfoByUID(targetUID);
            if (targetDevice == null)
            {
                throw new Exception($"Cihaz bulunamadı: {targetUID}");
            }

            Logger.Info($"'{targetDevice.UserName}' için yeni UnifiedClient bağlantısı oluşturuluyor...");
            var newClient = new UnifiedClient(ClientConfig.RSAPrivateKey);

            if (onEventReceivedCallback != null)
            {
                newClient.OnEventReceived += onEventReceivedCallback;
            }

            _activeConnections[targetUID] = newClient;

            try
            {
                await newClient.ConnectAsync(targetDevice.IpAddress, NetworkConfig.DataTransferPort);
                return newClient;
            }
            catch (Exception)
            {
                _activeConnections.TryRemove(targetUID, out _);
                throw;
            }
        }

        public static void CloseConnection(string targetUID)
        {
            if (_activeConnections.TryRemove(targetUID, out var client))
            {
                client.Dispose();
                Logger.Info($"Bağlantı kapatıldı ve yöneticiden kaldırıldı: {targetUID}");
            }
        }
    }
}