using CefSharp;
using CefSharp.DevTools.DOM;
using CefSharp.WinForms;
using HyperArea.Core;
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace HyperArea
{
    internal static class Program
    {
        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        private const uint WM_SHOWME = 0x8001; // Özel mesaj kodug

        [STAThread]
        static void Main()
        {
            // Logger'ı yapılandır (Dosyaya sadece Uyarı ve Hata seviyesindekileri yaz)
            Logger.Initialize(LogLevel.DEBUG);
            Logger.Info("================ Uygulama Başlatılıyor ================");

            bool isNewInstance;
            using (var mutex = new Mutex(true, "Hyper_Area_MUTEX", out isNewInstance))
            {
                if (!isNewInstance)
                {
                    Logger.Warn("Uygulama zaten çalışıyor. Mevcut pencereye odaklanma isteği gönderiliyor.");
                    IntPtr hWnd = FindWindow(null, "Hyper Area"); // Form'un başlığı
                    if (hWnd != IntPtr.Zero)
                    {
                        Logger.Info($"Mevcut pencere bulundu. Handle: {hWnd}");
                        PostMessage(hWnd, WM_SHOWME, IntPtr.Zero, IntPtr.Zero);
                        Logger.Info("WM_SHOWME mesajı mevcut pencereye gönderildi.");
                    }
                    else
                    {
                        Logger.Error("Uygulama zaten çalışıyor ancak mevcut pencere bulunamadı!");
                    }
                    Logger.Info("Yeni örnek sonlandırılıyor.");
                    return; // Uygulamayı kapat
                }

                // Bu kod bloğu sadece ilk örnek tarafından çalıştırılır
                Logger.Info("Uygulamanın yeni bir örneği başlatılıyor (Mutex alındı).");
                try
                {
                    Logger.Info("CefSharp ayarları yapılandırılıyor...");
                    var settings = new CefSettings
                    {
                        CachePath = Path.Combine(Application.StartupPath, "cefCache"),
                        PersistSessionCookies = true,
                        LogSeverity = LogSeverity.Disable,
                        RootCachePath = Path.Combine(Application.StartupPath, "cefCacheRoot")
                    };

                    // Temel ayarlar
                    settings.CefCommandLineArgs.Add("disable-extensions", "1");
                    settings.CefCommandLineArgs.Add("disable-pdf-extension", "1");
                    settings.CefCommandLineArgs.Add("enable-media-stream", "1");
                    settings.CefCommandLineArgs.Add("allow-running-insecure-content", "1");
                    settings.CefCommandLineArgs.Add("use-fake-ui-for-media-stream", "1");
                    settings.CefCommandLineArgs.Add("autoplay-policy", "no-user-gesture-required");
                    settings.CefCommandLineArgs.Add("enable-usermedia-screen-capture", "1");
                    settings.CefCommandLineArgs.Add("disable-plugins-discovery", "1");



                    //// RAM tasarrufu için (gereksiz özellikleri kapat)
                    //settings.CefCommandLineArgs.Add("enable-low-end-device-mode", "1");
                    //settings.CefCommandLineArgs.Add("disable-background-networking", "1");
                    //settings.CefCommandLineArgs.Add("disable-breakpad", "1");
                    //settings.CefCommandLineArgs.Add("disable-dev-shm-usage", "1");
                    //settings.CefCommandLineArgs.Add("disable-background-timer-throttling", "1");
                    //settings.CefCommandLineArgs.Add("disable-renderer-backgrounding", "1");


                    CefSharpSettings.ConcurrentTaskExecution = true;
                    Logger.Info("Cef.Initialize çağrılıyor...");
                    Cef.Initialize(settings);


                    Logger.Info("Windows Form ayarları yapılıyor ve uygulama çalıştırılıyor...");
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    Application.Run(new Main());


                    Cef.Shutdown();
                }
                catch (Exception ex)
                {
                    Logger.Error(ex, "Uygulama başlatılırken kritik bir hata oluştu.");
                    MessageBox.Show("Uygulama başlatılırken beklenmedik bir hata oluştu. Lütfen logları kontrol edin.", "Kritik Hata", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            }
            Logger.Info("================ Uygulama Sonlandırıldı ================");
        }
    }
}