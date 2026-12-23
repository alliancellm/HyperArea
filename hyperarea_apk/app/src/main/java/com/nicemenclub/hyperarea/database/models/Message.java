package com.nicemenclub.hyperarea.database.models;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "messages")
public class Message {
    @PrimaryKey
    @NonNull
    public String messageId;

    public String chatId;
    public String senderUserId;
    public String recipientUserId; // Kime gittiği bilgisi
    public String content;         // Mesajın içeriği
    public String type;            // Mesajın türü (text/file vb.)
    public String status;          // Durum (sent, delivered, read)
    public long timestamp;         // Zaman damgası

    // Yeni ve sadeleştirilmiş kurucu metot (constructor)
    public Message(@NonNull String messageId, String chatId, String senderUserId, String recipientUserId, String content, String type, String status, long timestamp) {
        this.messageId = messageId;
        this.chatId = chatId;
        this.senderUserId = senderUserId;
        this.recipientUserId = recipientUserId;
        this.content = content;
        this.type = type;
        this.status = status;
        this.timestamp = timestamp;
    }
}