package com.nicemenclub.hyperarea.security;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.provider.Settings;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.SettingsManager;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.KeyStoreException;
import java.security.NoSuchAlgorithmException;
import java.security.NoSuchProviderException;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.UnrecoverableEntryException;
import java.security.cert.CertificateException;
import java.security.spec.RSAKeyGenParameterSpec;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public class KeyStoreManager {

    private static final String TAG = "KeyStoreManager";
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String DB_KEY_ALIAS = "db_encryption_key";
    private static final String SHARED_PREFS_NAME = "hyper_area_keys_prefs";
    private static final String RSA_ALIAS_PREFIX = "hyperarea_rsa_key_";

    private static volatile KeyStoreManager instance;
    private final KeyStore keyStore;
    private final SharedPreferences sharedPreferences;
    private final Context context;

    private KeyStoreManager(Context context) {
        this.context = context;
        this.sharedPreferences = context.getSharedPreferences(SHARED_PREFS_NAME, Context.MODE_PRIVATE);
        Logger.i(TAG, "KeyStoreManager başlatılıyor...");
        try {
            keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
            keyStore.load(null);
            Logger.i(TAG, "KeyStore başarıyla yüklendi.");
        } catch (KeyStoreException | CertificateException | NoSuchAlgorithmException | IOException e) {
            Logger.e(TAG, "Keystore başlatılırken kritik bir hata oluştu.", e);
            throw new RuntimeException("Güvenlik anahtarları yüklenemedi.", e);
        }
    }

    public static synchronized KeyStoreManager getInstance(Context context) {
        if (instance == null) {
            Logger.i(TAG, "KeyStoreManager singleton örneği null, yeni bir tane oluşturuluyor.");
            instance = new KeyStoreManager(context.getApplicationContext());
        }
        return instance;
    }

    // --- Veritabanı Anahtar Yönetimi ---

    public synchronized byte[] getDbKey(String dbName) {
        Logger.d(TAG, "'" + dbName + "' için veritabanı anahtarı talep edildi.");
        byte[] dbKey = getExistingDbKey(dbName);
        if (dbKey == null) {
            Logger.i(TAG, "Mevcut anahtar bulunamadı. '" + dbName + "' için yeni anahtar oluşturulacak.");
            dbKey = generateAndSaveNewDbKey(dbName);
        } else {
            Logger.i(TAG, "'" + dbName + "' için mevcut şifreli anahtar başarıyla bulundu ve çözüldü.");
        }
        return dbKey;
    }

    private SecretKey getSecretKeyFromKeystore() throws GeneralSecurityException {
        if (!keyStore.containsAlias(DB_KEY_ALIAS)) {
            Logger.i(TAG, DB_KEY_ALIAS + " takma adlı anahtar Keystore'da bulunamadı, yenisi oluşturuluyor.");
            generateDbEncryptionKey();
        }
        return ((KeyStore.SecretKeyEntry) keyStore.getEntry(DB_KEY_ALIAS, null)).getSecretKey();
    }

    private void generateDbEncryptionKey() throws GeneralSecurityException {
        try {
            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                    DB_KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build();
            keyGenerator.init(spec);
            keyGenerator.generateKey();
            Logger.i(TAG, "Yeni AES anahtarı Keystore'da başarıyla oluşturuldu: " + DB_KEY_ALIAS);
        } catch (Exception e) {
            Logger.e(TAG, "AES anahtarı oluşturulamadı.", e);
            throw new GeneralSecurityException("Anahtar oluşturma başarısız.", e);
        }
    }

    private byte[] getExistingDbKey(String dbName) {
        String encryptedKeyString = sharedPreferences.getString(dbName + "_key", null);
        String ivString = sharedPreferences.getString(dbName + "_iv", null);
        if (encryptedKeyString == null || ivString == null) {
            Logger.d(TAG, "'" + dbName + "' için SharedPreferences'ta kayıtlı anahtar veya IV bulunamadı.");
            return null;
        }

        try {
            Logger.d(TAG, "'" + dbName + "' için mevcut anahtar deşifre ediliyor...");
            byte[] encryptedKey = Base64.decode(encryptedKeyString, Base64.DEFAULT);
            byte[] iv = Base64.decode(ivString, Base64.DEFAULT);
            SecretKey keystoreSecretKey = getSecretKeyFromKeystore();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            GCMParameterSpec spec = new GCMParameterSpec(128, iv);
            cipher.init(Cipher.DECRYPT_MODE, keystoreSecretKey, spec);
            return cipher.doFinal(encryptedKey);
        } catch (Exception e) {
            Logger.e(TAG, "Mevcut anahtar deşifre edilirken hata: " + dbName, e);
            return null;
        }
    }

    private byte[] generateAndSaveNewDbKey(String dbName) {
        try {
            Logger.d(TAG, "'" + dbName + "' için yeni anahtar oluşturuluyor ve şifreleniyor...");
            byte[] newDbKey = new byte[32];
            new SecureRandom().nextBytes(newDbKey);
            SecretKey keystoreSecretKey = getSecretKeyFromKeystore();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, keystoreSecretKey);
            byte[] iv = cipher.getIV();
            byte[] encryptedKey = cipher.doFinal(newDbKey);

            sharedPreferences.edit()
                    .putString(dbName + "_key", Base64.encodeToString(encryptedKey, Base64.DEFAULT))
                    .putString(dbName + "_iv", Base64.encodeToString(iv, Base64.DEFAULT))
                    .apply();

            Logger.i(TAG, "Yeni veritabanı anahtarı başarıyla oluşturuldu ve saklandı: " + dbName);
            return newDbKey;
        } catch (Exception e) {
            Logger.e(TAG, "Yeni anahtar oluşturulurken veya saklanırken hata: " + dbName, e);
            throw new RuntimeException("Yeni veritabanı anahtarı oluşturulamadı.", e);
        }
    }

    // --- RSA Anahtar Yönetimi ---

    public String getRsaAlias() {
        String deviceId = SettingsManager.getString(SettingsManager.KEY_DEVICE_ID, null);
        if (deviceId != null && !deviceId.isEmpty()) {
            Logger.d(TAG, "Kalıcı DeviceID bulundu, RSA takma adı (alias) oluşturuluyor: " + deviceId);
            return getRsaAlias(deviceId);
        }
        String androidId = getAndroidId();
        Logger.d(TAG, "Kalıcı DeviceID bulunamadı, geçici AndroidID ile RSA takma adı oluşturuluyor: " + androidId);
        return getRsaAlias(androidId);
    }

    public String getDeviceSignatureAlias(String userId) {
        if (userId == null || userId.isEmpty()) {
            Logger.e(TAG, "Kullanıcı ID'si olmadan anahtar takma adı oluşturulamaz.");
            // Geçici bir fallback veya hata fırlatma düşünülebilir. Şimdilik logluyoruz.
            // Bu durumun normal akışta yaşanmaması gerekir.
            return null;
        }
        String androidId = getAndroidId();
        String alias = RSA_ALIAS_PREFIX + userId + "_" + androidId;
        Logger.d(TAG, "Kullanıcıya özel anahtar takma adı (alias) oluşturuldu: " + alias);
        return alias;
    }

    public String getAndroidId() {
        return Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ANDROID_ID);
    }

    public void clearDbKeys() {
        Logger.w(TAG, "DİKKAT: Tüm şifrelenmiş veritabanı anahtarları SharedPreferences'tan temizleniyor!");
        sharedPreferences.edit().clear().apply();
        Logger.i(TAG, "Tüm veritabanı anahtarları başarıyla temizlendi.");
    }

    public String getRsaAlias(String deviceId) {
        return RSA_ALIAS_PREFIX + deviceId;
    }

    public void generateRsaKeyPairIfNeeded(String alias) throws GeneralSecurityException {
        Logger.d(TAG, "'" + alias + "' takma adı için RSA anahtar çifti kontrol ediliyor.");
        if (!keyStore.containsAlias(alias)) {
            Logger.i(TAG, "Anahtar çifti mevcut değil, '" + alias + "' için yeni bir tane oluşturulacak.");
            generateRsaKeyPair(alias);
        } else {
            Logger.d(TAG, "'" + alias + "' için anahtar çifti zaten mevcut.");
        }
    }

    public void generateRsaKeyPair(String alias) throws GeneralSecurityException {
        Logger.i(TAG, "'" + alias + "' takma adı için RSA anahtar çifti oluşturuluyor...");
        try {
            KeyPairGenerator keyPairGenerator = KeyPairGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_RSA, KEYSTORE_PROVIDER);

            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                    alias,
                    KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY)
                    .setAlgorithmParameterSpec(new RSAKeyGenParameterSpec(2048, RSAKeyGenParameterSpec.F4))
                    .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA512)
                    .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1)
                    .setUserAuthenticationRequired(false)
                    .build();

            keyPairGenerator.initialize(spec);
            keyPairGenerator.generateKeyPair();
            Logger.i(TAG, "'" + alias + "' için RSA anahtar çifti başarıyla oluşturuldu.");
        } catch (Exception e) {
            Logger.e(TAG, "'" + alias + "' için RSA anahtar çifti oluşturulurken hata.", e);
            throw new GeneralSecurityException("RSA anahtar çifti oluşturulamadı", e);
        }
    }

    public PrivateKey getRsaPrivateKey(String alias) throws GeneralSecurityException {
        Logger.d(TAG, "'" + alias + "' için özel anahtar (PrivateKey) alınıyor...");
        KeyStore.Entry entry = keyStore.getEntry(alias, null);
        if (entry instanceof KeyStore.PrivateKeyEntry) {
            Logger.d(TAG, "Özel anahtar bulundu.");
            return ((KeyStore.PrivateKeyEntry) entry).getPrivateKey();
        }
        Logger.w(TAG, "'" + alias + "' için özel anahtar bulunamadı veya giriş türü hatalı.");
        return null;
    }

    public String getRsaPublicKeyBase64(String alias) throws GeneralSecurityException {
        Logger.d(TAG, "'" + alias + "' için Base64 formatında genel anahtar (PublicKey) alınıyor...");
        KeyStore.Entry entry = keyStore.getEntry(alias, null);
        if (entry instanceof KeyStore.PrivateKeyEntry) {
            PublicKey publicKey = ((KeyStore.PrivateKeyEntry) entry).getCertificate().getPublicKey();
            Logger.d(TAG, "Genel anahtar bulundu ve Base64'e çevriliyor.");
            return Base64.encodeToString(publicKey.getEncoded(), Base64.NO_WRAP);
        }
        Logger.w(TAG, "'" + alias + "' için genel anahtar alınamadı veya giriş türü hatalı.");
        return null;
    }

    public void deleteRsaKeyPair(String alias) throws GeneralSecurityException {
        Logger.w(TAG, "'" + alias + "' takma adına sahip RSA anahtar çifti KeyStore'dan siliniyor...");
        if (keyStore.containsAlias(alias)) {
            keyStore.deleteEntry(alias);
            Logger.i(TAG, "Anahtar çifti '" + alias + "' başarıyla silindi.");
        } else {
            Logger.d(TAG, "'" + alias + "' takma adına sahip silinecek bir anahtar bulunamadı.");
        }
    }

}
