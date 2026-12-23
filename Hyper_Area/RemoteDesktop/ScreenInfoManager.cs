using CefSharp.Structs;
using Microsoft.Win32;
using System;
using System.Collections.Generic;
// System.Drawing using'i tam niteleme için gerekli.
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace HyperArea.RemoteDesktop
{
    public sealed class ScreenInfoManager : IDisposable
    {
        public IReadOnlyList<ScreenInfo> Screens => _screens.AsReadOnly();
        private List<ScreenInfo> _screens = new List<ScreenInfo>();
        public event Action ScreensUpdated;

        public ScreenInfoManager()
        {
            UpdateScreens();
            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
        }

        private void OnDisplaySettingsChanged(object sender, EventArgs e) => UpdateScreens();

        private void UpdateScreens()
        {
            var newScreens = new List<ScreenInfo>();
            for (int i = 0; i < Screen.AllScreens.Length; i++)
            {
                var screen = Screen.AllScreens[i];

                // HATA DÜZELTME: 'Point' yerine 'System.Drawing.Point' kullanıldı.
                IntPtr monitorHandle = MonitorFromPoint(screen.Bounds.Location, 2); // MONITOR_DEFAULTTONEAREST
                GetDpiForMonitor(monitorHandle, 0, out uint dpiX, out _); // MDT_EFFECTIVE_DPI

                newScreens.Add(new ScreenInfo
                {
                    Index = i,
                    DeviceName = screen.DeviceName,
                    Width = screen.Bounds.Width,
                    Height = screen.Bounds.Height,
                    Dpi = dpiX,
                    Scaling = dpiX / 96f
                });
            }
            _screens = newScreens;
            ScreensUpdated?.Invoke();
        }

        public void Dispose() => SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;

        // HATA DÜZELTME: 'Point' yerine 'System.Drawing.Point' kullanıldı.
        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromPoint(System.Drawing.Point pt, uint dwFlags);

        [DllImport("Shcore.dll")]
        private static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);
    }
}