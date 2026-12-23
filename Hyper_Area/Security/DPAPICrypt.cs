using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace HyperArea.Security
{
    public class DPAPICrypt
    {
        // Metni şifreler ve dosyaya yazar
        public static void EncryptToFile(string plainText, string filePath)
        {
            byte[] data = Encoding.UTF8.GetBytes(plainText);
            // DataProtectionScope.CurrentUser: sadece bu kullanıcı erişebilir
            byte[] encrypted = ProtectedData.Protect(data, null, DataProtectionScope.CurrentUser);
            File.WriteAllBytes(filePath, encrypted);
        }

        // Dosyadan şifreli veriyi okuyup çözer
        public static string DecryptFromFile(string filePath)
        {
            byte[] encrypted = File.ReadAllBytes(filePath);
            byte[] decrypted = ProtectedData.Unprotect(encrypted, null, DataProtectionScope.CurrentUser);
            return Encoding.UTF8.GetString(decrypted);
        }
    }
}
