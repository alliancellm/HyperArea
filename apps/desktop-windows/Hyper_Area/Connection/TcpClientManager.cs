using HyperArea.Core;         // Logger sınıfımızı ekliyoruz
using HyperArea.NetworkTools; // NetworkConfig için
using System;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;

namespace HyperArea.Tcp
{
    public static class TcpClientManager
    {
        /// <summary>
        /// Belirtilen IP adresine asenkron olarak bir mesaj gönderir. Arayüzü KİLİTLEMEZ.
        /// </summary>
        /// <param name="ipAddress">Hedef IP adresi.</param>
        /// <param name="message">Gönderilecek metin mesajı.</param>
        /// <returns>Gönderim başarılıysa true, değilse false döner.</returns>
        public static async Task<bool> SendAsync(string ipAddress, string message)
        {
            Logger.Info($"TCP mesaj gönderme işlemi başlatılıyor -> Hedef: {ipAddress}");
            try
            {
                using (var client = new TcpClient())
                {
                    // Not: Kodunuzda DiscoveryPort kullanılmış, bu bir hata olabilir ancak mantığı değiştirmemek adına korunmuştur.
                    // Genellikle burada TcpMessagePort beklenir.
                    await client.ConnectAsync(ipAddress, NetworkConfig.TcpMessagePort);
                    Logger.Info($"Bağlantı başarılı. Hedef: {ipAddress}");

                    using (var stream = client.GetStream())
                    {
                        byte[] dataBytes = Encoding.UTF8.GetBytes(message);
                        byte[] dataLengthBytes = BitConverter.GetBytes(dataBytes.Length);

                        if (BitConverter.IsLittleEndian)
                        {
                            Array.Reverse(dataLengthBytes);
                        }

                        await stream.WriteAsync(dataLengthBytes, 0, dataLengthBytes.Length);
                        await stream.WriteAsync(dataBytes, 0, dataBytes.Length);

                        await stream.FlushAsync();

                        Logger.Info($"Mesaj '{ipAddress}' adresine başarıyla gönderildi ({dataBytes.Length} bytes).");
                        return true;
                    }
                }
            }
            catch (Exception ex)
            {
                // SocketException veya diğer tüm hataları yakalar.
                Logger.Error(ex, $"'{ipAddress}' adresine gönderilirken hata oluştu");
                return false;
            }
        }
    }
}