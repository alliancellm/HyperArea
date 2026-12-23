// Yeni bir sınıf dosyası oluştur: RemoteInputPacket.cs
namespace HyperArea.RemoteDesktop
{
    /// <summary>
    /// JavaScript'ten gelen girdi verilerini temsil eden Veri Aktarım Nesnesi (DTO).
    /// </summary>
    public class RemoteInputPacket
    {
        // JS'deki 'type' alanı buraya map'lenecek.
        public string Type { get; set; }
        public string UserId { get; set; }
        public string DisplayName { get; set; }
        public int X { get; set; }
        public int Y { get; set; }
        public int Button { get; set; } // JS'den gelen fare butonu (0:sol, 1:orta, 2:sağ)
        public string KeyCode { get; set; } // JS'den gelen klavye kodu (örn: "KeyW", "ShiftLeft")
        public int Delta { get; set; } // Mouse tekerleği için
    }
}