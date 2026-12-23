using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace HyperTerminal
{
    public class TerminalInputHandler
    {
        private static readonly object _consoleLock = new object();
        private readonly List<string> _history = new List<string>();
        private int _historyIndex = -1;
        private string _prompt = "> ";
        private readonly StringBuilder _inputBuffer = new StringBuilder();
        private int _cursorPosition = 0;
        private bool _lastOutputEndedWithNewLine = true;

        private void WriteToConsole(Action consoleWriteAction, string rawOutput)
        {
            lock (_consoleLock)
            {
                int originalTop = Console.CursorTop;

                Console.SetCursorPosition(0, originalTop);
                Console.Write(new string(' ', Console.WindowWidth > 0 ? Console.WindowWidth - 1 : 0));
                Console.SetCursorPosition(0, originalTop);

                consoleWriteAction();

                _lastOutputEndedWithNewLine = rawOutput.EndsWith("\n");

                RedrawCurrentLine();
            }
        }

        public void WriteOutput(string output)
        {
            WriteToConsole(() => Console.Write(output), output);
        }

        public void WriteError(string error)
        {
            WriteToConsole(() =>
            {
                Console.ForegroundColor = ConsoleColor.Red;
                Console.Write(error);
                Console.ResetColor();
            }, error);
        }

        public void Clear()
        {
            lock (_consoleLock)
            {
                Console.Clear();
                _lastOutputEndedWithNewLine = true;
                RedrawCurrentLine();
            }
        }

        public void SetPrompt(string prompt)
        {
            _prompt = prompt;

            // DEĞİŞİKLİK: Prompt gelmeden önce, eğer gerekirse birawdwada alt satıra geç.
            // Bu, "dir" gibi komutlardan sonra boşluk bırakılmdasını dsağlar.
            if (!_lastOutputEndedWithNewLine)
            {
                Console.WriteLine();
            }
            RedrawCurrentLine();
        }

        public string ReadLine()
        {
            while (true)
            {
                var keyInfo = Console.ReadKey(true);
                lock (_consoleLock)
                {
                    switch (keyInfo.Key)
                    {
                        case ConsoleKey.Enter:
                            Console.WriteLine(); // Komutu onayladıktan sonra bir alt satıra gedç
                            string command = _inputBuffer.ToString();
                            if (!string.IsNullOrWhiteSpace(command)) { _history.Add(command); }
                            _historyIndex = _history.Count;
                            _inputBuffer.Clear();
                            _cursorPosition = 0;
                            _lastOutputEndedWithNewLine = true;
                            return command;

                        case ConsoleKey.Backspace:
                            if (_cursorPosition > 0)
                            {
                                _cursorPosition--;
                                _inputBuffer.Remove(_cursorPosition, 1);
                                RedrawCurrentLine();
                            }
                            break;

                        case ConsoleKey.Delete:
                            if (_cursorPosition < _inputBuffer.Length)
                            {
                                _inputBuffer.Remove(_cursorPosition, 1);
                                RedrawCurrentLine();
                            }
                            break;

                        case ConsoleKey.LeftArrow:
                            if (_cursorPosition > 0)
                            {
                                _cursorPosition--;
                                Console.CursorLeft = _prompt.Length + _cursorPosition;
                            }
                            break;

                        case ConsoleKey.RightArrow:
                            if (_cursorPosition < _inputBuffer.Length)
                            {
                                _cursorPosition++;
                                Console.CursorLeft = _prompt.Length + _cursorPosition;
                            }
                            break;

                        case ConsoleKey.UpArrow:
                            if (_history.Any() && _historyIndex > 0)
                            {
                                _historyIndex--;
                                UpdateBufferFromHistory();
                            }
                            break;

                        case ConsoleKey.DownArrow:
                            if (_historyIndex < _history.Count - 1)
                            {
                                _historyIndex++;
                                UpdateBufferFromHistory();
                            }
                            else
                            {
                                _historyIndex = _history.Count;
                                _inputBuffer.Clear();
                                _cursorPosition = 0;
                                RedrawCurrentLine();
                            }
                            break;

                        default:
                            if (!char.IsControl(keyInfo.KeyChar))
                            {
                                _inputBuffer.Insert(_cursorPosition, keyInfo.KeyChar);
                                _cursorPosition++;
                                RedrawCurrentLine();
                            }
                            break;
                    }
                }
            }
        }

        private void UpdateBufferFromHistory()
        {
            _inputBuffer.Clear().Append(_history[_historyIndex]);
            _cursorPosition = _inputBuffer.Length;
            RedrawCurrentLine();
        }

        private void RedrawCurrentLine()
        {
            int currentTop = Console.CursorTop;
            Console.SetCursorPosition(0, currentTop);
            Console.Write(new string(' ', Console.WindowWidth > 0 ? Console.WindowWidth - 1 : 0));
            Console.SetCursorPosition(0, currentTop);
            Console.Write(_prompt + _inputBuffer.ToString());

            int newCursorLeft = _prompt.Length + _cursorPosition;
            if (newCursorLeft >= Console.WindowWidth) newCursorLeft = Console.WindowWidth - 1;
            Console.SetCursorPosition(newCursorLeft, currentTop);
        }
    }
}
