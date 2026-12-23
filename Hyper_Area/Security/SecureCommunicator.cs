using HyperArea.Core; // Logger sınıfımızı ekliyoruz
using System;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace HyperArea.Security
{
    /// <summary>
    /// Veriyi RSA+AES hibrit şifreleme ile güvenli hale getirir.
    /// </summary>
    public class SecureCommunicator
    {
        private readonly RSACryptoServiceProvider _rsaProvider;

        /// <summary>
        /// Kendi özel anahtarını kullanarak gelen verileri çözmek için kullanılır.
        /// </summary>
        public SecureCommunicator(string ownPrivateKeyXml)
        {
            if (string.IsNullOrWhiteSpace(ownPrivateKeyXml))
                throw new ArgumentNullException(nameof(ownPrivateKeyXml));

            _rsaProvider = new RSACryptoServiceProvider(2048);
            _rsaProvider.FromXmlString(ownPrivateKeyXml);
            Logger.Info("SecureCommunicator örneği özel anahtar ile (şifre çözme modu) başlatıldı.");
        }

        /// <summary>
        /// Giden veriyi şifrelemek için kullanılır.
        /// </summary>
        public SecureCommunicator()
        {
            _rsaProvider = new RSACryptoServiceProvider(2048);
            Logger.Info("SecureCommunicator örneği anahtarsız (şifreleme modu) başlatıldı.");
        }

        /// <summary>
        /// Bir nesneyi (Request/Response Packet) şifreler.
        /// </summary>
        /// <param name="payloadObject">Şifrelenecek nesne.</param>
        /// <param name="receiverPublicKeyXml">Alıcının RSA genel anahtarı.</param>
        /// <returns>Şifrelenmiş paketin JSON string hali.</returns>
        public string Encrypt<T>(T payloadObject, string receiverPublicKeyXml)
        {
            Logger.Info($"Veri şifreleme işlemi başlatıldı. Veri Tipi: {typeof(T).Name}");

            // 1. Asıl veriyi JSON'a çevir
            string jsonPayload = JsonSerializer.Serialize(payloadObject);
            byte[] payloadBytes = Encoding.UTF8.GetBytes(jsonPayload);

            // 2. Tek kullanımlık AES anahtarı oluştur
            var aesHelper = new AESKeyHelper();

            // 3. Asıl veriyi AES ile şifrele
            byte[] encryptedPayloadBytes = aesHelper.Encrypt(payloadBytes);

            // 4. AES anahtarını ve IV'yi alıcının genel RSA anahtarıyla şifrele
            byte[] encryptedKey;
            byte[] encryptedIV;
            using (var tempRsa = new RSACryptoServiceProvider(2048))
            {
                tempRsa.FromXmlString(receiverPublicKeyXml);
                encryptedKey = tempRsa.Encrypt(aesHelper.GetKey(), false);
                encryptedIV = tempRsa.Encrypt(aesHelper.GetIV(), false);
            }

            // 5. Tüm parçaları bir taşıyıcı pakette birleştir
            var securePacket = new EncryptedPayload
            {
                EncryptedKey = Convert.ToBase64String(encryptedKey),
                EncryptedIV = Convert.ToBase64String(encryptedIV),
                Payload = Convert.ToBase64String(encryptedPayloadBytes)
            };

            Logger.Info("Veri başarıyla şifrelendi ve paketlendi.");
            return JsonSerializer.Serialize(securePacket);
        }

        /// <summary>
        /// Gelen şifreli paketi çözer.
        /// </summary>
        /// <typeparam name="T">Çözüldükten sonra dönüştürülecek nesne tipi (Request/Response Packet).</typeparam>
        /// <param name="secureJsonPayload">Şifreli paketin JSON string hali.</param>
        /// <returns>Şifresi çözülmüş ve orijinal tipine dönüştürülmüş nesne.</returns>
        public T Decrypt<T>(string secureJsonPayload)
        {
            Logger.Info($"Veri şifresini çözme işlemi başlatıldı. Hedef Tip: {typeof(T).Name}");

            if (_rsaProvider.PublicOnly)
                throw new InvalidOperationException("Şifre çözmek için özel anahtar gereklidir.");

            // 1. Taşıyıcı paketi deserialize et
            var securePacket = JsonSerializer.Deserialize<EncryptedPayload>(secureJsonPayload);

            // 2. Kendi özel RSA anahtarımızla AES anahtarını ve IV'yi çöz
            byte[] key = _rsaProvider.Decrypt(Convert.FromBase64String(securePacket.EncryptedKey), false);
            byte[] iv = _rsaProvider.Decrypt(Convert.FromBase64String(securePacket.EncryptedIV), false);

            // 3. Çözülmüş anahtar ile bir AES yardımcısı oluştur
            var aesHelper = new AESKeyHelper(key, iv);

            // 4. Asıl verinin şifresini çöz
            byte[] encryptedPayloadBytes = Convert.FromBase64String(securePacket.Payload);
            byte[] decryptedPayloadBytes = aesHelper.Decrypt(encryptedPayloadBytes);
            string jsonPayload = Encoding.UTF8.GetString(decryptedPayloadBytes);

            // 5. JSON'ı orijinal nesne tipine çevir
            var result = JsonSerializer.Deserialize<T>(jsonPayload);
            Logger.Info("Veri başarıyla çözüldü ve orijinal tipine dönüştürüldü.");
            return result;
        }

        /// <summary>
        /// Şifrelenmiş veriyi taşımak için kullanılan iç sınıf.
        /// </summary>
        private class EncryptedPayload
        {
            public string EncryptedKey { get; set; }
            public string EncryptedIV { get; set; }
            public string Payload { get; set; }
        }
    }
}