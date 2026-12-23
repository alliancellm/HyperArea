using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace HyperArea.Core
{
    public class Packet
    {
        public int Id { get; set; }
        public string Command { get; set; }
        public string Payload { get; set; }

        public string ToJson() => JsonConvert.SerializeObject(this);
        public static Packet FromJson(string json) => JsonConvert.DeserializeObject<Packet>(json);
    }
}
