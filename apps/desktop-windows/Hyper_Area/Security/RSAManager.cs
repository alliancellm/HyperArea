using HyperArea.Core;    // Logger sınıfımızı ekliyoruz
using HyperArea.Security;
using System;
using System.IO;
using System.Security.Cryptography;
using System.Windows.Forms;

namespace HyperArea.Security
{
    public class RSAManager
    {
        private static readonly string exePath = Application.StartupPath;
        private static readonly string rsaPrivateKeyFile = Path.Combine(Settings.appDataPath, "rsapri.key");
        private static readonly string rsaPublicKeyFile = Path.Combine(Settings.appDataPath, "rsapub.key");

        public string PublicKeyXml { get; private set; }
        public string PrivateKeyXml { get; private set; }

        public RSAManager()
        {
            try
            {
                if (!InitializeKeys()) // Anahtarlar yüklenemez veya oluşturulamazsa
                {
                    // Bu kısım UI'ı kilitlediği ve loglandığı için olduğu gibi bırakıldı.
                    MessageBox.Show("Güvenlik anahtarları başlatılamadı. Uygulama kapatılıyor.", "Kritik Hata", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }
            }
            catch (Exception ex)
            {
                // Orijinal kodda bu blok boştu. Mantığı değiştirmeden sadece log ekliyoruz.
                // Bu sayede bir hata olursa en azından loglarda görürüz.
                Logger.Error(ex, "RSAManager constructor'ında kritik bir hata oluştu. Anahtarlar başlatılamadı.");
            }
        }

        /// <summary>
        /// RSA anahtarlarını yükler veya oluşturur.
        /// </summary>
        /// <returns>Anahtarların başarıyla yüklendiğini/oluşturulduğunu gösteren bir bool değer.</returns>
        public bool InitializeKeys()
        {
            try
            {
                if (!Directory.Exists(Settings.appDataPath))
                {
                    Logger.Info($"Veri klasörü bulunamadı, oluşturuluyor: {Settings.appDataPath}");
                    Directory.CreateDirectory(Settings.appDataPath);
                }

                if (File.Exists(rsaPrivateKeyFile) && File.Exists(rsaPublicKeyFile))
                {
                    Logger.Info("RSA anahtar dosyaları bulundu, yükleniyor...");
                    PrivateKeyXml = DPAPICrypt.DecryptFromFile(rsaPrivateKeyFile);
                    PublicKeyXml = File.ReadAllText(rsaPublicKeyFile);
                    Logger.Info("RSA anahtarları diskten başarıyla yüklendi.");
                }
                else
                {
                    Logger.Info("RSA anahtar dosyaları bulunamadı, yeni anahtarlar oluşturuluyor...");

                    using (var rsaProvider = new RSACryptoServiceProvider(2048))
                    {
                        PublicKeyXml = rsaProvider.ToXmlString(false);
                        PrivateKeyXml = rsaProvider.ToXmlString(true);
                    }
                    
                    DPAPICrypt.EncryptToFile(PrivateKeyXml, rsaPrivateKeyFile);
                    File.WriteAllText(rsaPublicKeyFile, PublicKeyXml);
                    Logger.Info("Yeni RSA anahtarları oluşturuldu ve diske kaydedildi.");
                }
                return true;
            }
            catch (CryptographicException ex)
            {
                Logger.Error(ex, "Anahtarlar çözülemedi. Dosya bozuk veya kullanıcı değişmiş olabilir.");
                MessageBox.Show("Güvenlik anahtarları yüklenemedi veya bozuk. Uygulama düzgün çalışmayabilir.", "Hata", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
            catch (IOException ex)
            {
                Logger.Error(ex, "Anahtar dosyalarına erişilirken sorun oluştu");
                MessageBox.Show("Anahtar dosyalarına erişilemiyor. Lütfen dosya izinlerini kontrol edin.", "Hata", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "RSA anahtarları işlenirken beklenmeyen bir hata oluştu");
                MessageBox.Show("RSA anahtarları işlenirken beklenmeyen bir hata oluştu.", "Hata", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
        }
    }
}