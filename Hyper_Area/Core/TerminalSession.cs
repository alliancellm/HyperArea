using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;       // <-- GEREKLİ using
using System.Threading.Tasks;

namespace HyperArea.Core
{
    public enum SessionType
    {
        LocalProxy,
        RemoteProcess
    }

    public sealed class TerminalSession : IDisposable
    {
        public string SessionId { get; }
        public SessionType Type { get; }
        public Process Process { get; }

        private readonly NamedPipeServerStream _pipeStream;
        private readonly StreamReader _pipeReader;
        private readonly StreamWriter _pipeWriter;

        // YENİ: Yazma işlemlerini sıraya sokacak olan kilit mekanizması
        private readonly SemaphoreSlim _pipeWriteLock = new SemaphoreSlim(1, 1);

        public TerminalSession(Process process)
        {
            SessionId = $"REMOTE_{Guid.NewGuid()}";
            Type = SessionType.RemoteProcess;
            Process = process ?? throw new ArgumentNullException(nameof(process));
        }

        public TerminalSession(Process process, NamedPipeServerStream pipeStream)
        {
            SessionId = $"LOCAL_{Guid.NewGuid()}";
            Type = SessionType.LocalProxy;
            Process = process ?? throw new ArgumentNullException(nameof(process));
            _pipeStream = pipeStream ?? throw new ArgumentNullException(nameof(pipeStream));
            _pipeReader = new StreamReader(_pipeStream, Encoding.UTF8);
            _pipeWriter = new StreamWriter(_pipeStream, Encoding.UTF8);
        }

        /// <summary>
        /// Oturuma bir satır veri/komut yazar. Yarış durumunu engellemek için kilitlenmiştir.
        /// </summary>
        public async Task WriteLineAsync(string data)
        {
            if (Type == SessionType.LocalProxy)
            {
                if (_pipeStream.IsConnected)
                {
                    // Yazma işlemine başlamadan önce kilidi talep et.
                    await _pipeWriteLock.WaitAsync();
                    try
                    {
                        // Artık bu bloğun içinde aynı anda sadece tek bir işlem olabilir.
                        await _pipeWriter.WriteLineAsync(data);
                        await _pipeWriter.FlushAsync();
                    }
                    finally
                    {
                        // İşlem bittiğinde veya hata oluştuğunda kilidi serbest bırak.
                        _pipeWriteLock.Release();
                    }
                    Logger.Info("BASARITYLA FLUSLASNDI");
                }
            }
            else // Sunucu tarafı (cmd.exe'ye yazma)
            {
                if (!Process.HasExited)
                {
                    await Process.StandardInput.WriteLineAsync(data);
                }
            }
        }

        /// <summary>
        /// Lokal proxy oturumundan bir satır komut okur.
        /// </summary>
        public async Task<string> ReadAsync()
        {
            if (Type == SessionType.LocalProxy && _pipeStream.IsConnected)
            {
                return await _pipeReader.ReadLineAsync();
            }
            return null;
        }

        public void Dispose()
        {
            // Kaynakları temizle
            _pipeWriteLock?.Dispose();
            _pipeWriter?.Dispose();
            _pipeReader?.Dispose();
            _pipeStream?.Dispose();

            try
            {
                if (Process != null && !Process.HasExited) Process.Kill();
            }
            catch { /* Zaten kapanmışsa hata verebilir, yoksay. */ }
            Process?.Dispose();
        }
    }
}