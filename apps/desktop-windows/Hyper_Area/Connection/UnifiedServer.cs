// UnifiedServer.cs dosyasının tamamı

using HyperArea.Core;
using HyperArea.NetworkTools;
using HyperArea.Security;
using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace HyperArea.Tcp
{
    public class UnifiedServer : IDisposable
    {
        private TcpListener _listener;
        private CancellationTokenSource _cts;
        private readonly int _port;
        private readonly ConcurrentDictionary<string, ClientConnection> _clients = new ConcurrentDictionary<string, ClientConnection>();
        public event Func<RequestPacket, Task<ResponsePacket>> OnRequestReceived;
        public event Func<EventPacket, Task> OnEventReceived;

        public UnifiedServer(int port) => _port = port;

        public void Start()
        {
            _cts = new CancellationTokenSource();

          
            _listener = new TcpListener(IPAddress.Any, _port);
            _listener.Server.ExclusiveAddressUse = true;
            _listener.Start();
            Task.Run(() => AcceptLoopAsync(_cts.Token));
            Logger.Info($"UnifiedServer sunucusu {_port} portunda başlatıldı.");
        }

        private async Task AcceptLoopAsync(CancellationToken token)
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    TcpClient tcpClient = await _listener.AcceptTcpClientAsync().ConfigureAwait(false);
                    var clientConnection = new ClientConnection(tcpClient);
                    _clients[clientConnection.ConnectionId] = clientConnection;

                    // Bağlantı kapandığında sözlükten temizlemek için event'e abone ol
                    clientConnection.Disconnected += (id) => _clients.TryRemove(id, out _);

                    clientConnection.FrameReceived += HandleFrameAsync;
                    clientConnection.StartReceiving();
                    Logger.Info($"Yeni UnifiedChannel bağlantısı: {tcpClient.Client.RemoteEndPoint}");
                }
                catch (ObjectDisposedException) when (token.IsCancellationRequested) { break; }
                catch (Exception ex) { Logger.Error(ex, "İstemci kabul döngüsünde hata."); }
            }
            _listener.Stop();
        }

        private async Task HandleFrameAsync(ClientConnection connection, MessageType messageType, byte[] payload)
        {
            try
            {
                var decryptor = new SecureCommunicator(ClientConfig.RSAPrivateKey);
                string decryptedJson = decryptor.Decrypt<string>(Encoding.UTF8.GetString(payload));

                switch (messageType)
                {
                    case MessageType.Request:
                        var request = JsonSerializer.Deserialize<RequestPacket>(decryptedJson);
                        if (string.IsNullOrEmpty(connection.ClientUID))
                        {
                            connection.ClientUID = request.ClientUID;
                        }
                        if (OnRequestReceived != null)
                        {
                            ResponsePacket response = await OnRequestReceived.Invoke(request);
                            await SendResponseAsync(connection, response);
                        }
                        break;

                    case MessageType.Event:
                        var evt = JsonSerializer.Deserialize<EventPacket>(decryptedJson);
                        if (string.IsNullOrEmpty(connection.ClientUID))
                        {
                            connection.ClientUID = evt.SenderUID;
                        }
                        if (OnEventReceived != null) await OnEventReceived.Invoke(evt);
                        break;
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Gelen çerçeve işlenirken hata oluştu.");
            }
        }

        // --- BU BÖLÜM YENİDEN DÜZENLENDİ ---

        private async Task SendResponseAsync(ClientConnection connection, ResponsePacket response)
        {
            await SendDataAsync(connection, MessageType.Response, response);
        }

        /// <summary>
        /// Belirtilen UID'ye sahip istemciye, mevcut bağlantısı üzerinden bir Olay (Event) gönderir.
        /// </summary>
        public async Task SendEventToClientAsync(string targetClientUID, EventPacket evt)
        {
            var targetConnection = _clients.Values.FirstOrDefault(c => c.ClientUID == targetClientUID);

            if (targetConnection != null)
            {
                await SendDataAsync(targetConnection, MessageType.Event, evt);
                Logger.Info($"Sunucu, mevcut kanal üzerinden '{targetClientUID}' istemcisine '{evt.EventType}' olayı gönderdi.");
            }
            else
            {
                Logger.Warn($"Olay gönderilemedi. Sunucuda '{targetClientUID}' için aktif bir bağlantı kanalı bulunamadı.");
            }
        }

        /// <summary>
        /// Belirli bir bağlantıya veri göndermek için kullanılan merkezi ve yeniden kullanılabilir metot.
        /// </summary>
        private async Task SendDataAsync(ClientConnection connection, MessageType messageType, object dataPacket)
        {
            try
            {
                if (string.IsNullOrEmpty(connection.ClientUID))
                {
                    Logger.Error($"Veri gönderilemiyor: Bağlantının ({connection.ConnectionId}) henüz bir ClientUID'si yok.");
                    return;
                }

                var targetPublicKey = DeviceInfoList.GetPublicKeyByUID(connection.ClientUID);
                if (string.IsNullOrEmpty(targetPublicKey))
                {
                    Logger.Error($"Veri gönderilemiyor {connection.ClientUID}: Public key bulunamadı.");
                    return;
                }

                var encryptor = new SecureCommunicator();
                string jsonPayload = JsonSerializer.Serialize(dataPacket);
                string encryptedJson = encryptor.Encrypt(jsonPayload, targetPublicKey);
                byte[] payloadBytes = Encoding.UTF8.GetBytes(encryptedJson);

                await connection.SendFrameAsync(messageType, payloadBytes);
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"İstemciye veri gönderilirken hata oluştu {connection.ClientUID}.");
            }
        }

        public void Dispose()
        {
            _cts?.Cancel();
            _listener?.Stop();
            foreach (var client in _clients.Values) client.Dispose();
            _clients.Clear();
            _cts?.Dispose();
        }
    }
}