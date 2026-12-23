using System;
using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using HyperArea.Core;
using HyperArea.NetworkTools; // Logger sınıfımızı ekliyoruz

namespace HyperArea.Security
{
    public class SecureMessenger
    {
        private RSACryptoServiceProvider rsa;

        /// <summary>
        /// SecureMessenger sınıfının yeni bir örneğini başlatır.
        /// Kendi özel anahtarını kullanarak gelen mesajların şifresini çözmek için kullanılır.
        /// </summary>
        /// <param name="ownPrivateKeyXml">Bu uygulamanın kendi RSA özel anahtarı XML formatında.</param>
        public SecureMessenger(string ownPrivateKeyXml)
        {
            if (string.IsNullOrWhiteSpace(ownPrivateKeyXml))
            {
                throw new ArgumentNullException(nameof(ownPrivateKeyXml), "Kendi özel anahtarınız boş olamaz.");
            }
            rsa = new RSACryptoServiceProvider(2048);
            LoadPrivateKey(ownPrivateKeyXml);
            Logger.Info("SecureMessenger örneği oluşturuldu ve özel anahtar yüklendi.");
        }

        // Bu metot, başka bir kullanıcının public key'ini geçici olarak yüklemek için kullanılır.
        // Kendi private key'imizi etkilemez.
        public void LoadPublicKey(string xml)
        {
            try
            {
                rsa.FromXmlString(xml);
                Logger.Info("Geçici bir genel anahtar başarıyla yüklendi.");
            }
            catch (Exception ex)
            {
                // Hata burada fırlatıldığı için, loglamanın bu metodu çağıran yerde yapılması daha doğrudur.
                throw new InvalidOperationException("Genel anahtar yüklenemedi.", ex);
            }
        }

        // Bu metot, kendi private key'imizi yüklemek için kullanılır.
        public void LoadPrivateKey(string xml)
        {
            try
            {
                rsa.FromXmlString(xml);
                Logger.Info("Yeni bir özel anahtar başarıyla yüklendi.");
            }
            catch (Exception ex)
            {
                throw new InvalidOperationException("Özel anahtar yüklenemedi.", ex);
            }
        }

        /// <summary>
        /// Mesajı AES ile şifreler ve AES anahtarını alıcının RSA genel anahtarıyla şifreler.
        /// </summary>
        /// <param name="sender">Mesajı gönderen kullanıcının adı.</param>
        /// <param name="message">Şifrelenecek düz metin mesajı.</param>
        /// <param name="receiverPublicKeyXml">Alıcının RSA genel anahtarı XML formatında.</param>
        /// <returns>Şifrelenmiş mesaj paketini içeren JSON dizesi veya hata durumunda null.</returns>
        public string EncryptMessage(string sender, string message, string receiverPublicKeyXml)
        {
            Logger.Info($"Mesaj şifreleme işlemi başlatıldı. Gönderen: {DeviceInfoList.GetUserNameByUID(Encoding.UTF8.GetString(Convert.FromBase64String(sender)))}");
            try
            {
                if (string.IsNullOrWhiteSpace(sender) || string.IsNullOrWhiteSpace(message))
                    throw new ArgumentException("Gönderen ve mesaj boş olamaz.");

                if (string.IsNullOrWhiteSpace(receiverPublicKeyXml))
                    throw new ArgumentException("Alıcının genel anahtarı boş olamaz.");

                var messageContent = new MessageContent
                {
                    Sender = sender,
                    Timestamp = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fffZ", System.Globalization.CultureInfo.InvariantCulture),
                    Message = message
                };

                string jsonMessageBody = JsonSerializer.Serialize(messageContent);
                string encryptedMessage, encryptedKey, encryptedIV;

                AESKeyHelper aesHelper = new AESKeyHelper();

                using (var tempRsa = new RSACryptoServiceProvider())
                {
                    tempRsa.FromXmlString(receiverPublicKeyXml);
                    encryptedKey = Convert.ToBase64String(tempRsa.Encrypt(aesHelper.GetKey(), true));
                    encryptedIV = Convert.ToBase64String(tempRsa.Encrypt(aesHelper.GetIV(), true));
                }

                var plainBytes = Encoding.UTF8.GetBytes(jsonMessageBody);
                var encryptedBytes = aesHelper.Encrypt(plainBytes);
                encryptedMessage = Convert.ToBase64String(encryptedBytes);

                var packet = new SecurePacket
                {
                    EncryptedKey = encryptedKey,
                    EncryptedIV = encryptedIV,
                    EncryptedMessage = encryptedMessage
                };

                Logger.Info("Mesaj başarıyla şifrelendi ve paketlendi.");
                return JsonSerializer.Serialize(packet);
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Mesaj şifrelenirken bir hata oluştu");
                return null;
            }
        }

        /// <summary>
        /// Gelen şifreli mesaj paketinin şifresini çözer.
        /// </summary>
        /// <param name="jsonMessage">Şifreli mesaj paketini içeren JSON dizesi.</param>
        /// <param name="sender">Çözülen mesajın göndereni.</param>
        /// <param name="timestamp">Çözülen mesajın zaman damgası.</param>
        /// <param name="message">Çözülen düz metin mesajı.</param>
        /// <returns>Şifre çözme işleminin başarılı olup olmadığını gösteren bool değer.</returns>
        public bool DecryptMessage(string jsonMessage, out string sender, out DateTime timestamp, out string message)
        {
            sender = "";
            timestamp = DateTime.MinValue;
            message = "";

            Logger.Info("Gelen bir mesajın şifresini çözme işlemi başlatıldı.");
            try
            {
                if (rsa == null || rsa.PublicOnly)
                    throw new InvalidOperationException("Özel anahtar yüklenmemiş veya geçersiz.");

                if (string.IsNullOrWhiteSpace(jsonMessage))
                    throw new ArgumentException("Mesaj boş olamaz.");

                var packet = JsonSerializer.Deserialize<SecurePacket>(jsonMessage, new JsonSerializerOptions
                {
                    PropertyNameCaseInsensitive = true,
                    AllowTrailingCommas = true
                });

                if (packet == null || string.IsNullOrWhiteSpace(packet.EncryptedMessage))
                    throw new JsonException("Mesaj paketi geçersiz.");

                byte[] key = rsa.Decrypt(Convert.FromBase64String(packet.EncryptedKey), true);
                byte[] iv = rsa.Decrypt(Convert.FromBase64String(packet.EncryptedIV), true);

                AESKeyHelper aesHelper = new AESKeyHelper(key, iv);

                byte[] cipherBytes = Convert.FromBase64String(packet.EncryptedMessage);
                byte[] decryptedBytes = aesHelper.Decrypt(cipherBytes);
                string decryptedJson = Encoding.UTF8.GetString(decryptedBytes);

                var msgContent = JsonSerializer.Deserialize<MessageContent>(decryptedJson, new JsonSerializerOptions
                {
                    PropertyNameCaseInsensitive = true,
                    AllowTrailingCommas = true
                });

                if (msgContent == null)
                    throw new JsonException("Mesaj içeriği çözülemedi.");

                sender = msgContent.Sender;
                message = msgContent.Message;

                // timestamp'ı string olarak alıp parse ediyoruz
                timestamp = DateTime.Parse(msgContent.Timestamp, null, System.Globalization.DateTimeStyles.RoundtripKind);

                Logger.Info($"Mesajın şifresi başarıyla çözüldü. Gönderen: {Encoding.UTF8.GetString(Convert.FromBase64String(sender))}");
                return true;
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Mesaj şifresi çözülürken bir hata oluştu");
                return false;
            }
        }

        private class SecurePacket
        {
            public string EncryptedKey { get; set; }
            public string EncryptedIV { get; set; }
            public string EncryptedMessage { get; set; }
        }

        public class MessageContent
        {
            public string Sender { get; set; }
            public string Message { get; set; }

            // Önce string alıyoruz
            public string Timestamp { get; set; }
        }

    }
}