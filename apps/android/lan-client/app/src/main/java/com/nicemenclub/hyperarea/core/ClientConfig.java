package com.nicemenclub.hyperarea.core;

/**
 * Uygulamanın çalışması için gerekli, başlangıçta yüklenen ve değişmeyen
 * konfigürasyon bilgilerini tutan statik sınıf.
 */
public final class ClientConfig {
    private ClientConfig() {}

    private static String userUID;
    private static String rsaPublicKey;

    public static String getUserUID() { return userUID; }
    public static void setUserUID(String uid) { userUID = uid; }

    public static String getRsaPublicKey() { return rsaPublicKey; }
    public static void setRsaPublicKey(String key) { rsaPublicKey = key; }
}