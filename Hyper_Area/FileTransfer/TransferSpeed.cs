using System;
using System.Diagnostics;

namespace HyperArea.FileTransfer
{
    public class TransferSpeedTracker
    {
        private Stopwatch stopwatch;

        private long bytesSinceLastCheck;
        public long TotalBytesTransferred { get; private set; }
        public double CurrentSpeedBytesPerSecond { get; private set; }
        public double CurrentSpeedMBps => CurrentSpeedBytesPerSecond / (1024.0 * 1024.0);

        public TransferSpeedTracker()
        {
            stopwatch = new Stopwatch();
            bytesSinceLastCheck = 0;
            TotalBytesTransferred = 0;
            CurrentSpeedBytesPerSecond = 0;
            stopwatch.Start();
        }

        // Bu metodu her veri gönderiminde çağır
        public void ReportBytesTransferred(int bytesCount)
        {
            TotalBytesTransferred += bytesCount;
            bytesSinceLastCheck += bytesCount;

            if (stopwatch.ElapsedMilliseconds >= 1000)
            {
                CurrentSpeedBytesPerSecond = bytesSinceLastCheck / (stopwatch.ElapsedMilliseconds / 1000.0);
                bytesSinceLastCheck = 0;
                stopwatch.Restart();
            }
        }

        // Yüzde ilerleme hesabı
        public double GetProgressPercent(long totalSize)
        {
            if (totalSize == 0) return 0;
            return (TotalBytesTransferred / (double)totalSize) * 100;
        }
    }
}