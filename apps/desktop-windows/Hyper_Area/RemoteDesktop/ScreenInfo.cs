// Dosya Adı: ScreenInfo.cs
// Namespace: HyperArea.RemoteDesktop (senin belirttiğin gibi)

namespace HyperArea.RemoteDesktop
{
    /// <summary>
    /// Tek bir ekranın (monitörün) çözünürlük, DPI ve ölçekleme gibi
    /// teknik bilgilerini tutan veri sınıfı.
    /// </summary>
    public class ScreenInfo
    {
        public int Index { get; set; }

        public string DeviceName { get; set; }

        public int Width { get; set; }

        public int Height { get; set; }

        public float Dpi { get; set; }

        public float Scaling { get; set; }
    }
}