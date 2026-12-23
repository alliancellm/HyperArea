// Dosya: FileTransfer/SecureFileTransferHandshake.cs (Güncellenmiş Hali)

namespace HyperArea.FileTransfer
{
    public class SecureFileTransferHandshake
    {
        // Bu özelliğin tipi artık yeni, liste tabanlı modelimiz.
        public FileTransferRequest Request { get; set; }
        public string EncryptedAesKey { get; set; }
        public string EncryptedAesIV { get; set; }
    }


}