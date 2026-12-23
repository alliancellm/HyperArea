
using System.Threading.Tasks;

namespace HyperArea.CEF
{
    public interface ICommandProcessor
    {
        Task processCommand(string command = "", string arg = "", string arg2 = "", string arg3 = "");
    }
    public class jsBridge
    {
        private ICommandProcessor _form;

        public jsBridge(ICommandProcessor form)
        {
            _form = form;
        }

        public async Task processCommand(string command = "", string arg = "", string arg2 = "", string arg3 = "")
        {
            await Task.Run(async () => await _form.processCommand(command, arg, arg2, arg3));
        }
    }
}