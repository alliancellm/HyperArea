using System.Collections.Generic;
using System.Windows.Forms;

namespace HyperArea.RemoteDesktop
{
    public static class KeyCodeMapper
    {
        private static readonly Dictionary<string, Keys> _keyMap = new Dictionary<string, Keys>
        {
            {"Backspace", Keys.Back}, {"Tab", Keys.Tab}, {"Enter", Keys.Enter},
            {"ShiftLeft", Keys.LShiftKey}, {"ShiftRight", Keys.RShiftKey},
            {"ControlLeft", Keys.LControlKey}, {"ControlRight", Keys.RControlKey},
            {"AltLeft", Keys.LMenu}, {"AltRight", Keys.RMenu},
            {"Pause", Keys.Pause}, {"CapsLock", Keys.CapsLock}, {"Escape", Keys.Escape},
            {"PageUp", Keys.PageUp}, {"PageDown", Keys.PageDown}, {"End", Keys.End},
            {"Home", Keys.Home}, {"ArrowLeft", Keys.Left}, {"ArrowUp", Keys.Up},
            {"ArrowRight", Keys.Right}, {"ArrowDown", Keys.Down}, {"PrintScreen", Keys.PrintScreen},
            {"Insert", Keys.Insert}, {"Delete", Keys.Delete}, {"MetaLeft", Keys.LWin}, {"MetaRight", Keys.RWin},
            {"ContextMenu", Keys.Apps}, {"F1", Keys.F1}, {"F2", Keys.F2}, {"F3", Keys.F3}, {"F4", Keys.F4},
            {"F5", Keys.F5}, {"F6", Keys.F6}, {"F7", Keys.F7}, {"F8", Keys.F8}, {"F9", Keys.F9},
            {"F10", Keys.F10}, {"F11", Keys.F11}, {"F12", Keys.F12}, {"NumLock", Keys.NumLock},
            {"ScrollLock", Keys.Scroll}
            // Karakter üreten tuşları (KeyA, Digit1 vb.) buraya eklemiyoruz,
            // çünkü onlar 'sendText' ile gönderilecek. Bu liste sadece fonksiyonel tuşlar içindir.
        };

        public static bool TryConvert(string jsKeyCode, out Keys resultKey)
        {
            return _keyMap.TryGetValue(jsKeyCode, out resultKey);
        }
    }
}