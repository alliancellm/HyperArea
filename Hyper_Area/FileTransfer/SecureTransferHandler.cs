// Dosya: FileTransfer/SecureTransferHandler.cs (Komple Değiştirilecek)

using HyperArea.Core;
using HyperArea.Security;
using System;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace HyperArea.FileTransfer
{
    public static class SecureTransferHandler
    {
        public static async Task ProcessRequestAsync(
            NetworkStream stream,
            SecureFileTransferHandshake handshake,
            string localPrivateKeyXml,
            // Func'ın dönüş tipi bool'dan (messageId, kabulEdildiMi) tuple'ına dönüşüyor.
            Func<FileTransferRequest, Task<(string, bool)>> showConfirmationAsync,
            Action<string, long, long, int> onProgress,
               Action<string, string, bool, string> onComplete)
        {
            string messageId = null; // messageId'yi burada tutacağız.
            try
            {
                var request = handshake.Request;
                Logger.Info($"Güvenli istek işleniyor. Gönderen: {request.UserName}, Dosya Sayısı: {request.FileCount}");

                // 1. ONAY İSTE VE MESSAGEID'Yİ AL
                var (id, accepted) = await showConfirmationAsync(request);
                messageId = id; // Aldığımız ID'yi değişkene ata

                if (!accepted)
                {
                    await WriteResponseAsync(stream, "REJECT_BY_USER");
                    onComplete(messageId,"Kullanıcı güvenli transferi reddetti.", false, null);
                    return;
                }

                await WriteResponseAsync(stream, "ACCEPT");
                Logger.Info("Güvenli transfer kabul edildi...");

                byte[] sessionKey, sessionIV;
                using (var rsa = new RSACryptoServiceProvider())
                {
                    rsa.FromXmlString(localPrivateKeyXml);
                    sessionKey = rsa.Decrypt(Convert.FromBase64String(handshake.EncryptedAesKey), false);
                    sessionIV = rsa.Decrypt(Convert.FromBase64String(handshake.EncryptedAesIV), false);
                }
                var sessionAesHelper = new AESKeyHelper(sessionKey, sessionIV);

                string saveDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), $"Received from {request.UserName} (Secure)");
                Directory.CreateDirectory(saveDirectory);

                long totalBytesReceived = 0;
                string lastSavedFilePath = null; // Sadece son dosyanın yolunu tutalım

                for (int i = 0; i < request.FileCount; i++)
                {
                    string command = await ReadLineAsync(stream, CancellationToken.None);
                    if (command == null || !command.StartsWith("START_FILE:"))
                        throw new InvalidDataException("Beklenen START_FILE komutu alınamadı.");

                    string currentFileName = command.Substring("START_FILE:".Length);
                    FileMetadata currentFileMeta = request.Files.FirstOrDefault(f => f.FileName == currentFileName);
                    if (currentFileMeta == null) throw new InvalidDataException($"İstek listesinde olmayan dosya geldi: {currentFileName}");

                    lastSavedFilePath = Path.Combine(saveDirectory, currentFileName);
                    long fileBytesReceived = 0;

                    using (var fileStream = new FileStream(lastSavedFilePath, FileMode.Create, FileAccess.Write))
                    {
                        while (fileBytesReceived < currentFileMeta.FileSize)
                        {
                            byte[] chunkLengthBuffer = new byte[4];
                            await ReadExactBytesAsync(stream, chunkLengthBuffer, 0, 4, CancellationToken.None);
                            int encryptedChunkLength = BitConverter.ToInt32(chunkLengthBuffer, 0);

                            byte[] encryptedChunk = new byte[encryptedChunkLength];
                            await ReadExactBytesAsync(stream, encryptedChunk, 0, encryptedChunkLength, CancellationToken.None);

                            byte[] decryptedChunk = sessionAesHelper.Decrypt(encryptedChunk);

                            await fileStream.WriteAsync(decryptedChunk, 0, decryptedChunk.Length);
                            fileBytesReceived += decryptedChunk.Length;
                            totalBytesReceived += decryptedChunk.Length;

                            int totalProgress = (int)((double)totalBytesReceived * 100 / request.TotalSize);

                            // --- 2. İLERLEME BİLDİRİMİNİ MESSAGEID İLE GÖNDER ---
                            onProgress?.Invoke(messageId, totalBytesReceived, request.TotalSize, totalProgress);
                        }
                    }
                }

                string endCommand = await ReadLineAsync(stream, CancellationToken.None);
                if (endCommand != "END_OF_TRANSMISSION")
                {
                    Logger.Warn("Transferin sonunda END_OF_TRANSMISSION bekleniyordu ama alınamadı.");
                }

                // --- 3. TAMAMLANMA BİLGİSİNİ DOSYA YOLU İLE GÖNDER ---
                onComplete(messageId, $"{request.FileCount} adet dosya başarıyla alındı.", true, lastSavedFilePath);

            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Güvenli dosya transferi sırasında hata.");
                onComplete(messageId, $"Hata: {ex.Message}", false, null);
            }
        }

        private static async Task WriteResponseAsync(NetworkStream stream, string response)
        {
            byte[] responseBytes = Encoding.UTF8.GetBytes(response + "\n");
            await stream.WriteAsync(responseBytes, 0, responseBytes.Length);
        }

        private static async Task<string> ReadLineAsync(NetworkStream stream, CancellationToken token)
        {
            var memoryStream = new MemoryStream();
            var buffer = new byte[1];
            while (!token.IsCancellationRequested)
            {
                int bytesRead = await stream.ReadAsync(buffer, 0, 1, token);
                if (bytesRead == 0) break;
                if (buffer[0] == '\n') break;
                memoryStream.Write(buffer, 0, 1);
            }
            return Encoding.UTF8.GetString(memoryStream.ToArray()).Trim();
        }

        private static async Task ReadExactBytesAsync(NetworkStream stream, byte[] buffer, int offset, int count, CancellationToken token)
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