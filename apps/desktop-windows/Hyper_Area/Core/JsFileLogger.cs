using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace HyperArea.Core
{
    /// <summary>
    /// JavaScript'ten gelen logları günlük olarak ayrı bir dosyaya asenkron şekilde yazan sınıf.
    /// Bu sınıf, CefSharp bridge'i tarafından kullanılmak üzere tasarlanmıştır
    /// </summary>
    public class JsFileLogger : IDisposable
    {
        private readonly System.Collections.Concurrent.ConcurrentQueue<string> _logQueue;
        private readonly string _logFilePath;
        private readonly Task _writerTask;
        private readonly System.Threading.CancellationTokenSource _cts;

        public JsFileLogger()
        {
            _logQueue = new System.Collections.Concurrent.ConcurrentQueue<string>();
            _cts = new System.Threading.CancellationTokenSource();

            // JS logları için ayrı bir klasör ve dosya adı formatı
            string logDir = Path.Combine(Path.Combine(Application.StartupPath, "data"), "Logs");
            Directory.CreateDirectory(logDir);
            _logFilePath = Path.Combine(logDir, $"js-log_{DateTime.Now:yyyy-MM-dd}.txt");

            // Arka planda logları dosyaya yazacak olan görevi başlat
            _writerTask = Task.Run(() => ProcessLogQueueAsync(_cts.Token));

            // İlk logu atarak dosyanın oluştuğunu teyit edelim
            EnqueueLog("info", "JsFileLogger başlatıldı.");
        }

        /// <summary>
        /// JavaScript'ten gelen log mesajını dosyaya yazılmak üzere kuyruğa ekler.
        /// </summary>
        /// <param name="level">Log seviyesi (info, warn, error).</param>
        /// <param name="message">Log mesajı.</param>
        public void EnqueueLog(string level, string message)
        {
            // Mesajı formatla
            string logMessage = $"{DateTime.Now:HH:mm:ss.fff} [{level.ToUpper()}] > {message}";
            _logQueue.Enqueue(logMessage);
        }
        // JsFileLogger.cs dosyanıza bu yeni metodu ekleyin:
        public void EnqueueBatch(string batchMessage)
        {
            if (string.IsNullOrEmpty(batchMessage)) return;

            // Gelen toplu mesajı satırlara ayır ve her birini tek tek kuyruğa ekle.
            var lines = batchMessage.Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
            foreach (var line in lines)
            {
                _logQueue.Enqueue(line);
            }
        }
        private async Task ProcessLogQueueAsync(System.Threading.CancellationToken token)
        {
            const int batchSize = 10;
            var logBatch = new List<string>(batchSize);

            while (!token.IsCancellationRequested)
            {
                if (_logQueue.TryDequeue(out var logItem))
                {
                    logBatch.Add(logItem);
                }

                if (logBatch.Count >= batchSize || (logBatch.Count > 0 && _logQueue.IsEmpty))
                {
                    try
                    {
                        // .NET Framework 4.8 uyumluluğu için StreamWriter kullanılıyor.
                        using (var writer = new StreamWriter(_logFilePath, append: true, Encoding.UTF8))
                        {
                            foreach (var line in logBatch)
                            {
                                await writer.WriteLineAsync(line).ConfigureAwait(false);
                            }
                        }
                        logBatch.Clear();
                    }
                    catch (Exception ex)
                    {
                        Debug.WriteLine($"!!! JS LOG DOSYASINA YAZMA HATASI: {ex.Message}");
                    }
                }

                await Task.Delay(500, token).ConfigureAwait(false);
            }
        }

        /// <summary>
        /// Uygulama kapanırken veya nesne yok edilirken kuyrukta kalan logları dosyaya yazar.
        /// </summary>
        public void FlushRemainingLogs()
        {
            if (!_logQueue.IsEmpty)
            {
                try
                {
                    File.AppendAllLines(_logFilePath, _logQueue.ToArray(), Encoding.UTF8);
                }
                catch (Exception ex)
                {
                    Debug.WriteLine($"!!! JS LOG DOSYASINA FLUSH HATASI: {ex.Message}");
                }
            }
        }

        /// <summary>
        /// Kaynakları temizler ve bekleyen logları dosyaya yazar.
        /// </summary>
        public void Dispose()
        {
            _cts.Cancel(); // Arka plan görevine durma sinyali gönder
            // _writerTask.Wait(1000); // Görevin bitmesini kısa bir süre bekle (isteğe bağlı)
            FlushRemainingLogs();
            _cts.Dispose();
        }
    }
}