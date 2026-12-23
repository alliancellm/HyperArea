// Dosya Yolu: app/src/main/java/com/nicemenclub/hyperarea/security/MessagePacket.java

package com.nicemenclub.hyperarea.security; // Kendi paket adınla eşleştiğinden emin ol

import org.json.JSONObject;

/**
 * Bu sınıf, şifrelenmiş bir mesaj paketini (ciphertext)
 * hangi hedef cihaza ait olduğu (recipientDeviceId) bilgisiyle birlikte tutar.
 * Çoklu cihaz mesajlaşması için kullanılır.
 */
public class MessagePacket {
    private final String recipientDeviceId;
    private final JSONObject ciphertext;

    public MessagePacket(String recipientDeviceId, JSONObject ciphertext) {
        this.recipientDeviceId = recipientDeviceId;
        this.ciphertext = ciphertext;
    }

    public String getRecipientDeviceId() {
        return recipientDeviceId;
    }

    public JSONObject getCiphertext() {
        return ciphertext;
    }
}