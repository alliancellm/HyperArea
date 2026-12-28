using HyperArea.Core; // Logger sınıfımızı ekliyoruz
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;

namespace HyperArea
{
    static class SystemInfoHelper
    {
      
                public static string GetLocalIPAddress()
                {
                    Logger.Info("Yerel IP adresi tespit ediliyor (internetsiz mod)...");

                    try
                    {
                        var host = Dns.GetHostEntry(Dns.GetHostName());

                        // Loopback olmayan, IPv4 adreslerinden ilkini al
                        var ip = host.AddressList.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a));
                    
                        if (ip != null)
                        {
                            Logger.Info($"Yerel IP adresi bulundu: {ip}");
                            return ip.ToString();
                        }
                        else
                        {
                            Logger.Warn("Loopback olmayan IP adresi bulunamadı. Varsayılan olarak '127.0.0.1' döndürülüyor.");
                            return "127.0.0.1";
                        }
                    }
                    catch (Exception ex)
                    {
                        Logger.Error(ex, "IP adresi alınamadı, varsayılan olarak '127.0.0.1' döndürülüyor.");
                        return "127.0.0.1";
                    }
                }


        /// <summary>
        /// Sistemdeki tüm aktif ve yayın yapılabilir (broadcast) ağ arayüzlerinin
        /// broadcast adreslerini hesaplayıp bir liste olarak döndürür.
        /// </summary>
        /// <returns>Bulunan her bir broadcast adresi için bir IPAddress listesi.</returns>
        public static List<IPAddress> GetAllBroadcastAddresses()
        {
            var broadcastAddresses = new List<IPAddress>();

            // 1. Sistemdeki tüm ağ arayüzlerini al
            foreach (var netInterface in NetworkInterface.GetAllNetworkInterfaces())
            {
                // 2. Sadece işe yarayanları filtrele
                // - Arayüz "Up" olmalı (aktif, bağlı)
                // - Loopback olmamalı (127.0.0.1 ağını istemiyoruz)
                if (netInterface.OperationalStatus != OperationalStatus.Up ||
                    netInterface.NetworkInterfaceType == NetworkInterfaceType.Loopback)
                {
                    continue;
                }

                // 3. Bu arayüzün IP bilgilerini al
                var ipProperties = netInterface.GetIPProperties();
                if (ipProperties == null)
                {
                    continue;
                }

                // Bu arayüze atanmış tüm tekil IP adreslerini gez
                foreach (var unicastAddress in ipProperties.UnicastAddresses)
                {
                    // Sadece IPv4 adresleriyle ilgileniyoruz
                    if (unicastAddress.Address.AddressFamily != AddressFamily.InterNetwork)
                    {
                        continue;
                    }

                    // Subnet maskesi olmayan bir IP adresi işimize yaramaz
                    if (unicastAddress.IPv4Mask == null)
                    {
                        continue;
                    }

                    // 4. IP adresi ve Subnet Maskesi'ni kullanarak Broadcast adresini hesapla
                    // Bu kısım senin GetBroadcastAddress metodunla aynı mantıkta.
                    byte[] ipBytes = unicastAddress.Address.GetAddressBytes();
                    byte[] maskBytes = unicastAddress.IPv4Mask.GetAddressBytes();
                    byte[] broadcastBytes = new byte[4];

                    for (int i = 0; i < 4; i++)
                    {
                        // IP adresi | (~Subnet Maskesi)
                        broadcastBytes[i] = (byte)(ipBytes[i] | (maskBytes[i] ^ 255));
                    }

                    var broadcastAddress = new IPAddress(broadcastBytes);
                    broadcastAddresses.Add(broadcastAddress);

                    Console.WriteLine(
                        $"Arayüz: '{netInterface.Name}', " +
                        $"IP: {unicastAddress.Address}, " +
                        $"Mask: {unicastAddress.IPv4Mask}, " +
                        $"==> HESAPLANAN BROADCAST: {broadcastAddress}");
                }
            }
            return broadcastAddresses;
        }

        /// <summary>
        /// Verilen yerel bir IPv4 adresi için ağ broadcast adresini güvenli bir şekilde bulur.
        /// </summary>
        /// <param name="localIp">Broadcast adresi bulunacak olan, sistemde aktif bir IP adresi.</param>
        /// <returns>Hesaplanmış broadcast IP adresi.</returns>
        /// <exception cref="ArgumentException">
        /// Verilen IP adresi sistemdeki hiçbir aktif ağ arayüzünde bulunamazsa 
        /// veya IP'ye ait alt ağ maskesi (subnet mask) alınamazsa fırlatılır.
        /// </exception>
        public static IPAddress GetBroadcastAddressForIp(IPAddress localIp)
        {
            if (localIp.AddressFamily != AddressFamily.InterNetwork)
            {
                throw new ArgumentException("Fonksiyon sadece IPv4 adresleri için çalışır.", nameof(localIp));
            }

            // Sistemdeki tüm ağ arayüzlerini tara
            foreach (var netInterface in NetworkInterface.GetAllNetworkInterfaces())
            {
                // Sadece aktif ve çalışır durumda olan arayüzlerle ilgilen
                if (netInterface.OperationalStatus != OperationalStatus.Up)
                {
                    continue;
                }

                // Arayüzün IP bilgilerini al
                foreach (var unicastAddress in netInterface.GetIPProperties().UnicastAddresses)
                {
                    // Bizim aradığımız IP adresi bu mu diye kontrol et
                    if (unicastAddress.Address.Equals(localIp))
                    {
                        // ARADIĞIMIZ IP'Yİ BULDUK!

                        // Şimdi alt ağ maskesini alalım. Bu en önemli kısım.
                        IPAddress subnetMask = unicastAddress.IPv4Mask;

                        // Eğer sistem bir sebepten ötürü maske bilgisini vermiyorsa (çok nadir bir durum),
                        // varsayım yapmak yerine hata fırlat. BU, KESİNLİĞİ SAĞLAR.
                        if (subnetMask == null)
                        {
                            throw new ArgumentException($"'{localIp}' adresine ait alt ağ maskesi (subnet mask) sistemden alınamadı.");
                        }

                        // Gerekli tüm bilgilere sahibiz. Broadcast adresini hesapla.
                        byte[] ipBytes = localIp.GetAddressBytes();
                        byte[] maskBytes = subnetMask.GetAddressBytes();
                        byte[] broadcastBytes = new byte[ipBytes.Length];

                        for (int i = 0; i < broadcastBytes.Length; i++)
                        {
                            broadcastBytes[i] = (byte)(ipBytes[i] | (maskBytes[i] ^ 255));
                        }

                        // Her şey yolunda, hesaplanan adresi döndür.
                        return new IPAddress(broadcastBytes);
                    }
                }
            }

            // Eğer döngü bitti ve hala bir şey bulamadıysak, demek ki verilen IP
            // bu makinede aktif olan hiçbir arayüze ait değil.
            throw new ArgumentException($"'{localIp}' adresi sistemdeki aktif ağ arayüzlerinde bulunamadı.");
        }

        public static string GetUserSIDHASH()
        {
            try
            {
                Logger.Info("Kullanıcı SID hash değeri oluşturuluyor...");
                WindowsIdentity identity = WindowsIdentity.GetCurrent();
                using (var md5 = MD5.Create())
                {
                    byte[] hash = md5.ComputeHash(Encoding.UTF8.GetBytes(identity.User.Value));
                    string result = BitConverter.ToString(hash).Replace("-", "").ToLower();
                    Logger.Info($"Kullanıcı SID hash değeri başarıyla oluşturuldu: {result}");
                    return result;
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Kullanıcı SID hash değeri oluşturulurken bir hata oluştu.");
                // Hata durumunda boş bir string veya benzersiz bir hata kodu döndürmek iyi bir fikir olabilir.
                return string.Empty;
            }
        }
    }
}