// Dosya: FileTransfer/FileSender.cs (Tam ve Düzeltilmiş Hali)

using HyperArea.Core;
using HyperArea.NetworkTools;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace HyperArea.FileTransfer
{
    public static class FileSender
    {
        public static async Task SendAsync(
            List<string> filePaths,
            string targetIp,
            int port,
            string userName,
            string messageId,
            Action<string, bool> onResponseReceived,
            Action<string, long, long, int> onProgress,      // <<< İMZA DÜZELTİLDİ
                Action< string, bool, string> onComplete)
        {
            if (filePaths == null || filePaths.Count == 0)
            {
                onComplete( "Gönderilecek dosya seçilmedi.", false, null);
                return;
            }

            try
            {
                using (var client = new TcpClient())
                {
                    await client.ConnectAsync(targetIp, port);
                    using (var stream = client.GetStream())
                    {
                        await WriteCommandAsync(stream, "INSECURE_REQUEST");

                        var request = CreateHandshake.CreateInsecure(filePaths, userName, messageId);

                        string requestJson = JsonSerializer.Serialize(request);
                        byte[] jsonBytes = Encoding.UTF8.GetBytes(requestJson);
                        byte[] lengthPrefix = BitConverter.GetBytes(jsonBytes.Length);
                        await stream.WriteAsync(lengthPrefix, 0, 4);
                        await stream.WriteAsync(jsonBytes, 0, jsonBytes.Length);

                        using (var reader = new StreamReader(stream, Encoding.UTF8, true, 1024, true))
                        {
                            string response = await reader.ReadLineAsync();
                            if (response != "ACCEPT")
                            {
                                onResponseReceived?.Invoke(request.MessageId, false);
                                onComplete( $"Transfer alıcı tarafından reddedildi. Sebep: {response}", false, null);
                                return;
                            }
                        }
                        onResponseReceived?.Invoke(request.MessageId, true);

                        long totalBytesSent = 0;
                        long totalSizeToTransfer = request.TotalSize; // Toplam boyutu request'ten al

                        foreach (var filePath in filePaths)
                        {
                            var fileInfo = new FileInfo(filePath);
                            await WriteCommandAsync(stream, $"START_FILE:{fileInfo.Name}");

                            using (var fileStream = new FileStream(filePath, FileMode.Open, FileAccess.Read))
                            {
                                byte[] buffer = new byte[request.BufferSize];
                                int bytesRead;
                                while ((bytesRead = await fileStream.ReadAsync(buffer, 0, buffer.Length)) > 0)
                                {
                                    await stream.WriteAsync(buffer, 0, bytesRead);
                                    totalBytesSent += bytesRead;

                                    // --- İLERLEME RAPORLAMA EKLENDİ ---
                                    int totalProgress = (int)((double)totalBytesSent * 100 / totalSizeToTransfer);
                                    onProgress?.Invoke(messageId, totalBytesSent, totalSizeToTransfer, totalProgress);
                                }
                            }
                        }

                        await WriteCommandAsync(stream, "END_OF_TRANSMISSION");
                        onComplete("Tüm dosyalar başarıyla gönderildi.", true, filePaths.FirstOrDefault());
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Dosya gönderimi sırasında hata.");
                onComplete( $"Hata: {ex.Message}", false, null);
            }
        }

        private static async Task WriteCommandAsync(NetworkStream stream, string command)
        {
            byte[] commandBytes = Encoding.UTF8.GetBytes(command + "\n");
            await stream.WriteAsync(commandBytes, 0, commandBytes.Length);
        }
    }
}