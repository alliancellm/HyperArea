package com.nicemenclub.hyperarea.database.models;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "chats")
public class Chat {
    @PrimaryKey
    @NonNull
    public String chatId;
    public String partnerUserId;
    public String partnerUsername;

    public Chat(@NonNull String chatId, String partnerUserId, String partnerUsername) {
        this.chatId = chatId;
        this.partnerUserId = partnerUserId;
        this.partnerUsername = partnerUsername;
    }
}