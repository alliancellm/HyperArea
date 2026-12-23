using HyperArea.RemoteDesktop;
using System;
using System.Collections.Generic;

namespace HyperArea.RemoteDesktop
{
    /// <summary>
    /// GhostCursorsUpdated olayı için veri taşıyan olay argümanları sınıfı.
    /// </summary>
    public class CursorUpdateEventArgs : EventArgs
    {
        public IReadOnlyList<RemoteCursor> Cursors { get; }

        public CursorUpdateEventArgs(IReadOnlyList<RemoteCursor> cursors)
        {
            Cursors = cursors;
        }
    }
}