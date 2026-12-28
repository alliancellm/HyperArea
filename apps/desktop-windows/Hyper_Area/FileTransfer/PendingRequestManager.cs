// Dosya: PendingRequestManager.cs (Komple Değiştirilecek)

using System;
using System.Collections.Concurrent;
using System.Threading.Tasks;

namespace HyperArea
{
    public class PendingRequestManager
    {
        // DEĞİŞİKLİK 1: Sözlüğün (Dictionary) türü artık bool yerine (string, bool) tuple'ı tutacak.
        private readonly ConcurrentDictionary<string, TaskCompletionSource<(string, bool)>> _pendingRequests =
            new ConcurrentDictionary<string, TaskCompletionSource<(string, bool)>>();

        // DEĞİŞİKLİK 2: Add metodu artık Task<(string, bool)> döndürüyor ve callback almıyor.
        public Task<(string, bool)> Add(string messageId)
        {
            var tcs = new TaskCompletionSource<(string, bool)>();
            _pendingRequests[messageId] = tcs;
            return tcs.Task;
        }

        // DEĞİİKLİK 3: SetResponse metodu artık sonucu (string, bool) tuple'ı olarak ayarlıyor.
        public void SetResponse(string messageId, bool accepted)
        {
            if (_pendingRequests.TryRemove(messageId, out var tcs))
            {
                // Task'ı tamamla ve sonucu olarak hem messageId'yi hem de kabul durumunu ata.
                tcs.SetResult((messageId, accepted));
            }
        }
    }
}