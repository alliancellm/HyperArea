using HyperArea.Core;
using HyperArea.NetworkTools;
using System;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;

namespace HyperArea.Tcp
{
    /// <summary>
    /// Sunucuya bağlanan her bir istemciyi temsil eder ve onunla iletişimi yönetir.
    /// </summary>
    public class ClientConnection : IDisposable
    {
        public string ConnectionId { get; } = Guid.NewGuid().ToString();
        public string ClientUID { get; set; }
        private readonly TcpClient _tcpClient;
        public event Action<string> Disconnected;
        private readonly NetworkStream _stream;
        private readonly SemaphoreSlim _sendLock = new SemaphoreSlim(1, 1);
        private readonly CancellationTokenSource _cts = new CancellationTokenSource();

        /// <summary>
        /// Tam bir mesaj çerçevesi alındığında tetiklenir.
        /// Parametreler: (ClientConnection, MesajTürü, HamVeri)
        /// </summary>
        public event Func<ClientConnection, MessageType, byte[], Task> FrameReceived;

        public ClientConnection(TcpClient tcpClient)
        {
            _tcpClient = tcpClient;
            _stream = _tcpClient.GetStream();
        }

        /// <summary>
        /// Arka planda istemciden veri okuma döngüsünü başlatır.
        /// </summary>
        public void StartReceiving()
        {
            Task.Run(ReceiveLoopAsync, _cts.Token);
        }

        private async Task ReceiveLoopAsync()
        {
            var token = _cts.Token;
            try
            {
                while (!token.IsCancellationRequested && _tcpClient.Connected)
                {
                    // 1. Uzunluk ön ekini oku (4 bayt)
                    var lengthBuffer = new byte[4];
                    await ReadExactlyAsync(_stream, lengthBuffer, token);
                    if (BitConverter.IsLittleEndian) Array.Reverse(lengthBuffer);
                    int messageLength = BitConverter.ToInt32(lengthBuffer, 0);

                    // 2. Mesaj türünü oku (1 bayt)
                    var typeBuffer = new byte[1];
                    await ReadExactlyAsync(_stream, typeBuffer, token);
                    var messageType = (MessageType)typeBuffer[0];

                    // 3. Asıl veriyi oku
                    var payloadBuffer = new byte[messageLength];
                    await ReadExactlyAsync(_stream, payloadBuffer, token);

                    // 4. Gelen çerçeveyi işlenmesi için olayı tetikle
                    _ = FrameReceived?.Invoke(this, messageType, payloadBuffer);
                }
            }
            catch (Exception ex) when (ex is IOException || ex is EndOfStreamException)
            {
                Logger.Info($"İstemci bağlantısı kapandı ({ConnectionId}).");
                Disconnected.Invoke(ConnectionId);
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"ReceiveLoopAsync içinde beklenmedik hata ({ConnectionId}).");
            }
            finally
            {
                Close();
            }
        }

        /// <summary>
        /// İstemciye çerçevelenmiş bir mesaj gönderir.
        /// </summary>
        public async Task SendFrameAsync(MessageType messageType, byte[] payload)
        {
            if (!_tcpClient.Connected) return;
            await _sendLock.WaitAsync();
            try
            {
                byte[] lengthBytes = BitConverter.GetBytes(payload.Length);
                if (BitConverter.IsLittleEndian) Array.Reverse(lengthBytes);

                await _stream.WriteAsync(lengthBytes, 0, 4);
                await _stream.WriteAsync(new[] { (byte)messageType }, 0, 1);
                await _stream.WriteAsync(payload, 0, payload.Length);
            }
            finally
            {
                _sendLock.Release();
            }
        }

        public void Close()
        {
            if (!_cts.IsCancellationRequested) _cts.Cancel();
            _tcpClient.Close();
        }

        public void Dispose()
        {
            Close();
            _cts.Dispose();
            _sendLock.Dispose();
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