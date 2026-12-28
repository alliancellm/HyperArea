package com.nicemenclub.hyperarea.security;

import android.util.Base64;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.nicemenclub.hyperarea.core.Logger;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.spec.MGF1ParameterSpec;
import java.security.spec.RSAPublicKeySpec;
import java.util.Date;
import javax.crypto.Cipher;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PSource;
import javax.xml.parsers.DocumentBuilderFactory;

public class SecureMessenger {
    private static final String TAG = "SecureMessenger";
    private static final String RSA_TRANSFORMATION = "RSA/ECB/OAEPPadding";
    // --- DEĞİŞİKLİK: Tarih formatını C# ile uyumlu hale getiriyoruz ---
    // 'Z' harfini bir karakter olarak algılaması için tek tırnak içine aldık.
    private static final Gson gson = new GsonBuilder().setDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").create();
    private final PrivateKey ownPrivateKey;

    public static class DecryptedMessage {
        public final String sender;
        public final Date timestamp;
        public final String message;

        public DecryptedMessage(String sender, Date timestamp, String message) {
            this.sender = sender;
            this.timestamp = timestamp;
            this.message = message;
        }
    }

    public SecureMessenger(PrivateKey ownPrivateKey) {
        if (ownPrivateKey == null) {
            throw new IllegalArgumentException("Özel anahtar boş olamaz.");
        }
        this.ownPrivateKey = ownPrivateKey;
        Logger.i(TAG, "SecureMessenger örneği PrivateKey referansı ile oluşturuldu.");
    }

    private PublicKey loadPublicKeyFromXml(String xmlKey) throws Exception {
        Document doc = DocumentBuilderFactory.newInstance()
                .newDocumentBuilder()
                .parse(new ByteArrayInputStream(xmlKey.getBytes(StandardCharsets.UTF_8)));
        Element root = doc.getDocumentElement();

        String modulusB64 = root.getElementsByTagName("Modulus").item(0).getTextContent();
        String exponentB64 = root.getElementsByTagName("Exponent").item(0).getTextContent();

        byte[] modulusBytes = Base64.decode(modulusB64, Base64.DEFAULT);
        byte[] exponentBytes = Base64.decode(exponentB64, Base64.DEFAULT);

        java.math.BigInteger modulus = new java.math.BigInteger(1, modulusBytes);
        java.math.BigInteger exponent = new java.math.BigInteger(1, exponentBytes);

        RSAPublicKeySpec spec = new RSAPublicKeySpec(modulus, exponent);
        return KeyFactory.getInstance("RSA").generatePublic(spec);
    }

    public String encryptMessage(String sender, String message, String receiverPublicKeyXml) {
        try {
            MessageContent messageContent = new MessageContent();
            messageContent.Sender = sender;
            messageContent.Timestamp = new Date();
            messageContent.Message = message;
            byte[] plainBytes = gson.toJson(messageContent).getBytes(StandardCharsets.UTF_8);

            AESKeyHelper aesHelper = new AESKeyHelper();
            byte[] encryptedBytes = aesHelper.encrypt(plainBytes);

            PublicKey receiverPublicKey = loadPublicKeyFromXml(receiverPublicKeyXml);

            Cipher rsaCipher = Cipher.getInstance(RSA_TRANSFORMATION);
            OAEPParameterSpec oaepParams = new OAEPParameterSpec("SHA-1", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT);
            rsaCipher.init(Cipher.ENCRYPT_MODE, receiverPublicKey, oaepParams);

            String encryptedKey = Base64.encodeToString(rsaCipher.doFinal(aesHelper.getKey()), Base64.NO_WRAP);
            String encryptedIV = Base64.encodeToString(rsaCipher.doFinal(aesHelper.getIV()), Base64.NO_WRAP);

            SecurePacket packet = new SecurePacket();
            packet.EncryptedKey = encryptedKey;
            packet.EncryptedIV = encryptedIV;
            packet.EncryptedMessage = Base64.encodeToString(encryptedBytes, Base64.NO_WRAP);

            return gson.toJson(packet);
        } catch (Exception ex) {
            Logger.e(TAG, "Mesaj şifrelenirken bir hata oluştu", ex);
            return null;
        }
    }

    public DecryptedMessage decryptMessage(String jsonMessage) {
        Logger.i(TAG, "Gelen JSON mesaj: " + jsonMessage);
        try {
            SecurePacket packet = gson.fromJson(jsonMessage, SecurePacket.class);
            Logger.i(TAG, "Packet parse edildi.");

            Cipher rsaCipher = Cipher.getInstance(RSA_TRANSFORMATION);
            OAEPParameterSpec oaepParams = new OAEPParameterSpec(
                    "SHA-1", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT);
            rsaCipher.init(Cipher.DECRYPT_MODE, this.ownPrivateKey, oaepParams);

            byte[] decodedKey = Base64.decode(packet.EncryptedKey, Base64.DEFAULT);
            byte[] decodedIV = Base64.decode(packet.EncryptedIV, Base64.DEFAULT);
            Logger.i(TAG, "Base64 decode tamamlandı. Key length: " + decodedKey.length + ", IV length: " + decodedIV.length);

            byte[] key = rsaCipher.doFinal(decodedKey);
            byte[] iv = rsaCipher.doFinal(decodedIV);
            Logger.i(TAG, "RSA decrypt tamamlandı. Key length: " + key.length + ", IV length: " + iv.length);

            AESKeyHelper aesHelper = new AESKeyHelper(key, iv);
            byte[] cipherBytes = Base64.decode(packet.EncryptedMessage, Base64.DEFAULT);
            byte[] decryptedBytes = aesHelper.decrypt(cipherBytes);
            String decryptedJson = new String(decryptedBytes, StandardCharsets.UTF_8);
            Logger.i(TAG, "Decrypted JSON: " + decryptedJson);

            MessageContent msgContent = gson.fromJson(decryptedJson, MessageContent.class);
            Logger.i(TAG, "Mesaj başarıyla çözüldü.");

            return new DecryptedMessage(msgContent.Sender, msgContent.Timestamp, msgContent.Message);
        } catch (Exception ex) {
            Logger.e(TAG, "Mesaj şifresi çözülürken bir hata oluştu", ex);
            return null;
        }
    }

    private static class SecurePacket {
        String EncryptedKey;
        String EncryptedIV;
        String EncryptedMessage;
    }

    private static class MessageContent {
        String Sender;
        Date Timestamp;
        String Message;
    }
}
