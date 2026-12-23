using HyperArea.CEF;
using HyperArea.Core;
using System;
using System.Threading.Tasks;

namespace HyperArea
{
    /// <summary>
    /// FormCall penceresi ile JavaScript arasındaki iletişimi yöneten aracı sınıf.
    /// Bu sınıf Form'dan türemediği için CefSharp ile uyumludur.
    /// </summary>
    public class CallBridge : ICommandProcessor
    {
        private readonly FormCall _ownerForm;

        public CallBridge(FormCall ownerForm)
        {
            _ownerForm = ownerForm;
        }

        /// <summary>
        /// JavaScript'ten gelen tüm komutları yakalar ve ilgili FormCall metoduna yönlendirir.
        /// </summary>
        public async Task processCommand(string command, string arg, string arg2, string arg3)
        {
            // Komutları ana UI thread'inde işlemek her zaman daha güvenlidir.
            if (_ownerForm.InvokeRequired)
            {
                _ownerForm.Invoke(new Action(async () => await processCommand(command, arg, arg2, arg3)));
                return;
            }

            switch (command)
            {
                case "sendRtcData":
                    // arg: targetUID, arg2: rtcJsonDataddwdwdww
                    _ownerForm.SendSignalToRemote(arg, arg2);
                    break;

                case "hangUp":
                    _ownerForm.HangUp(); // Formu kapatması için FormCall'daki metodu çağır
                    break;

                default:
                    Logger.Warn($"CallBridge içinde bilinmeyen komut: {command}");
                    break;
            }
            await Task.CompletedTask;
        }
    }
}