// Dosya: FileTransfer/Handshake.cs (Komple Değiştirilecek)

using HyperArea.NetworkTools;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace HyperArea.FileTransfer
{
    public static class CreateHandshake
    {
        // CreateInsecure metodu artık messageId alıyor
        public static FileTransferRequest CreateInsecure(List<string> filePaths, string senderUsername, string messageId)
        {
            var request = new FileTransferRequest
            {
                // Artık ID oluşturmuyoruz, JS'ten geleni kullanıyoruz.
                MessageId = messageId,
                UserName = senderUsername,
                BufferSize = NetworkConfig.BufferSize, // 64 KB
                Files = filePaths.Select(path => {
                    var info = new FileInfo(path);
                    return new FileMetadata { FileName = info.Name, FileSize = info.Length };
                }).ToList()
            };
            return request;
        }

        // CreateSecure metodu artık messageId alıyor
        public static SecureFileTransferHandshake CreateSecure(List<string> filePaths, string senderUsername, string targetPublicKey, byte[] aesKey, byte[] aesIV, string messageId)
        {
            var request = new FileTransferRequest
            {
                // Artık ID oluşturmuyoruz, JS'ten geleni kullanıyoruz.
                MessageId = messageId,
                UserName = senderUsername,
                BufferSize = NetworkConfig.BufferSize,
                Files = filePaths.Select(path => {
                    var info = new FileInfo(path);
                    return new FileMetadata { FileName = info.Name, FileSize = info.Length };
                }).ToList()
            };

            using (var rsa = new System.Security.Cryptography.RSACryptoServiceProvider())
            {
                rsa.FromXmlString(targetPublicKey);
                return new SecureFileTransferHandshake
                {
                    Request = request,
                    EncryptedAesKey = Convert.ToBase64String(rsa.Encrypt(aesKey, false)),
                    EncryptedAesIV = Convert.ToBase64String(rsa.Encrypt(aesIV, false))
                };
            }
        }
    }
}