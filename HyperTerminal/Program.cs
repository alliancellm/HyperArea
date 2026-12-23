using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using HyperTerminal;
using Newtonsoft.Json;

public class TerminalEventPayload
{
    [JsonProperty("type")]
    public string Type { get; set; }

    [JsonProperty("data")]
    public string Data { get; set; }
}


public class TerminalState
{
    public bool IsFirstOutputLine { get; set; } = true;
}

class Program
{
    static async Task Main(string[] args)
    {
        try
        {
            Console.OutputEncoding = Encoding.GetEncoding(857);
            Console.InputEncoding = Encoding.GetEncoding(857);

            if (args.Length < 2 || args[0] != "--client")
            {
                Console.WriteLine("No Command.");
                return;
            }
            await RunClientModeAsync(args[1]);
        }
        catch (Exception ex)
        {
            Console.WriteLine(ex.ToString());
            File.WriteAllText("HyperTerminal_CRASH.log", ex.ToString());
        }
        finally
        {
            Console.WriteLine("\nProgram sonlandı. Kapatmak için bir tuşa basın...");
            Console.ReadKey();
        }
    }

    static async Task RunClientModeAsync(string pipeName)
    {
        using (var pipeClient = new NamedPipeClientStream(".", pipeName, PipeDirection.InOut, PipeOptions.Asynchronous))
        {
            await pipeClient.ConnectAsync(5000);
            Console.Clear();
            var cts = new CancellationTokenSource();
            var inputHandler = new TerminalInputHandler();
            Console.Title = "HyperTerminal";

     
            var terminalState = new TerminalState();

            using (var writer = new StreamWriter(pipeClient, Encoding.UTF8) { AutoFlush = true })
            using (var reader = new StreamReader(pipeClient, Encoding.UTF8))
            {
              
                var readTask = ProcessIncomingMessagesAsync(reader, inputHandler, terminalState, cts.Token);
                var writeTask = ProcessUserCommandsAsync(writer, inputHandler, terminalState, cts.Token);

                var completedTask = await Task.WhenAny(readTask, writeTask);
                cts.Cancel();

                try { await Task.WhenAll(readTask, writeTask); }
                catch (OperationCanceledException) { /* Ignore */ }
            }
        }
    }

    private static async Task ProcessIncomingMessagesAsync(StreamReader reader, TerminalInputHandler handler, TerminalState state, CancellationToken token)
    {
        try
        {
            while (!token.IsCancellationRequested)
            {
                string line = await reader.ReadLineAsync();
                if (line == null)
                {
                    Console.WriteLine("[DIAGNOSTIC] Pipe'tan 'null' okundu, sunucu bağlantıyı kapattı.");
                    break;
                }

                try
                {
                    var payload = JsonConvert.DeserializeObject<TerminalEventPayload>(line);
                    if (payload == null) continue;

                    switch (payload.Type)
                    {
                        case "Output":
                            if (state.IsFirstOutputLine)
                            {
                                handler.WriteOutput("\n" + payload.Data);
                                state.IsFirstOutputLine = false;
                            }
                            else
                            {
                                handler.WriteOutput(payload.Data);
                            }
                            break;

                        case "Prompt":
                            handler.WriteOutput("\n");
                            handler.SetPrompt($"{payload.Data}> ");
                            state.IsFirstOutputLine = true;
                            break;

                        case "Error":
                            if (state.IsFirstOutputLine)
                            {
                                handler.WriteError("\n" + payload.Data);
                                state.IsFirstOutputLine = false;
                            }
                            else
                            {
                                handler.WriteError(payload.Data);
                            }
                            break;
                    }
                }
                catch (JsonException ex)
                {
                    handler.WriteError($"\n[JSON PARSE ERROR]: {ex.Message}\n");
                }
            }
        }
        catch (IOException ex)
        {
            Console.WriteLine($"[DIAGNOSTIC] IOException: {ex.Message}");
        }
        catch (OperationCanceledException) { /* Task was canceled */ }
    }
    private static async Task ProcessUserCommandsAsync(StreamWriter writer, TerminalInputHandler handler, TerminalState state, CancellationToken token)
    {
        try
        {
            while (!token.IsCancellationRequested)
            {
                var input = await Task.Run(() => handler.ReadLine(), token);
                if (input == null) break;

                var command = input.Trim().ToLower();
                if (command == "cls" || command == "clear")
                {
                    handler.Clear();
                    // DEĞİŞİKLİK 7: 'isFirstOutputLine' yerine 'state.IsFirstOutputLine' kullanılıyor.
                    state.IsFirstOutputLine = true;
                    continue;
                }
                if (command == "exit")
                {
                    break;
                }

                await writer.WriteLineAsync(input);
            }
        }
        catch (OperationCanceledException) { /* Task was canceled */ }
    }
}