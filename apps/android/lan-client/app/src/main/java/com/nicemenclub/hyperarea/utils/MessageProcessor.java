package com.nicemenclub.hyperarea.utils;

import android.content.Context;
import android.util.Base64;
import com.nicemenclub.hyperarea.network.DeviceInfoList;
import com.nicemenclub.hyperarea.security.SecureMessenger;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.Core;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;

public class MessageProcessor {

    public static class ProcessedMessage {
        public String senderUID;
        public String senderName;
        public String content;

        public ProcessedMessage(String senderUID, String senderName, String content) {
            this.senderUID = senderUID;
            this.senderName = senderName;
            this.content = content;
        }
    }

    public static ProcessedMessage process(Context context, String encryptedJsonMessage) {
        try {
            // Get the singleton SecureMessenger instance from Core
            SecureMessenger secureMessenger = Core.getSecureMessenger();
            if (secureMessenger == null) {
                Logger.e("MessageProcessor", "SecureMessenger instance is not available. Cannot process message.");
                return null;
            }

            SecureMessenger.DecryptedMessage decrypted = secureMessenger.decryptMessage(encryptedJsonMessage);
            if (decrypted == null) {
                Logger.e("MessageProcessor", "Failed to decrypt message.");
                return null;
            }

            String messageJson = new String(Base64.decode(decrypted.message, Base64.DEFAULT), StandardCharsets.UTF_8);
            String senderUID = new String(Base64.decode(decrypted.sender, Base64.DEFAULT), StandardCharsets.UTF_8);

            JSONObject jsonObject = new JSONObject(messageJson);
            String messageContent = jsonObject.has("content") ? jsonObject.getString("content") : "";

            String senderName = DeviceInfoList.getUserNameByUID(senderUID);
            if (senderName == null || senderName.isEmpty()) {
                senderName = "Unknown";
            }

            Logger.i("MessageProcessor", "Message processed successfully. Sender: " + senderName);

            return new ProcessedMessage(senderUID, senderName, messageContent);

        } catch (Exception e) {
            Logger.e("MessageProcessor", "An unexpected error occurred while processing the message.", e);
            return null;
        }
    }
}