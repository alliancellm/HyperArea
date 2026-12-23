using HyperArea.Core; // Logger sınıfımızı ekliyoruz
using System;
using System.IO;

namespace HyperArea.CEF
{
    internal static class HyperUIEmbedHtml
    {
        public static string Load(string htmlName)
        {
            return LoadEmbeddedHtml($"HyperArea.HyperUI.Output.{htmlName}_embed.html");
        }

        private static string LoadEmbeddedHtml(string resourceName)
        {
            Logger.Info($"Gömülü HTML kaynağı yükleniyor: {resourceName}");
            try
            {
                var assembly = typeof(Main).Assembly;
                using (var stream = assembly.GetManifestResourceStream(resourceName))
                {
                    if (stream == null)
                    {
                        Logger.Error($"Gömülü kaynak bulunamadı: {resourceName}. Projenin 'Embedded Resource' olarak ayarlandığından emin olun.");
                        return $"<h1>Kaynak Bulunamadı</h1><p>'{resourceName}' adlı gömülü kaynak bulunamadı.</p>";
                    }

                    using (var reader = new StreamReader(stream))
                    {
                        string html = reader.ReadToEnd();
                        Logger.Info($"Gömülü HTML başarıyla okundu ({html.Length} karakter).");
                        return html;
                    }
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"Gömülü HTML kaynağı okunurken beklenmedik bir hata oluştu: {resourceName}");
                return $"<h1>Hata</h1><p>Kaynak okunurken bir hata oluştu: {ex.Message}</p>";
            }
        }
    }
}