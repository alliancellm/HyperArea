using CefSharp;
using System.Threading.Tasks;

namespace HyperArea.CEF
{
    public class CustomRequestHandler : IPermissionHandler
    {
        public void OnDismissPermissionPrompt(IWebBrowser chromiumWebBrowser, IBrowser browser, ulong promptId, PermissionRequestResult result)
        {

        }

        public bool OnShowPermissionPrompt(IWebBrowser chromiumWebBrowser, IBrowser browser, ulong promptId, string requestingOrigin, PermissionRequestType requestedPermissions, IPermissionPromptCallback callback)
        {
            // Otomatik kabul et (dilersen log yazabilirsin)
            Task.Run(() =>
            {
                using (callback)
                {
                    // Tüm istenen izinleri doğrudan kabul et
                    callback.Continue(PermissionRequestResult.Accept);
                }
            });
            return true;
        }

        public bool OnRequestMediaAccessPermission(IWebBrowser chromiumWebBrowser, IBrowser browser, IFrame frame, string requestingOrigin, MediaAccessPermissionType requestedPermissions, IMediaAccessCallback callback)
        {
            // İzin vermek için async iş yapılmalı
            Task.Run(() =>
            {
                using (callback)
                {
                    // Tüm istenen izinleri doğrudan kabul et

                    var allow = MediaAccessPermissionType.AudioCapture | MediaAccessPermissionType.VideoCapture;
                    callback.Continue(allow);
                }
            });

            return true;
        }

  

    }
}
