 package com.nicemenclub.hyperarea.security;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import com.nicemenclub.hyperarea.core.Logger;
import org.whispersystems.libsignal.IdentityKey;
import org.whispersystems.libsignal.IdentityKeyPair;
import org.whispersystems.libsignal.InvalidKeyException;
import org.whispersystems.libsignal.SignalProtocolAddress;
import org.whispersystems.libsignal.state.PreKeyRecord;
import org.whispersystems.libsignal.state.SessionRecord;
import org.whispersystems.libsignal.state.SignalProtocolStore;
import org.whispersystems.libsignal.state.SignedPreKeyRecord;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Üretim ortamına uygun (Production-Ready) SignalProtocolStore.
 * Tüm kriptografik verileri Android'in SharedPreferences'ında saklar.
 * Aktif SignedPreKey ID'sini ayrıca yönetir.
 */
public class SharedPreferencesSignalProtocolStore implements SignalProtocolStore {

    private static final String TAG = "SignalProtocolStore";

    // Anahtar isimleri
    private static final String IDENTITY_KEY_PAIR = "identity_key_pair";
    private static final String REGISTRATION_ID = "registration_id";
    private static final String ACTIVE_SIGNED_PREKEY_ID = "active_signed_prekey_id";

    // Anahtar türleri için ön ekler
    private static final String PREKEY_PREFIX = "prekey_";
    private static final String SIGNED_PREKEY_PREFIX = "signed_prekey_";
    private static final String SESSION_PREFIX = "session_";
    private static final String IDENTITY_PREFIX = "identity_";
    private static final String PREFS_NAME_PREFIX = "SignalProtocolStore_";
    private final SharedPreferences preferences;

    public SharedPreferencesSignalProtocolStore(Context context, String userId) {
        if (userId == null || userId.isEmpty()) {
            throw new IllegalArgumentException("SignalProtocolStore için Kullanıcı ID'si boş olamaz!");
        }
        String prefsName = PREFS_NAME_PREFIX + userId;
        this.preferences = context.getSharedPreferences(prefsName, Context.MODE_PRIVATE);
        Logger.i(TAG, "Kullanıcıya özel SharedPreferences tabanlı SignalProtocolStore başlatıldı: " + prefsName);
    }

    // YENİ: Oturum ve kimlik anahtarlarını oluşturmak için standart bir metod.
    private String getAddressKey(SignalProtocolAddress address) {
        return address.getName() + "::" + address.getDeviceId();
    }


    @Override
    public void storeSession(SignalProtocolAddress address, SessionRecord record) {
        String key = SESSION_PREFIX + address.getName() + "_" + address.getDeviceId();
        String encodedRecord = Base64.encodeToString(record.serialize(), Base64.DEFAULT);
        preferences.edit().putString(key, encodedRecord).apply();
    }

    @Override
    public boolean containsSession(SignalProtocolAddress address) {
        String key = SESSION_PREFIX + address.getName() + "_" + address.getDeviceId();
        return preferences.contains(key);
    }

    @Override
    public void deleteSession(SignalProtocolAddress address) {
        String key = SESSION_PREFIX + address.getName() + "_" + address.getDeviceId();
        preferences.edit().remove(key).apply();
    }

    @Override
    public void deleteAllSessions(String name) {
        Logger.w(TAG, "'" + name + "' kullanıcısına ait TÜM oturumlar siliniyor...");
        SharedPreferences.Editor editor = preferences.edit();
        for (Map.Entry<String, ?> entry : preferences.getAll().entrySet()) {
            if (entry.getKey().startsWith(SESSION_PREFIX + name + "_")) {
                editor.remove(entry.getKey());
            }
        }
        editor.apply();
    }

    // DÜZELTME: Arayüzün (interface) zorunlu kıldığı ama eksik olan metod.
    // LOG: Eksik olan getSubDeviceSessions metodu, derleyici hatasını çözmek için eklendi.
    @Override
    public List<Integer> getSubDeviceSessions(String name) {
        Logger.d(TAG, "'" + name + "' için alt cihaz oturumları istendi (bu özellik henüz tam olarak desteklenmiyor, boş liste döndürülüyor).");
        // Bu özellik, bir kullanıcının kendi cihazları arasında mesaj senkronizasyonu
        // yapmak istediğinde kullanılır. Şimdilik boş liste döndürmek güvenlidir.
        return new ArrayList<>();
    }



    // --- Kimlik (Identity) ve Kayıt (Registration) Metodları ---

    @Override
    public IdentityKeyPair getIdentityKeyPair() {
        String encodedPair = preferences.getString(IDENTITY_KEY_PAIR, null);
        if (encodedPair == null) return null;
        try {
            return new IdentityKeyPair(Base64.decode(encodedPair, Base64.DEFAULT));
        } catch (InvalidKeyException e) {
            Logger.e(TAG, "Kaydedilmiş Kimlik Anahtar Çifti (IdentityKeyPair) yüklenirken hata.", e);
            return null;
        }
    }

    @Override
    public int getLocalRegistrationId() {
        return preferences.getInt(REGISTRATION_ID, 0);
    }
    public void clear() {
        Logger.w(TAG, "DİKKAT: Bu kullanıcıya ait SignalProtocolStore'daki tüm veriler siliniyor!");
        preferences.edit().clear().apply();
    }
    @Override
    public boolean saveIdentity(SignalProtocolAddress address, IdentityKey identityKey) {
        String key = IDENTITY_PREFIX + address.getName() + "_" + address.getDeviceId();
        String encodedKey = Base64.encodeToString(identityKey.serialize(), Base64.DEFAULT);
        preferences.edit().putString(key, encodedKey).apply();
        return true;
    }

    @Override
    public boolean isTrustedIdentity(SignalProtocolAddress address, IdentityKey identityKey, Direction direction) {
        // TOFU (Trust On First Use) politikası.
        // Eğer bu adres için bir kimlik zaten kayıtlıysa, yeni gelenin eskisiyle aynı olup olmadığını kontrol et.
        IdentityKey trusted = getIdentity(address);
        return trusted == null || trusted.equals(identityKey);
    }

    @Override
    public IdentityKey getIdentity(SignalProtocolAddress address) {
        String key = IDENTITY_PREFIX + address.getName() + "_" + address.getDeviceId();
        String encodedIdentity = preferences.getString(key, null);
        if (encodedIdentity == null) return null;
        try {
            return new IdentityKey(Base64.decode(encodedIdentity, Base64.DEFAULT), 0);
        } catch (InvalidKeyException e) {
            Logger.e(TAG, "'" + address.getName() + "' kimliği yüklenirken hata.", e);
            return null;
        }
    }

    // --- Tek Kullanımlık Anahtar (PreKey) Metodları ---

    @Override
    public PreKeyRecord loadPreKey(int preKeyId) {
        String key = PREKEY_PREFIX + preKeyId;
        String encodedRecord = preferences.getString(key, null);
        if (encodedRecord == null) return null;
        try {
            return new PreKeyRecord(Base64.decode(encodedRecord, Base64.DEFAULT));
        } catch (IOException e) {
            Logger.e(TAG, "PreKey yüklenirken hata: ID=" + preKeyId, e);
            return null;
        }
    }

    @Override
    public void storePreKey(int preKeyId, PreKeyRecord record) {
        String key = PREKEY_PREFIX + preKeyId;
        String encodedRecord = Base64.encodeToString(record.serialize(), Base64.DEFAULT);
        preferences.edit().putString(key, encodedRecord).apply();
    }

    // YENİ: Bu metod, tüm preKey'leri bulup liste olarak döndürür.
    public List<PreKeyRecord> loadPreKeys() {
        List<PreKeyRecord> results = new ArrayList<>();
        for (Map.Entry<String, ?> entry : preferences.getAll().entrySet()) {
            if (entry.getKey().startsWith(PREKEY_PREFIX)) {
                try {
                    results.add(new PreKeyRecord(Base64.decode((String) entry.getValue(), Base64.DEFAULT)));
                } catch (IOException e) {
                    Logger.w(TAG, "Bozuk bir PreKey yüklenemedi: " + entry.getKey(), e);
                }
            }
        }
        return results;
    }

    @Override
    public boolean containsPreKey(int preKeyId) {
        return preferences.contains(PREKEY_PREFIX + preKeyId);
    }

    @Override
    public void removePreKey(int preKeyId) {
        preferences.edit().remove(PREKEY_PREFIX + preKeyId).apply();
    }

    // --- İmzalı Ön-Anahtar (Signed PreKey) Metodları ---

    @Override
    public SignedPreKeyRecord loadSignedPreKey(int signedPreKeyId) {
        String key = SIGNED_PREKEY_PREFIX + signedPreKeyId;
        String encodedRecord = preferences.getString(key, null);
        if (encodedRecord == null) return null;
        try {
            return new SignedPreKeyRecord(Base64.decode(encodedRecord, Base64.DEFAULT));
        } catch (IOException e) {
            Logger.e(TAG, "SignedPreKey yüklenirken hata: ID=" + signedPreKeyId, e);
            return null;
        }
    }

    @Override
    public List<SignedPreKeyRecord> loadSignedPreKeys() {
        // DÜZELTME: Bu metod artık tüm kaydedilmiş SignedPreKey'leri bulup döndürüyor.
        // LOG: loadSignedPreKeys metodu, SharedPreferences'ı tarayarak doğru bir şekilde implemente edildi.
        List<SignedPreKeyRecord> results = new ArrayList<>();
        for (Map.Entry<String, ?> entry : preferences.getAll().entrySet()) {
            if (entry.getKey().startsWith(SIGNED_PREKEY_PREFIX)) {
                try {
                    results.add(new SignedPreKeyRecord(Base64.decode((String) entry.getValue(), Base64.DEFAULT)));
                } catch (IOException e) {
                    Logger.w(TAG, "Bozuk bir SignedPreKey yüklenemedi: " + entry.getKey(), e);
                }
            }
        }
        return results;
    }

    @Override
    public void storeSignedPreKey(int signedPreKeyId, SignedPreKeyRecord record) {
        String key = SIGNED_PREKEY_PREFIX + signedPreKeyId;
        String encodedRecord = Base64.encodeToString(record.serialize(), Base64.DEFAULT);
        preferences.edit().putString(key, encodedRecord).apply();
    }

    @Override
    public boolean containsSignedPreKey(int signedPreKeyId) {
        return preferences.contains(SIGNED_PREKEY_PREFIX + signedPreKeyId);
    }

    @Override
    public void removeSignedPreKey(int signedPreKeyId) {
        preferences.edit().remove(SIGNED_PREKEY_PREFIX + signedPreKeyId).apply();
    }

    // --- Oturum (Session) Metodları ---
    @Override
    public SessionRecord loadSession(SignalProtocolAddress address) {
        String key = SESSION_PREFIX + address.getName() + "_" + address.getDeviceId();
        String encodedRecord = preferences.getString(key, null);
        if (encodedRecord == null) return new SessionRecord();
        try {
            return new SessionRecord(Base64.decode(encodedRecord, Base64.DEFAULT));
        } catch (IOException e) {
            Logger.e(TAG, "Oturum yüklenirken hata.", e);
            return new SessionRecord();
        }
    }

    // --- Diğer Gerekli Metodlar ---
    // (Aynı kalıyorlar: getSubDeviceSessions, storeSession, containsSession, deleteSession, deleteAllSessions)

    // --- Kendi Yardımcı Metotlarımız (Robustness için) ---
    public void saveIdentityKeyPair(IdentityKeyPair identityKeyPair) {
        String encodedPair = Base64.encodeToString(identityKeyPair.serialize(), Base64.DEFAULT);
        preferences.edit().putString(IDENTITY_KEY_PAIR, encodedPair).apply();
    }

    public void saveRegistrationId(int registrationId) {
        preferences.edit().putInt(REGISTRATION_ID, registrationId).apply();
    }

    // YENİ: Aktif olan SignedPreKey'in ID'sini kaydeder. Bu, varsayımı ortadan kaldırır.
    public void saveActiveSignedPreKeyId(int keyId) {
        Logger.d(TAG, "Aktif SignedPreKey ID'si kaydediliyor: " + keyId);
        preferences.edit().putInt(ACTIVE_SIGNED_PREKEY_ID, keyId).apply();
    }

    // YENİ: Aktif SignedPreKey ID'sini döndürür.
    public int getActiveSignedPreKeyId() {
        return preferences.getInt(ACTIVE_SIGNED_PREKEY_ID, -1);
    }
}