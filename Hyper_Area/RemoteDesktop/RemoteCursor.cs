using System;

namespace HyperArea.RemoteDesktop
{
    /// <summary>
    /// Uzak bir kullanıcının imleç bilgilerini tutan veri modeli.
    /// </summary>
    public class RemoteCursor
    {
        public string UserId { get; set; }
        public string DisplayName { get; set; }
        public int X { get; set; }
        public int Y { get; set; }
        public DateTime LastUpdate { get; set; }
    }
}