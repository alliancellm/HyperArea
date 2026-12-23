package com.nicemenclub.hyperarea.security;

import android.util.Base64;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.SettingsManager;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.PrivateKey;
import java.security.Signature;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

public class AuthHelper {
    private static final String TAG = "AuthHelper";
    private static PrivateKey privateKey;

    public static void initialize(PrivateKey key) {
        if (key != null) {
            privateKey = key;
            Logger.i(TAG, "AuthHelper başarıyla özel anahtar (PrivateKey) ile başlatıldı.");
        } else {
            Logger.e(TAG, "AuthHelper başlatılamadı: Sağlanan özel anahtar null.");
        }
    }

    private static Object convertJsonValue(Object value) throws JSONException {
        if (value instanceof JSONObject) {
            return convertJsonObjectToMap((JSONObject) value);
        }
        if (value instanceof JSONArray) {
            return convertJsonArrayToList((JSONArray) value);
        }
        if (value == JSONObject.NULL) {
            return null;
        }
        return value;
    }

    private static List<Object> convertJsonArrayToList(JSONArray array) throws JSONException {
        List<Object> list = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            list.add(convertJsonValue(array.get(i)));
        }
        return list;
    }

    private static Map<String, Object> convertJsonObjectToMap(JSONObject json) throws JSONException {
        Map<String, Object> map = new TreeMap<>();
        for (Iterator<String> it = json.keys(); it.hasNext(); ) {
            String key = it.next();
            map.put(key, convertJsonValue(json.get(key)));
        }
        return map;
    }

    public static String signData(JSONObject dataToSign) {
        if (privateKey == null) {
            Logger.e(TAG, "İmza oluşturulamadı: PrivateKey başlatılmamış.");
            return null;
        }
        try {
            Logger.d(TAG, "Veri imzalamak için kanonik JSON'a dönüştürülüyor: " + dataToSign.toString());
            Map<String, Object> sortedMap = convertJsonObjectToMap(dataToSign);
            JSONObject canonicalJson = new JSONObject(sortedMap);
            String canonicalString = canonicalJson.toString();
            Logger.d(TAG, "Kanonik (sıralanmış) string oluşturuldu: " + canonicalString);
            return signDataString(canonicalString);
        } catch (JSONException e) {
            Logger.e(TAG, "JSON sıralanırken veya kanonik string oluşturulurken hata oluştu.", e);
            return null;
        }
    }

    private static String signDataString(String dataToSign) {
        if (privateKey == null) {
            Logger.e(TAG, "Veri imzalanamadı: PrivateKey null.");
            return null;
        }
        try {
            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initSign(privateKey);
            signature.update(dataToSign.getBytes(StandardCharsets.UTF_8));
            byte[] signatureBytes = signature.sign();
            String encodedSignature = Base64.encodeToString(signatureBytes, Base64.NO_WRAP);
            Logger.i(TAG, "Veri başarıyla imzalandı.");
            return encodedSignature;
        } catch (Exception e) {
            Logger.e(TAG, "Veri imzalanırken bir istisna oluştu.", e);
            return null;
        }
    }

    public static Map<String, String> getAuthHeaders() { // Artık parametre almıyor
        Logger.d(TAG, "HTTP için yetkilendirme başlıkları (Auth Headers) oluşturuluyor...");
        Map<String, String> headers = new HashMap<>();
        try {
            final long timestamp = System.currentTimeMillis();
            String userId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
            String deviceId = SettingsManager.getString(SettingsManager.KEY_DEVICE_ID, null);

            if (userId == null || deviceId == null) {
                Logger.e(TAG, "Header oluşturulamadı: userId veya deviceId eksik.");
                return headers;
            }

            // İmzalanacak olan veri artık her zaman sabit ve basit.
            JSONObject dataToSign = new JSONObject();
            dataToSign.put("userId", userId);
            dataToSign.put("deviceId", deviceId);
            dataToSign.put("timestamp", timestamp);

            // TEŞHİS LOGU
            Logger.d(TAG, "İmzalanacak Veri (Canonical JSON öncesi): " + dataToSign.toString());

            String signature = signData(dataToSign);

            if (signature != null) {
                headers.put("X-User-ID", userId);
                headers.put("X-Device-ID", deviceId);
                headers.put("X-Signature", signature);
                headers.put("X-Timestamp", String.valueOf(timestamp));
                Logger.i(TAG, "HTTP yetkilendirme başlıkları başarıyla oluşturuldu.");
            } else {
                Logger.w(TAG, "Header oluşturulamadı: İmza oluşturulamadı (null).");
            }
        } catch (Exception e) {
            Logger.e(TAG, "Header oluşturulurken beklenmedik bir hata oluştu.", e);
        }
        return headers;
    }

    // YENİ: Bağlantı türünü belirten parametre eklendi.
    public static Map<String, String> getSocketAuthHeaders(boolean isBackground) {
        Logger.d(TAG, "Socket için yetkilendirme başlıkları (Socket Auth Headers) oluşturuluyor... (Arka plan: " + isBackground + ")");
        Map<String, String> auth = new HashMap<>();
        try {
            final long timestamp = System.currentTimeMillis();
            String userId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
            String deviceId = SettingsManager.getString(SettingsManager.KEY_DEVICE_ID, null);

            if (userId != null && !userId.isEmpty() && deviceId != null && !deviceId.isEmpty()) {
                JSONObject dataToSign = new JSONObject();
                dataToSign.put("userId", userId);
                dataToSign.put("deviceId", deviceId);
                dataToSign.put("timestamp", timestamp);
                dataToSign.put("isBackground", isBackground);

                String signature = signData(dataToSign);
                if (signature != null) {
                    auth.put("userId", userId);
                    auth.put("deviceId", deviceId);
                    auth.put("signature", signature);
                    auth.put("timestamp", String.valueOf(timestamp));
                    auth.put("isBackground", String.valueOf(isBackground)); // YENİ EKLENDİ
                    Logger.i(TAG, "Socket yetkilendirme başlıkları başarıyla oluşturuldu. UserID: " + userId);
                } else {
                    Logger.e(TAG, "Socket auth header oluşturulamadı: İmza oluşturulamadı (null).");
                }
            } else {
                Logger.w(TAG, "Socket auth header oluşturulamadı: userId veya deviceId eksik. UserID: " + userId + ", DeviceID: " + deviceId);
            }
        } catch (Exception e) {
            Logger.e(TAG, "Socket auth header oluşturulurken beklenmedik bir hata oluştu.", e);
        }
        return auth;
    }
}