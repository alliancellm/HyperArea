package com.nicemenclub.hyperarea.network.discovery;

/**
 * C# ile tam uyumlu hale getirilmiş UDP mesaj sınıfı.
 * Alan adları, C#'taki JsonSerializer'ın varsayılan çıktısı olan
 * PascalCase (büyük harfle başlayan) formatıyla eşleşir.
 */
public class DiscoveryMessage {
    public enum MessageType {
        Hello, QueryInfo, InfoResponse, InfoUpdate
    }

    public MessageType Type;
    public String UID;
    public String IpAddress;
    public String UserName;
    public String About;
    public String PublicKey;
    public String PropertyName;
    public String NewValue;

    // Gson'un boş constructor'a ihtiyacı var.
    public DiscoveryMessage() {}

    public DiscoveryMessage(MessageType type) {
        this.Type = type;
    }
}