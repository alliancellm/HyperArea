using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace HyperArea.RemoteDesktop
{
    /// <summary>
    /// Windows SendInput API'sini kullanarak fare ve klavye girdilerini simüle eden alt seviye bir denetleyici.
    /// Bu sınıf, çoklu monitör ve sanal masaüstü ortamlarında doğru koordinat hesaplamaları yapar.
    /// </summary>
    public sealed class SendInputController
    {
        #region WinAPI Yapıları ve Sabitleri

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT
        {
            public uint type;
            public InputUnion U;
            public static int Size => Marshal.SizeOf(typeof(INPUT)); 
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        private const uint INPUT_MOUSE = 0;
        private const uint INPUT_KEYBOARD = 1;

        private const uint MOUSEEVENTF_MOVE = 0x0001;
        private const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
        private const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;
        private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        private const uint MOUSEEVENTF_WHEEL = 0x0800;

        private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const uint KEYEVENTF_UNICODE = 0x0004;

        private const int SM_XVIRTUALSCREEN = 76;
        private const int SM_YVIRTUALSCREEN = 77;
        private const int SM_CXVIRTUALSCREEN = 78;
        private const int SM_CYVIRTUALSCREEN = 79;

        #endregion

        #region Dll Imports

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll")]
        private static extern int MapVirtualKey(uint uCode, uint uMapType);

        #endregion

        /// <summary>
        /// Fare imlecini sanal masaüstü üzerindeki mutlak piksel koordinatlarına taşır.
        /// Çoklu monitör kurulumlarında doğru çalışır.
        /// </summary>
        /// <param name="x">Sanal masaüstünün solundan piksel cinsinden X koordinatı.</param>
        /// <param name="y">Sanal masaüstünün üstünden piksel cinsinden Y koordinatı.</param>
        public void MoveMouseAbsolute(int x, int y)
        {
            int virtualScreenWidth = GetSystemMetrics(SM_CXVIRTUALSCREEN);
            int virtualScreenHeight = GetSystemMetrics(SM_CYVIRTUALSCREEN);
            int virtualScreenLeft = GetSystemMetrics(SM_XVIRTUALSCREEN);
            int virtualScreenTop = GetSystemMetrics(SM_YVIRTUALSCREEN);

            // Gelen koordinatları SendInput'un beklediği 0-65535 aralığına ölçekle.
            // Sanal ekran 0'dan başlamıyorsa, bunu hesaba kat.
            long absoluteX = ((long)(x - virtualScreenLeft) * 65535 / virtualScreenWidth);
            long absoluteY = ((long)(y - virtualScreenTop) * 65535 / virtualScreenHeight);

            var inputs = new INPUT[1];
            inputs[0] = new INPUT
            {
                type = INPUT_MOUSE,
                U = new InputUnion
                {
                    mi = new MOUSEINPUT
                    {
                        dx = (int)absoluteX,
                        dy = (int)absoluteY,
                        dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
                        mouseData = 0,
                        time = 0,
                        dwExtraInfo = IntPtr.Zero
                    }
                }
            };

            SendInput((uint)inputs.Length, inputs, INPUT.Size);
        }

        /// <summary>
        /// Belirtilen fare butonuna basma (down) olayını simüle eder.
        /// </summary>
        public void MouseDown(MouseButtons button) => SendMouseButton(button, true);

        /// <summary>
        /// Belirtilen fare butonunu bırakma (up) olayını simüle eder.
        /// </summary>
        public void MouseUp(MouseButtons button) => SendMouseButton(button, false);

        /// <summary>
        /// Fare tekerleğini belirtilen miktar kadar kaydırır. Pozitif değer yukarı, negatif aşağı.
        /// </summary>
        /// <param name="amount">Kaydırma miktarı. Genellikle 120'nin katlarıdır.</param>
        public void MouseWheelScroll(int amount)
        {
            INPUT[] inputs = new INPUT[1];
            inputs[0] = new INPUT
            {
                type = INPUT_MOUSE,
                U = new InputUnion
                {
                    mi = new MOUSEINPUT
                    {
                        dx = 0,
                        dy = 0,
                        dwFlags = MOUSEEVENTF_WHEEL,
                        mouseData = (uint)amount,
                        time = 0,
                        dwExtraInfo = IntPtr.Zero
                    }
                }
            };
            SendInput((uint)inputs.Length, inputs, INPUT.Size);
        }

        /// <summary>
        /// Belirtilen sanal tuş koduna sahip klavye tuşuna basma (down) olayını simüle eder.
        /// </summary>
        public void KeyDown(Keys key) => SendKeyboardInput((ushort)key, false);

        /// <summary>
        /// Belirtilen sanal tuş koduna sahip klavye tuşunu bırakma (up) olayını simüle eder.
        /// </summary>
        public void KeyUp(Keys key) => SendKeyboardInput((ushort)key, true);

        /// <summary>
        /// Bir metin dizesini Unicode karakterler olarak simüle eder. Bu, farklı klavye düzenlerinde bile doğru çalışır.
        /// </summary>
        /// <param name="text">Gönderilecek metin.</param>
        public void SendText(string text)
        {
            if (string.IsNullOrEmpty(text)) return;

            var inputs = new List<INPUT>();
            foreach (char c in text)
            {
                inputs.Add(new INPUT
                {
                    type = INPUT_KEYBOARD,
                    U = new InputUnion { ki = new KEYBDINPUT { wVk = 0, wScan = c, dwFlags = KEYEVENTF_UNICODE, time = 0, dwExtraInfo = IntPtr.Zero } }
                });

                inputs.Add(new INPUT
                {
                    type = INPUT_KEYBOARD,
                    U = new InputUnion { ki = new KEYBDINPUT { wVk = 0, wScan = c, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, time = 0, dwExtraInfo = IntPtr.Zero } }
                });
            }
            SendInput((uint)inputs.Count, inputs.ToArray(), INPUT.Size);
        }

        /// <summary>
        /// Bağlantı kopması gibi durumlarda basılı kalabilecek tüm fare ve klavye tuşlarını bırakır.
        /// </summary>
        public void ReleaseAllInput()
        {
            MouseUp(MouseButtons.Left);
            MouseUp(MouseButtons.Right);
            MouseUp(MouseButtons.Middle);

            ushort[] keysToRelease = {
                (ushort)Keys.LShiftKey, (ushort)Keys.RShiftKey,
                (ushort)Keys.LControlKey, (ushort)Keys.RControlKey,
                (ushort)Keys.LMenu, (ushort)Keys.RMenu,
                (ushort)Keys.LWin, (ushort)Keys.RWin
            };

            foreach (var key in keysToRelease)
            {
                KeyUp((Keys)key);
            }
        }

        private void SendMouseButton(MouseButtons button, bool isDown)
        {
            uint flag = 0;
            switch (button)
            {
                case MouseButtons.Left: flag = isDown ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP; break;
                case MouseButtons.Right: flag = isDown ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP; break;
                case MouseButtons.Middle: flag = isDown ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP; break;
                default: return;
            }

            INPUT[] inputs = new INPUT[1];
            inputs[0] = new INPUT
            {
                type = INPUT_MOUSE,
                U = new InputUnion { mi = new MOUSEINPUT { dwFlags = flag } }
            };
            SendInput((uint)inputs.Length, inputs, INPUT.Size);
        }
        ///// <summary>
        ///// Bir metin dizesini Unicode karakterler olarak simüle eder. 
        ///// Bu, farklı klavye düzenlerinde bile doğru karakterin yazılmasını sağlar.
        ///// </summary>
        //public void SendText(string text)
        //{
        //    if (string.IsNullOrEmpty(text)) return;

        //    var inputs = new List<INPUT>();
        //    foreach (char c in text)
        //    {
        //        inputs.Add(new INPUT
        //        {
        //            type = INPUT_KEYBOARD,
        //            U = new InputUnion { ki = new KEYBDINPUT { wVk = 0, wScan = c, dwFlags = KEYEVENTF_UNICODE } }
        //        });

        //        inputs.Add(new INPUT
        //        {
        //            type = INPUT_KEYBOARD,
        //            U = new InputUnion { ki = new KEYBDINPUT { wVk = 0, wScan = c, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP } }
        //        });
        //    }
        //    SendInput((uint)inputs.Count, inputs.ToArray(), INPUT.Size);
        //}
        private void SendKeyboardInput(ushort keyCode, bool keyUp)
        {
            INPUT[] inputs = new INPUT[1];
            inputs[0] = new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion
                {
                    ki = new KEYBDINPUT
                    {
                        wVk = keyCode,
                        wScan = (ushort)MapVirtualKey(keyCode, 0),
                        dwFlags = keyUp ? KEYEVENTF_KEYUP : 0,
                        time = 0,
                        dwExtraInfo = IntPtr.Zero
                    }
                }
            };
            SendInput((uint)inputs.Length, inputs, INPUT.Size);
        }
    }
}