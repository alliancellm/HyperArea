// Dosya: FileTransfer/FileTransferRequest.cs (Yeni Hali)

using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Serialization;

namespace HyperArea.FileTransfer
{
    public class FileTransferRequest
    {
        public List<FileMetadata> Files { get; set; } = new List<FileMetadata>();
        public string UserName { get; set; }

        public string MessageId { get; set; }
        public int BufferSize { get; set; }

        [JsonIgnore]
        public int FileCount => Files?.Count ?? 0;

        [JsonIgnore]
        public long TotalSize => Files?.Sum(f => f.FileSize) ?? 0;
    }
}