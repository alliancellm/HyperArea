// Dosya: FileTransfer/SecureFileSender.cs (Tam ve Düzeltilmiş Hali)

using HyperArea.Core;
using HyperArea.NetworkTools;
using HyperArea.Security;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace HyperArea.FileTransfer
{
    public static class SecureFileSender
    {
        public static async Task SendAsync(
            List<string> filePaths,
            string targetIp,
            int port,
            string messageId,
            string userName,
            string receiverPublicKeyXml,
            Action<string, bool> onResponseReceived,
            Action<string, long, long, int> onProgress,  // <<< İMZA DÜZELTİLDİ
            Action<string, bool, string> onComplete)
        {
            if (filePaths == null || filePaths.Count == 0)
            {
                onComplete("Gönderilecek dosya seçilmedi.", false, null);
                return;
            }

            try
            {
                using (var client = new TcpClient())
                {
                    await client.ConnectAsync(targetIp, port);
                    using (var stream = client.GetStream())
                    {
                        await WriteCommandAsync(stream, "SECURE_REQUEST");

                        AESKeyHelper aes = new AESKeyHelper();
                        var sessionAesHelper = aes;
                        var handshake = CreateHandshake.CreateSecure(filePaths,userName, receiverPublicKeyXml, aes.Key, aes.IV, messageId);

                        string handshakeJson = JsonSerializer.Serialize(handshake);
                        byte[] jsonBytes = Encoding.UTF8.GetBytes(handshakeJson);
                        byte[] lengthPrefix = BitConverter.GetBytes(jsonBytes.Length);
                        await stream.WriteAsync(lengthPrefix, 0, 4);
                        await stream.WriteAsync(jsonBytes, 0, jsonBytes.Length);

                        using (var reader = new StreamReader(stream, Encoding.UTF8, true, 1024, true))
                        {
                            string response = await reader.ReadLineAsync();
                            if (response != "ACCEPT")
                            {
                                onResponseReceived?.Invoke(handshake.Request.MessageId, false);
                                onComplete($"Transfer alıcı tarafından reddedildi. Sebep: {response}", false, null);
                                return;
                            }
                        }
                        onResponseReceived?.Invoke(handshake.Request.MessageId, true);

                        long totalBytesSent = 0;
                        long totalSizeToTransfer = handshake.Request.TotalSize; // Toplam boyutu request'ten al

                        foreach (var filePath in filePaths)
                        {
                            var fileInfo = new FileInfo(filePath);
                            await WriteCommandAsync(stream, $"START_FILE:{fileInfo.Name}");

                            using (var fileStream = new FileStream(filePath, FileMode.Open, FileAccess.Read))
                            {
                                byte[] buffer = new byte[NetworkConfig.BufferSize - 16]; // AES padding için pay bırak
                                int bytesRead;
                                while ((bytesRead = await fileStream.ReadAsync(buffer, 0, buffer.Length)) > 0)
                                {
                                    byte[] chunk = buffer;
                                    if (bytesRead < buffer.Length)
                                    {
                                        Array.Resize(ref chunk, bytesRead);
                                    }

                                    byte[] encryptedChunk = sessionAesHelper.Encrypt(chunk);
                                    byte[] chunkLengthPrefix = BitConverter.GetBytes(encryptedChunk.Length);
                                    await stream.WriteAsync(chunkLengthPrefix, 0, 4);
                                    await stream.WriteAsync(encryptedChunk, 0, encryptedChunk.Length);

                                    totalBytesSent += bytesRead; // Gerçek gönderilen byte'ı say

                                    // --- İLERLEME RAPORLAMA EKLENDİ ---
                                    int totalProgress = (int)((double)totalBytesSent * 100 / totalSizeToTransfer);
                                    onProgress?.Invoke(messageId, totalBytesSent, totalSizeToTransfer, totalProgress);
                                }
                            }
                        }

                        await WriteCommandAsync(stream, "END_OF_TRANSMISSION");
                        onComplete("Tüm dosyalar başarıyla ve güvenli bir şekilde gönderildi.", true, filePaths.FirstOrDefault());
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Güvenli dosya gönderimi sırasında hata.");
                onComplete($"Hata: {ex.Message}", false, null);
            }
        }

        private static async Task WriteCommandAsync(NetworkStream stream, string command)
        {
            byte[] commandBytes = Encoding.UTF8.GetBytes(command + "\n");
            await stream.WriteAsync(commandBytes, 0, commandBytes.Length);
        }
    }
}