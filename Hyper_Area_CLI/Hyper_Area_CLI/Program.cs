using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Net;

namespace Hyper_Area_CLI
{
    internal class Program
    {
        static string machineName = Environment.MachineName;
        static string userName = Environment.UserName;
        static string currentPath = "SUNUCU_YOK";

        private static HttpClient httpClient;
        private static CookieContainer cookieContainer;
        private static string backendUrl = "";
        private static bool isConnected = false;

        static Regex connectCommandRegex = new Regex(@"^connect\s+(\S+)$", RegexOptions.IgnoreCase);
        static Regex disconnectCommandRegex = new Regex(@"^disconnect$", RegexOptions.IgnoreCase);
        static Regex exitCommandRegex = new Regex(@"^exit$", RegexOptions.IgnoreCase);

        static async Task Main(string[] args)
        {
            cookieContainer = new CookieContainer();
            var handler = new HttpClientHandler() { CookieContainer = cookieContainer };
            httpClient = new HttpClient(handler);

            Console.Clear();
            string loginAscii = "  _   _                  \n | | | |_  _ _ __   ___ _ __\n | |_| | | | | '_ \\ / _ \\ '__|\n |  _  | |_| | |_) |  __/ |  \n |_| |_|\\__, | .__/ \\___|_|  \n        |___/|_|            \n         / \\   _ __ ___  __ _ \n        / _ \\ | '__/ _ \\/ _` |\n       / ___ \\| | |  __/ (_| |\n      /_/   \\_\\_|  \\___|\\__,_|\n                              ";
            ConsoleWriteColor(loginAscii, ConsoleColor.Green);

            while (true)
            {
                GetPrompt();
                string prompt = Console.ReadLine();
                await processCommand(prompt);
            }
        }

        static async Task processCommand(string _prompt)
        {
            if (isConnected)
            {
                if (disconnectCommandRegex.IsMatch(_prompt))
                {
                    isConnected = false;
                    backendUrl = "";
                    currentPath = "SUNUCU_YOK";
                    ConsoleWriteColor("\nSunucuyla baglanti kesildi.", ConsoleColor.Yellow);
                }
                else if (exitCommandRegex.IsMatch(_prompt)) { Environment.Exit(0); }
                else
                {
                    string serverResponse = await SendCommandToServerAsync(_prompt);
                    ConsoleWriteColor(serverResponse, ConsoleColor.Cyan);
                }
            }
            else
            {
                Match connectMatch = connectCommandRegex.Match(_prompt);
                if (connectMatch.Success)
                {
                    string hostUrl = connectMatch.Groups[1].Value;
                    if (!hostUrl.StartsWith("http://") && !hostUrl.StartsWith("https://") && !hostUrl.EndsWith("/hyperserver/index.php"))
                    {
                        hostUrl = "http://" + hostUrl + "/hyperserver/index.php";
                        ConsoleWriteColor($"\nProtokol belirtilmedi, 'http://' varsayiliyor...", ConsoleColor.DarkGray);
                    }
                    await ConnectToServerAsync(hostUrl);
                }
                else if (exitCommandRegex.IsMatch(_prompt)) { Environment.Exit(0); }
                else
                {
                    ConsoleWriteColor("Bagli degilsiniz. 'connect <url>' komutuyla bir sunucuya baglanin.", ConsoleColor.Red);
                }
            }
        }

        static async Task ConnectToServerAsync(string url)
        {
            ConsoleWriteColor($"\n'{url}' adresine baglaniliyor...", ConsoleColor.Yellow);
            try
            {
                var handshakeContent = new FormUrlEncodedContent(new[] { new KeyValuePair<string, string>("hyperarea", "hyperarea") });
                HttpResponseMessage response = await httpClient.PostAsync(url, handshakeContent);
                response.EnsureSuccessStatusCode();
                string responseBody = await response.Content.ReadAsStringAsync();

                if (responseBody == "t")
                {
                    backendUrl = url;
                    isConnected = true;
                    currentPath = new Uri(url).Host;
                    ConsoleWriteColor("\nBaglanti basarili! Sunucu 't' yaniti verdi.\n", ConsoleColor.Green);
                    string initialPrompt = await SendCommandToServerAsync("");
                    ConsoleWriteColor(initialPrompt, ConsoleColor.Cyan);
                }
                else
                {
                    ConsoleWriteColor($"\nHATA: Sunucu handshake'i reddetti. Gelen yanit: {responseBody}", ConsoleColor.Red);
                }
            }
            catch (Exception e)
            {
                ConsoleWriteColor($"\nHATA: Baglanti kurulamadi. {e.Message}", ConsoleColor.Red);
            }
        }

        static async Task<string> SendCommandToServerAsync(string command)
        {
            try
            {
                var commandContent = new FormUrlEncodedContent(new[] { new KeyValuePair<string, string>("i", command) });
                HttpResponseMessage response = await httpClient.PostAsync(backendUrl, commandContent);
                response.EnsureSuccessStatusCode();
                return await response.Content.ReadAsStringAsync();
            }
            catch (Exception e)
            {
                isConnected = false;
                currentPath = "SUNUCU_YOK";
                return $"\nHATA: Sunucuyla iletisim kesildi. {e.Message}\nBaglanti sonlandirildi.";
            }
        }

        static void GetPrompt()
        {
            Console.WriteLine();
            ConsoleWriteColor(machineName, ConsoleColor.Green);
            ConsoleWriteColor(" § ", ConsoleColor.Red);
            ConsoleWriteColor(userName + "\n", ConsoleColor.Green);
            ConsoleWriteColor("│ \n", ConsoleColor.Red);
            ConsoleWriteColor("└── ", ConsoleColor.Red);
            ConsoleWriteColor(currentPath, ConsoleColor.White);
            ConsoleWriteColor(isConnected ? " » " : " ~# ", ConsoleColor.Red);
        }

        public static void ConsoleWriteColor(string content, ConsoleColor color)
        {
            Console.ForegroundColor = color;
            Console.Write(content);
            Console.ResetColor();
        }
    }
}