using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace HyperArea.Core
{
    /// <summary>
    /// Log seviyeleri. Önem derecesine göre sıralanmıştır (en düşükten en yükseğe).
    /// </summary>
    public enum LogLevel
    {
        DEBUG,  
        INFO,   
        WARN,   
        ERROR  
    }

    

    /// <summary>
    /// Uygulama genelinde loglama işlemlerini yöneten statik sınıf.
    /// Asenkron, toplu ve filtrelenebilir loglama sağlar
    /// </summary>
    public static class Logger
    {
        /// <summary>
        /// Dosyaya yazılacak minimum log seviyesini belirtir.
        /// Bu seviye ve üzerindeki loglar dosyaya kaydedilir.
        /// </summary>
        public static LogLevel MinimumLevelToFile { get; private set; } = LogLevel.DEBUG;

        private static readonly System.Collections.Concurrent.ConcurrentQueue<string> _logQueue = new System.Collections.Concurrent.ConcurrentQueue<string>();
        private static readonly string _logFilePath;
        private const int BatchSize = 20;
        private static readonly Task _writerTask;

        /// <summary>
        /// Logger'ı başlatır ve dosyaya yazılacak minimum log seviyesini ayarlar.
        /// Bu metot, uygulama başlarken (Program.cs içinde) bir kez çağrılmalıdır.
        /// </summary>
        /// <param name="minimumLevelToFile">Dosyaya yazılacak en düşük log seviyesi.</param>
        public static void Initialize(LogLevel minimumLevelToFile)
        {
            MinimumLevelToFile = minimumLevelToFile;
        }

        /// <summary>
        /// Logger sınıfının statik kurucusudur. Sınıf ilk kullanıldığında otomatik olarak çalışır.
        /// Log dosyasının yolunu belirler ve arka plan yazma görevini başlatır.
        /// </summary>
        static Logger()
        {
            try
            {
                string logDir = Path.Combine(Path.Combine(Application.StartupPath, "data"), "Logs");
                Directory.CreateDirectory(logDir);
                _logFilePath = Path.Combine(logDir, $"log_{DateTime.Now:yyyy-MM-dd}.txt");

                _writerTask = Task.Run(() => ProcessLogQueue());
                AppDomain.CurrentDomain.ProcessExit += (s, e) => FlushRemainingLogs();
            }
            catch (Exception ex)
            {
                // Statik constructor'da hata olursa yakalamak çok zordur.
                // En azından debug penceresine yazarak sorunu görünür kılalım.
                Console.WriteLine($"[FATAL LOGGER ERROR] Logger static constructor failed: {ex}");
            }
        }

        /// <summary>
        /// DEBUG seviyesinde bir log mesajı oluşturur.
        /// </summary>
        public static void Debug(string message, [System.Runtime.CompilerServices.CallerMemberName] string callerName = "")
        {
            Log(LogLevel.DEBUG, message, callerName);
        }

        /// <summary>
        /// INFO seviyesinde bir log mesajı oluşturur.
        /// </summary>
        public static void Info(string message, [System.Runtime.CompilerServices.CallerMemberName] string callerName = "")
        {
            Log(LogLevel.INFO, message, callerName);
        }

        /// <summary>
        /// WARN seviyesinde bir log mesajı oluşturur.
        /// </summary>
        public static void Warn(string message, [System.Runtime.CompilerServices.CallerMemberName] string callerName = "")
        {
            Log(LogLevel.WARN, message, callerName);
        }

        /// <summary>
        /// ERROR seviyesinde, bir Exception nesnesi içeren bir log mesajı oluşturur.
        /// </summary>
        public static void Error(Exception ex, string message = "", [System.Runtime.CompilerServices.CallerMemberName] string callerName = "")
        {
            string fullMessage = string.IsNullOrWhiteSpace(message)
                ? ex.ToString()
                : $"{message}\n--- EXCEPTION ---\n{ex}";
            Log(LogLevel.ERROR, fullMessage, callerName);
        }

        /// <summary>
        /// ERROR seviyesinde bir log mesajı oluşturur.
        /// </summary>
        public static void Error(string message, [System.Runtime.CompilerServices.CallerMemberName] string callerName = "")
        {
            Log(LogLevel.ERROR, message, callerName);
        }

        /// <summary>
        /// Tüm log çağrılarının geçtiği merkezi metot.
        /// Logu formatlar, konsola yazar ve seviyesi uygunsa dosyaya yazılmak üzere kuyruğa ekler.
        /// </summary>
        private static void Log(LogLevel level, string message, string callerName)
        {
            string logMessage = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff} [{level}] [{callerName}] > {message}";

            // 1. Her seviyedeki log, konsolda ve debug penceresinde her zaman görünsün.
            Console.ForegroundColor = GetColor(level);
            Console.WriteLine(logMessage);
            Console.ResetColor();

            // 2. FİLTRELEME: Eğer gelen logun seviyesi, ayarlanan minimum seviyeden düşükse, dosyaya yazma.
            if (level < MinimumLevelToFile)
            {
                return;
            }

            // 3. Sadece filtreden geçen logları dosyaya yazılmak üzere kuyruğa ekle.
            _logQueue.Enqueue(logMessage);
        }

        /// <summary>
        /// Arka planda çalışarak log kuyruğundaki mesajları toplu halde dosyaya yazar.
        /// </summary>
        private static async Task ProcessLogQueue()
        {
            var logBatch = new List<string>(BatchSize);
            while (true)
            {
                if (_logQueue.TryDequeue(out var logItem))
                {
                    logBatch.Add(logItem);
                }

                if (logBatch.Count >= BatchSize || (logBatch.Count > 0 && _logQueue.IsEmpty))
                {
                    try
                    {
                        // .NET Framework 4.8 uyumluluğu için StreamWriter kullanılıyor.
                        using (var writer = new StreamWriter(_logFilePath, append: true, Encoding.UTF8))
                        {
                            foreach (var line in logBatch)
                            {
                                await writer.WriteLineAsync(line);
                            }
                        }
                        logBatch.Clear();
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"!!! LOG DOSYASINA YAZMA HATASI: {ex.Message}");
                    }
                }

                await Task.Delay(500); // Kuyruk boşsa bekleme süresi
            }
        }

        /// <summary>
        /// Uygulama kapanırken kuyrukta kalan logları dosyaya yazar.
        /// </summary>
        private static void FlushRemainingLogs()
        {
            if (!_logQueue.IsEmpty)
            {
                try
                {
                    File.AppendAllLines(_logFilePath, _logQueue.ToArray(), Encoding.UTF8);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"!!! UYGULAMA KAPANIRKEN LOG YAZMA HATASI: {ex.Message}");
                }
            }
        }

        /// <summary>
        /// Log seviyesine göre konsol rengini belirler.
        /// </summary>
        private static ConsoleColor GetColor(LogLevel level)
        {
            switch (level)
            {
                case LogLevel.DEBUG: return ConsoleColor.Gray;
                case LogLevel.INFO: return ConsoleColor.White;
                case LogLevel.WARN: return ConsoleColor.Yellow;
                case LogLevel.ERROR: return ConsoleColor.Red;
                default: return ConsoleColor.White;
            }
        }
    }
}