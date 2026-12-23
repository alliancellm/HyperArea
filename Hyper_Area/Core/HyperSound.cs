using System;
using System.IO;
using System.Reflection;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

namespace HyperArea.Core
{
    public static class HyperSound
    {
        // ... Diğer kısımlar aynı ...
        public static Assembly ResourceAssembly { get; set; } = Assembly.GetExecutingAssembly();
        public static string ResourceBasePath { get; set; }
        public static event Action<Exception> ErrorOccurred;
        private static IWavePlayer _outputDevice;
        private static MixingSampleProvider _mixer;
        private static Stream _loopingResourceStream;
        private static WaveStream _loopingReader;
        private static LoopStream _loopingStream;
        private static ISampleProvider _loopingSampleProvider;
        public static float Volume { get => _outputDevice?.Volume ?? 1.0f; set { if (_outputDevice != null) { _outputDevice.Volume = Math.Max(0.0f, Math.Min(1.0f, value)); } } }
        public static void Initialize() { if (_outputDevice != null) return; try { _outputDevice = new WaveOutEvent(); _mixer = new MixingSampleProvider(WaveFormat.CreateIeeeFloatWaveFormat(44100, 2)); _mixer.ReadFully = true; _outputDevice.Init(_mixer); _outputDevice.Play(); } catch (Exception ex) { ErrorOccurred?.Invoke(ex); } }
        public static void Play(string soundFileName, bool loop = false) { if (_mixer == null) { ErrorOccurred?.Invoke(new InvalidOperationException("HyperSound başlatılmadı. Önce Initialize() metodunu çağırın.")); return; } try { string fullResourceName = ResourceBasePath + soundFileName; Stream resourceStream = ResourceAssembly.GetManifestResourceStream(fullResourceName); if (resourceStream == null) { throw new FileNotFoundException($"Gömülü kaynak bulunamadı: '{fullResourceName}'."); } if (loop) { PlayLooping(soundFileName, resourceStream); } else { PlayOnce(soundFileName, resourceStream); } } catch (Exception ex) { ErrorOccurred?.Invoke(ex); } }
        public static void Stop() { if (_mixer == null || _loopingSampleProvider == null) return; try { _mixer.RemoveMixerInput(_loopingSampleProvider); _loopingStream?.Dispose(); _loopingReader?.Dispose(); _loopingResourceStream?.Dispose(); _loopingStream = null; _loopingReader = null; _loopingResourceStream = null; _loopingSampleProvider = null; } catch (Exception ex) { ErrorOccurred?.Invoke(ex); } }
        private static void PlayOnce(string fileName, Stream resourceStream) { WaveStream reader = CreateReaderFromStream(fileName, resourceStream); ISampleProvider sampleProvider = reader.ToSampleProvider(); sampleProvider = ConvertToMixerFormat(sampleProvider); _mixer.AddMixerInput(new DisposingSampleProvider(sampleProvider, reader, resourceStream)); }
        private static void PlayLooping(string fileName, Stream resourceStream) { Stop(); _loopingResourceStream = resourceStream; _loopingReader = CreateReaderFromStream(fileName, _loopingResourceStream); _loopingStream = new LoopStream(_loopingReader); ISampleProvider sampleProvider = _loopingStream.ToSampleProvider(); _loopingSampleProvider = ConvertToMixerFormat(sampleProvider); _mixer.AddMixerInput(_loopingSampleProvider); }

        private static WaveStream CreateReaderFromStream(string fileName, Stream stream)
        {
            string extension = Path.GetExtension(fileName).ToLowerInvariant();
            switch (extension)
            {
                case ".mp3":
                    return new Mp3FileReader(stream);
                case ".wav":
                    return new WaveFileReader(stream);
                case ".opus":
                    // Kendi yazdığımız, projeye eklediğimiz okuyucuyu kullanıyoruz.
                    return new OpusWaveStream(stream);
                default:
                    throw new InvalidOperationException("Desteklenmeyen ses formatı: " + extension);
            }
        }

        private static ISampleProvider ConvertToMixerFormat(ISampleProvider sourceProvider) { if (sourceProvider.WaveFormat.SampleRate != _mixer.WaveFormat.SampleRate) { sourceProvider = new WdlResamplingSampleProvider(sourceProvider, _mixer.WaveFormat.SampleRate); } if (sourceProvider.WaveFormat.Channels != _mixer.WaveFormat.Channels && sourceProvider.WaveFormat.Channels == 1) { sourceProvider = new MonoToStereoSampleProvider(sourceProvider); } return sourceProvider; }
        public static void Dispose() { Stop(); _outputDevice?.Dispose(); _outputDevice = null; }
    }

    // --- SENİN KODUNDA ZATEN OLAN YARDIMCI SINIFLAR ---
    // (Bunlarda bir değişiklik yok)
    internal class LoopStream : WaveStream { private readonly WaveStream _sourceStream; public bool EnableLooping { get; set; } = true; public LoopStream(WaveStream sourceStream) { _sourceStream = sourceStream; } public override WaveFormat WaveFormat => _sourceStream.WaveFormat; public override long Length => _sourceStream.Length; public override long Position { get => _sourceStream.Position; set => _sourceStream.Position = value; } public override int Read(byte[] buffer, int offset, int count) { int totalBytesRead = 0; while (totalBytesRead < count) { int bytesRead = _sourceStream.Read(buffer, offset + totalBytesRead, count - totalBytesRead); if (bytesRead == 0) { if (_sourceStream.Position == 0 || !EnableLooping) break; _sourceStream.Position = 0; } totalBytesRead += bytesRead; } return totalBytesRead; } protected override void Dispose(bool disposing) { _sourceStream.Dispose(); base.Dispose(disposing); } }
    internal class DisposingSampleProvider : ISampleProvider, IDisposable { private readonly ISampleProvider _sourceProvider; private readonly IDisposable[] _disposables; private bool _isDisposed; public DisposingSampleProvider(ISampleProvider sourceProvider, params IDisposable[] disposables) { _sourceProvider = sourceProvider; _disposables = disposables; } public WaveFormat WaveFormat => _sourceProvider.WaveFormat; public int Read(float[] buffer, int offset, int count) { if (_isDisposed) return 0; int read = _sourceProvider.Read(buffer, offset, count); if (read == 0) { Dispose(); } return read; } public void Dispose() { if (!_isDisposed) { _isDisposed = true; foreach (var disposable in _disposables) { disposable?.Dispose(); } } } }
}