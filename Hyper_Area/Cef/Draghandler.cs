// Dosya: Draghandler.cs (Düzeltilmiş Versiyon)

using CefSharp;
using CefSharp.Enums;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;

namespace HyperArea.CEF
{
    public class Draghandler : IDragHandler
    {
        public bool OnDragEnter(IWebBrowser browserControl, IBrowser browser, IDragData dragData, DragOperationsMask mask)
        {
            if (dragData.IsFile)
            {
                var filePaths = dragData.FilePaths;

                // --- HATA AYIKLAMA KODU (Değiştirilmedi) ---
                Debug.WriteLine("--- DragHandler: Dosyalar Algılandı ---");
                if (filePaths.Any())
                {
                    for (int i = 0; i < filePaths.Count; i++)
                    {
                        Debug.WriteLine($"Yakalanan Dosya {i + 1}: '{filePaths[i]}'");
                    }
                }
                else
                {
                    Debug.WriteLine("dragData.FileNames listesi boş geldi.");
                }
                Debug.WriteLine("--------------------------------------");
                // --- HATA AYIKLAMA KODU SONU ---

                // DÜZELTME:
                // 1. Önceki sürüklemeden kalan (eğer varsa) dosyaları temizle.
                //    Bu, her sürüklemenin yeni bir işlem başlatmasını sağlar.
                while (Main.DroppedFilePaths.TryDequeue(out _)) { }

                // 2. Yeni dosyaları thread-safe olan ConcurrentQueue'ya tek tek ekle.
                foreach (var path in filePaths)
                {
                    Main.DroppedFilePaths.Enqueue(path);
                }
            }
            return false; // Sürüklemeye tarayıcı içinde devam edilmesine izin verme (dosyayı açmaya çalışmasın)
        }

        public void OnDraggableRegionsChanged(IWebBrowser browserControl, IBrowser browser, IFrame frame, IList<DraggableRegion> regions) { }
    }
}