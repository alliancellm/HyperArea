using HyperArea.Core;     // Logger sınıfımızı ekliyoruz
using HyperArea.NetworkTools;
using System;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace HyperArea.Tcp
{
    public class TcpServer : IDisposable
    {
        private TcpListener _listener;
        private CancellationTokenSource _cts;
        public Action<string> OnMessageReceived;

        public void Start()
        {
            if (_listener != null)
            {
                Logger.Warn("Sunucu zaten çalışıyor, tekrar başlatma isteği yoksayıldı.");
                return;
            }

            _cts = new CancellationTokenSource();
            // Not: Kodunuzda DiscoveryPort kullanılmış, bu bir hata olabilir ancak mantığı değiştirmemek adına korunmuştur.
            // Genellikle burada TcpMessagePort beklenir.
            _listener = new TcpListener(IPAddress.Any, NetworkConfig.TcpMessagePort);
            _listener.Start();

            Task.Run(() => AcceptLoopAsync(_cts.Token));
            Logger.Info($"TcpServer başlatıldı ve {NetworkConfig.TcpMessagePort} portu dinleniyor.");
        }

        private async Task AcceptLoopAsync(CancellationToken token)
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    TcpClient client = await _listener.AcceptTcpClientAsync();
                    Logger.Info($"Yeni istemci bağlantısı kabul edildi: {client.Client.RemoteEndPoint}");

                    // Her istemciyi kendi görevinde işle
                    _ = HandleClientAsync(client, token);
                }
                catch (ObjectDisposedException) when (token.IsCancellationRequested)
                {
                    Logger.Info("TcpServer durduruluyor, istemci kabul döngüsü sonlandırıldı.");
                    break;
                }
                catch (Exception ex)
                {
                    Logger.Error(ex, "İstemci kabul döngüsünde beklenmedik bir hata oluştu.");
                }
            }
            _listener.Stop();
        }

        private async Task HandleClientAsync(TcpClient client, CancellationToken token)
        {
            var clientEndPoint = client.Client.RemoteEndPoint?.ToString() ?? "Bilinmeyen İstemci";
            Logger.Info($"İstemci işleniyor: {clientEndPoint}");

            using (client)
            using (var stream = client.GetStream())
            {
                try
                {
                    var lengthBuffer = new byte[4];
                    await stream.ReadAsync(lengthBuffer, 0, 4, token);

                    if (BitConverter.IsLittleEndian)
                        Array.Reverse(lengthBuffer);
                    int messageLength = BitConverter.ToInt32(lengthBuffer, 0);

                    if (messageLength <= 0 || messageLength > 4 * 1024 * 1024)
                    {
                        Logger.Warn($"Geçersiz veya çok büyük mesaj boyutu ({messageLength} bytes) alındı. Bağlantı kesilecek. İstemci: {clientEndPoint}");
                        throw new InvalidOperationException("Geçersiz veya çok büyük mesaj boyutu.");
                    }

                    var messageBuffer = new byte[messageLength];
                    int totalBytesRead = 0;
                    while (totalBytesRead < messageLength)
                    {
                        int bytesRead = await stream.ReadAsync(messageBuffer, totalBytesRead, messageLength - totalBytesRead, token);
                        if (bytesRead == 0)
                        {
                            Logger.Warn($"İstemci tüm mesajı göndermeden bağlantıyı kapattı. İstemci: {clientEndPoint}");
                            throw new InvalidOperationException("İstemci bağlantıyı erken kapattı.");
                        }
                        totalBytesRead += bytesRead;
                    }

                    string receivedJson = Encoding.UTF8.GetString(messageBuffer);
                    Logger.Info($"Mesaj başarıyla alındı ({totalBytesRead} bytes). İstemci: {clientEndPoint}");
                    OnMessageReceived?.Invoke(receivedJson);
                }
                catch (Exception ex)
                {
                    if (token.IsCancellationRequested)
                        Logger.Info($"İstemci işlemi sunucu tarafından iptal edildi. İstemci: {clientEndPoint}");
                    else
                        Logger.Error(ex, $"İstemci işleme hatası. İstemci: {clientEndPoint}");
                }
            }
            Logger.Info($"İstemci bağlantısı kapatıldı: {clientEndPoint}");
        }

        public void Stop()
        {
            if (_cts != null && !_cts.IsCancellationRequested)
            {
                Logger.Info("TcpServer durdurma isteği alındı, iptal sinyali gönderiliyor.");
                _cts.Cancel();
            }
        }

        public void Dispose()
        {
            Stop();
            _cts?.Dispose();
            _listener?.Stop();
            Logger.Info("TcpServer kaynakları serbest bırakıldı.");
        }
    }
}