
using System;
using System.Text.Json.Serialization;

namespace HyperArea.Tcp
{
    /// <summary>
    /// TCP üzerinden gönderilen mesajların türünü belirtir.
    /// </summary>
    public enum MessageType : byte
    {
        /// <summary>
        /// Karşılığında bir Response beklenen bir istektir.
        /// </summary>
        Request = 0x01,

        /// <summary>
        /// Bir Request'e karşılık gönderilen cevaptır.
        /// </summary>
        Response = 0x02,

        /// <summary>
        /// Cevap beklenmeyen, "ateşle ve unut" türünde bir olay/akış mesajıdır.
        /// </summary>
        Event = 0x03
    }

    // --- MEVCUT PAKETLERİNİZE CorrelationId ALANI EKLİYORUZ ---

    public class RequestPacket
    {
        [JsonPropertyName("correlationId")]
        public Guid CorrelationId { get; set; }

        [JsonPropertyName("requestType")]
        public string RequestType { get; set; }

        [JsonPropertyName("clientUID")]
        public string ClientUID { get; set; }

        [JsonPropertyName("command")]
        public string Command { get; set; }

        [JsonPropertyName("args")]
        public string[] Args { get; set; }
    }
    public class MessageDto

    {

        public string id { get; set; }

        public string content { get; set; }

        public string time { get; set; }

        public string sender { get; set; }

        public string status { get; set; }

    }

    public class ResponsePacket
    {
        [JsonPropertyName("correlationId")]
        public Guid CorrelationId { get; set; }

        [JsonPropertyName("isSuccess")]
        public bool IsSuccess { get; set; }

        [JsonPropertyName("data")]
        public string Data { get; set; }
    }

    /// <summary>
    /// Terminal çıktısı gibi akış verilerini taşımak için yeni paketimiz.
    /// </summary>
    public class EventPacket
    {
        [JsonPropertyName("senderUID")] // YENİ
        public string SenderUID { get; set; }

        [JsonPropertyName("eventType")]
        public string EventType { get; set; }

        [JsonPropertyName("payload")]
        public string Payload { get; set; }
    }

    /// <summary>
    /// Terminal olaylarının içeriğini taşıyan yapılandırılmış veri.
    /// </summary>
    public class TerminalEventPayload
    {
        /// <summary>
        /// Verinin türü: 'Output' (normal çıktı) veya 'Prompt' (yeni komut istemi).
        /// </summary>
        [JsonPropertyName("type")]
        public string Type { get; set; }

        /// <summary>
        /// Normal çıktı metni veya komut istemi için aktif dizin yolu.
        /// </summary>
        [JsonPropertyName("data")]
        public string Data { get; set; }
    }
}