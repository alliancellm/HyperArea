// YENİ DOSYA: RemoteControlJsBridge.cs
// LÜTFEN BU DOSYANIN İÇERİĞİNİ AŞAĞIDAKİYLE TAMAMEN DEĞİŞTİRİN.

using HyperArea.Core;
using System;
using System.Threading.Tasks;

namespace HyperArea
{
    public class RemoteControlJsBridge
    {
       // private readonly FormDesk _ownerForm;

        //public RemoteControlJsBridge(FormDesk ownerForm)
        //{
        //    _ownerForm = ownerForm ?? throw new ArgumentNullException(nameof(ownerForm));
        //}
        public RemoteControlJsBridge()
        {
          
        }

        // JS'in hazır olduğunu bildirdiği metot. Şimdilik sadece loglama yapıyor.
        public void CefReady()
        {
            Logger.Info("[Bridge] FormDesk içindeki JS, C# köprüsünün hazır olduğunu bildirdi.");
        }

        // JS'ten gelen WebRTC sinyallerini (answer, candidate) FormDesk'e iletir.
        public async Task SendSignal(string rtcJsonData)
        {
           // await _ownerForm.SendSignalToServer(rtcJsonData);
        }   

        // JS'ten gelen fare/klavye komutlarını FormDesk'e iletir.
        public async Task SendInputCommand(string commandType, string jsonData)
        {
           // await _ownerForm.SendInputCommandToServer(commandType, jsonData);
        }
    }
}