using HyperArea.Core;
using HyperArea.Tcp;
using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO.Pipes;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace HyperArea.Core
{
    public sealed class ConsoleManager : IDisposable
    {
        private readonly ConcurrentDictionary<string, TerminalSession> _sessions = new ConcurrentDictionary<string, TerminalSession>();
        public event Action<string, string> MessageReceived;
        public event Action<string> SessionClosed;
        private const string MAGIC_PROMPT_COMMAND = "echo [PROMPT_DIR=%cd%]";

        /// <summary>
        /// İSTEMCİ TARAFI: HyperTerminal.exe'yi başlatır.
        /// </summary>
        public async Task<TerminalSession> CreateProxySessionForClientAsync(string consoleExePath)
        {
            string pipeName = $"hyper_pipe_{Guid.NewGuid()}";
            var process = new Process
            {
                StartInfo = new ProcessStartInfo(consoleExePath, $"--client {pipeName}")
                {
                    // Windows'un konsolu doğru şekilde oluşturmasını sağlıyoruz.
                    UseShellExecute = true,
                    CreateNoWindow = false
                },
                EnableRaisingEvents = true
            };

            // UseShellExecute=true olduğu için hata akışını yönlendiremeyiz.
            // Bu yüzden ilgili tüm kodları kaldırıyoruz.

            var pipeServer = new NamedPipeServerStream(pipeName, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);

            using (var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10)))
            {
                try
                {
                    process.Start();

                    // Hata akışıyla ilgili satırlar kaldırıldı.

                    await pipeServer.WaitForConnectionAsync(cts.Token);
                }
                catch (Exception ex)
                {
                    try { if (process != null && !process.HasExited) process.Kill(); } catch { }
                    pipeServer.Dispose();
                    process?.Dispose();
                    Logger.Error(ex, "CreateProxySessionForClientAsync başarısız oldu.");
                    throw;
                }
            }

            var session = new TerminalSession(process, pipeServer);
            _sessions[session.SessionId] = session;
            process.Exited += (s, e) => CloseSession(session.SessionId);

            _ = Task.Run(() => ListenToPipeProxyAsync(session));
            return session;
        }


        public TerminalSession CreateProcessSessionForServer()
        {
            var process = new Process
            {
                StartInfo = new ProcessStartInfo("cmd.exe")
                {
                    RedirectStandardInput = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    StandardErrorEncoding = Encoding.GetEncoding(857),
                    StandardOutputEncoding = Encoding.GetEncoding(857),
                    
                },
                EnableRaisingEvents = true
            };

            var session = new TerminalSession(process);
            _sessions[session.SessionId] = session;

            process.OutputDataReceived += (s, e) => {
                if (string.IsNullOrEmpty(e.Data)) return;

                if (e.Data.StartsWith("[PROMPT_DIR=") && e.Data.EndsWith("]"))
                {
                    string path = e.Data.Substring(12, e.Data.Length - 13);
                    var payload = new TerminalEventPayload { Type = "Prompt", Data = path };
                    MessageReceived?.Invoke(session.SessionId,  JsonSerializer.Serialize(payload));
                }
                else if(!e.Data.EndsWith(MAGIC_PROMPT_COMMAND) && !e.Data.EndsWith("@echo off"))
                {
                    var payload = new TerminalEventPayload { Type = "Output", Data = e.Data + "\n" };
                    MessageReceived?.Invoke(session.SessionId,  JsonSerializer.Serialize(payload));
                }
            };
            process.ErrorDataReceived += (s, e) => {
                if (!string.IsNullOrEmpty(e.Data))
                {
                    var payload = new TerminalEventPayload { Type = "Error", Data = e.Data + "\n" };
                    MessageReceived?.Invoke(session.SessionId,  JsonSerializer.Serialize(payload));
                }
            };
            process.Exited += (s, e) => CloseSession(session.SessionId);

            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();

            process.StandardInput.WriteLine("@echo off");

            process.StandardInput.WriteLine(MAGIC_PROMPT_COMMAND);

            return session;
        }
        private async Task ListenToPipeProxyAsync(TerminalSession session)
        {
            try
            {
                while (true)
                {
                    string message = await session.ReadAsync();
                    if (message == null) break;
                    MessageReceived?.Invoke(session.SessionId, message);
                }
            }
            catch (Exception ex)
            {
                Logger.Error(ex, $"Pipe dinleme hatası [{session.SessionId}]");
            }
            finally
            {
                CloseSession(session.SessionId);
            }
        }

        /// <summary>
        /// İSTEMCİ ROLÜ: Gelen veriyi lokal proxy terminaline (HypderTerminal.dexe) gönderir.
        /// </summary>
        public async Task SendToProxyClientAsync(string sessionId, string data)
        {
            if (_sessions.TryGetValue(sessionId, out var session) && session.Type == SessionType.LocalProxy)
            {
                await session.WriteLineAsync(data);
            }
        }

        /// <summary>
        /// SUNUCU ROLÜ: Gelen komutu uzak cmd.exe sürecine gönderir.
        /// </summary>
        public async Task SendToRemoteProcessAsync(string sessionId, string data)
        {
            if (_sessions.TryGetValue(sessionId, out var session) && session.Type == SessionType.RemoteProcess)
            {
                if (!session.Process.HasExited)
                {
                    await session.Process.StandardInput.WriteLineAsync(data);
                    await session.Process.StandardInput.WriteLineAsync(MAGIC_PROMPT_COMMAND);
                }
            }
        }

        public TerminalSession GetSession(string sessionId)
        {
            _sessions.TryGetValue(sessionId, out var session);
            return session;
        }

        public void CloseSession(string sessionId)
        {
            if (_sessions.TryRemove(sessionId, out var session))
            {
                SessionClosed?.Invoke(sessionId);
                session.Dispose();
            }
        }

        public void Dispose()
        {
            foreach (var sessionId in _sessions.Keys.ToList())
            {
                CloseSession(sessionId);
            }
        }
    }
}