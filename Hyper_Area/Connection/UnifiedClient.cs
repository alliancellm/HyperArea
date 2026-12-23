using HyperArea.Core;
using HyperArea.Security;
using System;
using System.Collections.Concurrent;
using System.IO;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace HyperArea.Tcp
{
    /// <summary>
    /// Uzak bir sunucuya olan kalıcı, çift yönlü ve hibrit (İstek-Cevap & Akış) bir bağlantıyı yönetir.
    /// </summary>
    public sealed class UnifiedClient : IDisposable
    {
        private readonly TcpClient _tcpClient = new TcpClient();
        private NetworkStream _stream;
        private readonly SemaphoreSlim _sendLock = new SemaphoreSlim(1, 1);
        private readonly CancellationTokenSource _cts = new CancellationTokenSource();
        private readonly ConcurrentDictionary<Guid, TaskCompletionSource<ResponsePacket>> _pendingRequests
            = new ConcurrentDictionary<Guid, TaskCompletionSource<ResponsePacket>>();

        // --- DEĞİŞİKLİK: Özel anahtarı dışarıdan alacağız ---
        private readonly string _clientPrivateKeyXml;

        // UnifiedClient.cs sınıfına bu özelliği ekle

        public bool IsConnected => _tcpClient != null && _tcpClient.Connected;

        /// <summary>
        /// Sunucudan bir Olay (Event/Stream) mesajı alındığında tetiklenir.
        /// </summary>
        public event Func<EventPacket, Task> OnEventReceived;

        /// <summary>
        /// Yeni bir UnifiedClient örneği oluşturur.
        /// </summary>
        /// <param name="clientPrivateKeyXml">Bu istemcinin gelen mesajları çözmek için kullanacağı RSA özel anahtarı.</param>
        public UnifiedClient(string clientPrivateKeyXml)
        {
            if (string.IsNullOrWhiteSpace(clientPrivateKeyXml))
                throw new ArgumentNullException(nameof(clientPrivateKeyXml), "İstemci özel anahtarı boş olamaz.");

            _clientPrivateKeyXml = clientPrivateKeyXml;
        }

        /// <summary>
        /// Sunucuya bağlanır ve arka planda dinleme döngüsünü başlatır.
        /// </summary>
        public async Task ConnectAsync(string ip, int port)
        {
            // Zaman aşımı ekleyerek daha sağlam bir bağlantı kuralım.
            var connectTask = _tcpClient.ConnectAsync(ip, port);
            if (await Task.WhenAny(connectTask, Task.Delay(TimeSpan.FromSeconds(5))) != connectTask)
            {
                throw new TimeoutException($"Sunucuya bağlanırken zaman aşımı yaşandı: {ip}:{port}");
            }

            _stream = _tcpClient.GetStream();
            _ = Task.Run(ReceiveLoopAsync, _cts.Token);
        }

        private async Task ReceiveLoopAsync()
        {
            var token = _cts.Token;
            try
            {
                var decryptor = new SecureCommunicator(_clientPrivateKeyXml); // Anahtarı burada kullanıyoruz

                while (!token.IsCancellationRequested && _tcpClient.Connected)
                {
                    // 1. Uzunluk ön ekini oku
                    var lengthBuffer = new byte[4];
                    await ReadExactlyAsync(_stream, lengthBuffer, token);
                    if (BitConverter.IsLittleEndian) Array.Reverse(lengthBuffer);
                    int messageLength = BitConverter.ToInt32(lengthBuffer, 0);

                    // Güvenlik kontrolü
                    if (messageLength <= 0 || messageLength > (1024 * 1024 * 10)) // 10MB limit
                    {
                        Logger.Warn($"Geçersiz mesaj boyutu ({messageLength} bytes) alındı. Bağlantı kesiliyor.");
                        break;
                    }

                    // 2. Mesaj türünü oku
                    var typeBuffer = new byte[1];
                    await ReadExactlyAsync(_stream, typeBuffer, token);
                    var messageType = (MessageType)typeBuffer[0];

                    // 3. Asıl veriyi oku
                    var payloadBuffer = new byte[messageLength];
                    await ReadExactlyAsync(_stream, payloadBuffer, token);

                    // 4. Şifreyi çöz
                    string decryptedJson = decryptor.Decrypt<string>(Encoding.UTF8.GetString(payloadBuffer));

                    Logger.Info($"[UNIFIED_CLIENT] Gelen Mesaj Tipi: {messageType}, JSON: {decryptedJson}");

                    switch (messageType)
                    {
                        case MessageType.Response:
                            var response = JsonSerializer.Deserialize<ResponsePacket>(decryptedJson);
                            if (_pendingRequests.TryRemove(response.CorrelationId, out var tcs))
                            {
                                // Gelen cevabı bekleyen metoda iletiyoruz.
                                tcs.TrySetResult(response);
                            }
                            break;
                        case MessageType.Event:
                            var evt = JsonSerializer.Deserialize<EventPacket>(decryptedJson);
                            Logger.Info($"[ADIM 4: AĞDAN ALINDI] Event Tipi: {evt.EventType}, Gönderen: {evt.SenderUID}");

                            if (OnEventReceived != null)
                            {
                                // Bu bir akış verisi, olay olarak dışarı iletiyoruz.
                                _ = OnEventReceived.Invoke(evt);
                            }
                            break;
                    }
                }
            }
            catch (Exception ex) when (ex is IOException || ex is EndOfStreamException)
            {
                Logger.Info("Sunucuyla bağlantı koptu.");
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "ReceiveLoopAsync içinde beklenmedik bir hata oluştu.");
            }
            finally
            {
                Dispose(); // Her durumda bağlantıyı ve kaynakları temizle
            }
        }

        /// <summary>
        /// Sunucuya bir İstek (Request) gönderir ve Cevap (Response) bekler.
        /// </summary>
        public async Task<ResponsePacket> SendRequestAsync(RequestPacket request, string serverPublicKey)
        {
            request.CorrelationId = Guid.NewGuid();
            var tcs = new TaskCompletionSource<ResponsePacket>();
            _pendingRequests[request.CorrelationId] = tcs;

            try
            {
                await SendFrameAsync(MessageType.Request, request, serverPublicKey);

                var completedTask = await Task.WhenAny(tcs.Task, Task.Delay(TimeSpan.FromSeconds(15)));
                if (completedTask == tcs.Task)
                {
                    return await tcs.Task; // Başarıyla tamamlandı
                }
                else
                {
                    _pendingRequests.TryRemove(request.CorrelationId, out _);
                    throw new TimeoutException("Sunucudan cevap beklenirken zaman aşımına uğrandı.");
                }
            }
            catch
            {
                _pendingRequests.TryRemove(request.CorrelationId, out _);
                throw;
            }
        }

        /// <summary>
        /// Sunucuya bir Olay (Event/Stream) gönderir. Cevap beklemez.
        /// </summary>
        public async Task SendEventAsync(EventPacket evt, string serverPublicKey)
        {
            await SendFrameAsync(MessageType.Event, evt, serverPublicKey);
        }

        private async Task SendFrameAsync(MessageType messageType, object payloadObject, string serverPublicKey)
        {
            if (!_tcpClient.Connected) throw new InvalidOperationException("İstemci bağlı değil.");
            if (_stream == null)
            {
                Logger.Error("Veri gönderilemedi: Ağ akışı (NetworkStream) mevcut değil. Bağlantı başarısız olmuş olabilir.");
                return; // Çökmek yerine metottan güvenli bir şekilde çık.
            }

            var encryptor = new SecureCommunicator();
            string jsonPayload = JsonSerializer.Serialize(payloadObject);
            string encryptedJson = encryptor.Encrypt(jsonPayload, serverPublicKey);
            byte[] payloadBytes = Encoding.UTF8.GetBytes(encryptedJson);

            await _sendLock.WaitAsync();
            try
            {
                byte[] lengthBytes = BitConverter.GetBytes(payloadBytes.Length);
                if (BitConverter.IsLittleEndian) Array.Reverse(lengthBytes);

                await _stream.WriteAsync(lengthBytes, 0, 4);
                await _stream.WriteAsync(new[] { (byte)messageType }, 0, 1);
                await _stream.WriteAsync(payloadBytes, 0, payloadBytes.Length);
            }
            finally
            {
                _sendLock.Release();
            }

            Logger.Info("BIR FREAME GOUNDELRID"+ jsonPayload);
        }

        public void Dispose()
        {
            if (!_cts.IsCancellationRequested) _cts.Cancel();
            _tcpClient.Close();
            _cts.Dispose();
            _sendLock.Dispose();
            foreach (var tcs in _pendingRequests.Values)
            {
                tcs.TrySetCanceled();
            }
        }

        private static async Task ReadExactlyAsync(NetworkStream stream, byte[] buffer, CancellationToken token)
        {
            int offset = 0;
            while (offset < buffer.Length)
            {
                int bytesRead = await stream.ReadAsync(buffer, offset, buffer.Length - offset, token);
                if (bytesRead == 0) throw new EndOfStreamException("Bağlantı, beklenen veri okunmadan kapandı.");
                offset += bytesRead;
            }
        }
    }
}