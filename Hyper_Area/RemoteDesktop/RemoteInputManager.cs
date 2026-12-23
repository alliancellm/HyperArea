using HyperArea.RemoteDesktop;
using System;
using System.Collections.Generic;
// System.Drawing using'i tam niteleme için gerekli.
using System.Drawing;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

namespace HyperArea.RemoteDesktop
{
    public sealed class RemoteInputManager : IDisposable
    {
        private readonly SendInputController _inputController;
        private readonly MouseHook _localMouseHook;
        private readonly System.Timers.Timer _ghostTimer;
        private readonly SynchronizationContext _syncContext;
        private readonly Dictionary<string, RemoteCursor> _remoteCursors = new Dictionary<string, RemoteCursor>();
        private readonly object _lock = new object();
        private bool _isRemoteControlActive = false;
        private string _activeUserId = null;

        // HATA DÜZELTME: Artık bu sınıf kendi dosyasında olduğu için tanınacak.
        public event EventHandler<CursorUpdateEventArgs> GhostCursorsUpdated;

        public RemoteInputManager()
        {
            _inputController = new SendInputController();
            _syncContext = SynchronizationContext.Current ?? throw new InvalidOperationException("RemoteInputManager must be created on a UI thread!");
            _localMouseHook = new MouseHook();
            _localMouseHook.LocalMouseMove += () => { _isRemoteControlActive = false; };
            _ghostTimer = new System.Timers.Timer(5000) { AutoReset = true };
            _ghostTimer.Elapsed += CheckGhostTimeouts;
            _ghostTimer.Start();
        }

        // HATA DÜZELTME: 'Point' yerine 'System.Drawing.Point' kullanıldı.
        public void UpdateCursorPosition(string userId, string displayName, System.Drawing.Point position)
        {
            lock (_lock)
            {
                if (!_remoteCursors.ContainsKey(userId))
                {
                    _remoteCursors[userId] = new RemoteCursor { UserId = userId, DisplayName = displayName };
                    // Yeni kullanıcı katıldığında UI'ı güncelle
                    TriggerGhostUpdate();
                }
                var cursor = _remoteCursors[userId];
                cursor.X = position.X;
                cursor.Y = position.Y;
                cursor.LastUpdate = DateTime.UtcNow;
            }
            if (_isRemoteControlActive && _activeUserId == userId)
            {
                _inputController.MoveMouseAbsolute(position.X, position.Y);
            }
        }
        public void ProcessMouseMove(string userId, int x, int y)
        {
            // Önce kullanıcının imleç pozisyonunu güncelle
            lock (_lock)
            {
                if (!_remoteCursors.ContainsKey(userId))
                {
                    _remoteCursors[userId] = new RemoteCursor { UserId = userId, DisplayName = "Remote" };
                }
                var cursor = _remoteCursors[userId];
                cursor.X = x;
                cursor.Y = y;
                cursor.LastUpdate = DateTime.UtcNow;
            }

            // Eğer bu kullanıcı aktif kontrol sahibi ise, gerçek fareyi hareket ettir.
            if (_isRemoteControlActive && _activeUserId == userId)
            {
                _inputController.MoveMouseAbsolute(x, y);
            }
        }
        public void ProcessMouseDown(string userId, MouseButtons button) { TakeControl(userId); _inputController.MouseDown(button); }
        public void ProcessMouseUp(string userId, MouseButtons button) { TakeControl(userId); _inputController.MouseUp(button); }
        public void ProcessKeyDown(string userId, Keys key) { TakeControl(userId); _inputController.KeyDown(key); }
        public void ProcessKeyUp(string userId, Keys key) { TakeControl(userId); _inputController.KeyUp(key); }
        public void ProcessMouseWheel(string userId, int delta) { TakeControl(userId); _inputController.MouseWheelScroll(delta); }

        private void TakeControl(string userId)
        {
            _isRemoteControlActive = true;
            _activeUserId = userId;
            lock (_lock)
            {
                if (_remoteCursors.TryGetValue(userId, out var cursor))
                    _inputController.MoveMouseAbsolute(cursor.X, cursor.Y);
            }
        }

        private void CheckGhostTimeouts(object s, System.Timers.ElapsedEventArgs e)
        {
            bool changed = false;
            lock (_lock)
            {
                var expiredKeys = _remoteCursors.Where(kv => (DateTime.UtcNow - kv.Value.LastUpdate).TotalMilliseconds > 5000).Select(kv => kv.Key).ToList();
                if (expiredKeys.Any())
                {
                    changed = true;
                    foreach (var key in expiredKeys) _remoteCursors.Remove(key);
                    if (expiredKeys.Contains(_activeUserId)) _isRemoteControlActive = false;
                }
            }
            if (changed) TriggerGhostUpdate();
        }

        private void TriggerGhostUpdate()
        {
            List<RemoteCursor> ghosts;
            lock (_lock) { ghosts = new List<RemoteCursor>(_remoteCursors.Values); }
            _syncContext.Post(_ => GhostCursorsUpdated?.Invoke(this, new CursorUpdateEventArgs(ghosts.AsReadOnly())), null);
        }

        public void Dispose()
        {
            _ghostTimer.Stop();
            _ghostTimer.Dispose();
            _localMouseHook.Dispose();
            _inputController.ReleaseAllInput();
        }
    }
}