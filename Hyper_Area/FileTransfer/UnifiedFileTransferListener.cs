// Dosya: FileTransfer/UnifiedFileTransferListener.cs (Komple Değiştirilecek)

using HyperArea.Core;
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace HyperArea.FileTransfer
{
    public class UnifiedFileTransferListener : IDisposable
    {
        private readonly string _privateKeyXml;
        private TcpListener _listener;
        private CancellationTokenSource _cancellationTokenSource;

        // --- DEĞİŞİKLİK 1: Bu satır güncellendi ---
        // Artık `Task<bool>` yerine `Task<(string, bool)>` bekliyoruz.
        private readonly Func<FileTransferRequest, string, Task<(string, bool)>> _showConfirmationAsync;
        private readonly Action<string, long, long, int> _onProgress;
        private readonly Action<string, string, bool, string> _onComplete;

        public UnifiedFileTransferListener(
            string privateKeyXml,
            // --- DEĞİŞİKLİK 3: Constructor parametresi de güncellendi ---
            Func<FileTransferRequest, string, Task<(string, bool)>> showConfirmationAsync,
            Action<string, long, long, int> onProgress,
            Action<string, string, bool, string> onComplete)
        {
            if (string.IsNullOrWhiteSpace(privateKeyXml))
                throw new ArgumentNullException(nameof(privateKeyXml), "RSA özel anahtarı gereklidir.");

            _privateKeyXml = privateKeyXml;
            _showConfirmationAsync = showConfirmationAsync ?? throw new ArgumentNullException(nameof(showConfirmationAsync));
            _onProgress = onProgress; // Null kontrolü onProgress için kaldırılabilir, çünkü bazen progress takibi istenmeyebilir.
            _onComplete = onComplete ?? throw new ArgumentNullException(nameof(onComplete));

            Logger.Info("UnifiedFileTransferListener örneği oluşturuldu.");
        }

        // Bu sınıfın geri kalanı (StartListening, HandleClientAsync vb.) aynı kalabilir...
        public void StartListening(int port)
        {
            if (_listener != null) { Logger.Warn("Dinleyici zaten çalışıyor."); return; }
            _cancellationTokenSource = new CancellationTokenSource();
            _listener = new TcpListener(IPAddress.Any, port);
            _listener.Start();
            Task.Run(() => ListenLoop(_cancellationTokenSource.Token), _cancellationTokenSource.Token);
            Logger.Info($"Birleşik dosya transferi dinleyicisi başlatıldı. Port: {port}");
        }

        public void StopListening()
        {
            if (_listener == null) return;
            _cancellationTokenSource?.Cancel();
            _listener?.Stop();
            _listener = null;
            Logger.Info("Dosya transferi dinleyicisi durduruldu.");
        }

        public void Dispose()
        {
            StopListening();
            _cancellationTokenSource?.Dispose();
        }

        private async Task ListenLoop(CancellationToken token)
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    TcpClient client = await _listener.AcceptTcpClientAsync();
                    _ = HandleClientAsync(client, token);
                }
                catch (SocketException) when (token.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    Logger.Error(ex, "Dinleme döngüsünde hata oluştu");
                }
            }
        }

        // Dosya: UnifiedFileTransferListener.cs -> Bu metodu komple değiştirin

        private async Task HandleClientAsync(TcpClient client, CancellationToken token)
        {
            var clientEndPoint = client.Client.RemoteEndPoint?.ToString() ?? "Bilinmeyen İstemci";
            Logger.Info($"Yeni bağlantı: {clientEndPoint}");

            string messageIdForErrorHandling = null; // Hata durumları için messageId'yi tutalım

            try
            {
                using (client)
                using (var stream = client.GetStream())
                {
                    string command = await ReadLineAsync(stream, token);
                    if (string.IsNullOrEmpty(command))
                    {
                        Logger.Warn($"Boş komut alındı. Bağlantı kapatılıyor: {clientEndPoint}");
                        return;
                    }

                    Logger.Info($"Alınan komut: {command}. İstemci: {clientEndPoint}");

                    switch (command)
                    {
                        case "SECURE_REQUEST":
                            {
                                var handshake = await ReadJsonAsync<SecureFileTransferHandshake>(stream, token);
                                messageIdForErrorHandling = handshake.Request?.MessageId; // Hata olursa diye ID'yi al
                                await SecureTransferHandler.ProcessRequestAsync(stream, handshake, _privateKeyXml, (req) => _showConfirmationAsync(req, "SECURE"), _onProgress, _onComplete);
                                break;
                            }
                        case "INSECURE_REQUEST":
                            {
                                var request = await ReadJsonAsync<FileTransferRequest>(stream, token);
                                messageIdForErrorHandling = request.MessageId; // Hata olursa diye ID'yi al
                                await InsecureTransferHandler.ProcessRequestAsync(stream, request, (req) => _showConfirmationAsync(req, "INSECURE"), _onProgress, _onComplete);
                                break;
                            }
                        default:
                            Logger.Warn($"Bilinmeyen komut: '{command}'. Bağlantı reddediliyor: {clientEndPoint}");
                            // --- DÜZELTME 1: Eksik olan ilk parametre (messageId) için null eklendi ---
                            _onComplete(null, $"Bilinmeyen komut alındı: {command}", false, null);
                            break;
                    }
                }
            }
            catch (IOException ex) when (ex.InnerException is SocketException)
            {
                Logger.Warn($"Bağlantı aniden kapatıldı: {clientEndPoint}");
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"İstemci işlenirken hata oluştu ({clientEndPoint})");
                // --- DÜZELTME 2: Eksik olan ilk parametre (messageId) için `messageIdForErrorHandling` eklendi ---
                _onComplete(messageIdForErrorHandling, "İstemci işlenirken bir hata oluştu.", false, null);
            }
            finally
            {
                Logger.Info($"Bağlantı kapatıldı: {clientEndPoint}");
            }
        }
        // Bu yardımcı metotlar aynı kalabilir...
        private async Task<T> ReadJsonAsync<T>(NetworkStream stream, CancellationToken token)
        {
            byte[] lengthBuffer = new byte[4];
            await ReadExactBytesAsync(stream, lengthBuffer, 0, 4, token);
            int jsonLength = BitConverter.ToInt32(lengthBuffer, 0);
            if (jsonLength <= 0 || jsonLength > 10 * 1024 * 1024)
                throw new InvalidDataException("Geçersiz JSON uzunluğu.");

            byte[] jsonBuffer = new byte[jsonLength];
            await ReadExactBytesAsync(stream, jsonBuffer, 0, jsonLength, token);

            string json = Encoding.UTF8.GetString(jsonBuffer);
            return JsonSerializer.Deserialize<T>(json);
        }

        private async Task<string> ReadLineAsync(NetworkStream stream, CancellationToken token)
        {
            var stringBuilder = new StringBuilder();
            var buffer = new byte[1];
            while (!token.IsCancellationRequested)
            {
                int bytesRead = await stream.ReadAsync(buffer, 0, 1, token);
                if (bytesRead == 0) break;

                char character = (char)buffer[0];
                if (character == '\n') break;

                stringBuilder.Append(character);
            }
            return stringBuilder.ToString().Trim();
        }

        private async Task ReadExactBytesAsync(NetworkStream stream, byte[] buffer, int offset, int count, CancellationToken token)
        {
            int bytesRead = 0;
            while (bytesRead < count)
            {
                int read = await stream.ReadAsync(buffer, offset + bytesRead, count - bytesRead, token);
                if (read == 0) throw new EndOfStreamException("Bağlantı kapandı, beklenen veri okunamadı.");
                bytesRead += read;
            }
        }
    }
}