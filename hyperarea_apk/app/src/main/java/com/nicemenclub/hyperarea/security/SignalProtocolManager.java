package com.nicemenclub.hyperarea.security;

import android.content.Context;
import android.util.Base64;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.network.ApiService;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.whispersystems.libsignal.IdentityKey;
import org.whispersystems.libsignal.IdentityKeyPair;
import org.whispersystems.libsignal.InvalidKeyException;
import org.whispersystems.libsignal.SessionBuilder;
import org.whispersystems.libsignal.SessionCipher;
import org.whispersystems.libsignal.SignalProtocolAddress;
import org.whispersystems.libsignal.ecc.Curve;
import org.whispersystems.libsignal.protocol.CiphertextMessage;
import org.whispersystems.libsignal.protocol.PreKeySignalMessage;
import org.whispersystems.libsignal.protocol.SignalMessage;
import org.whispersystems.libsignal.state.PreKeyBundle;
import org.whispersystems.libsignal.state.PreKeyRecord;
import org.whispersystems.libsignal.state.SignedPreKeyRecord;
import org.whispersystems.libsignal.util.KeyHelper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class SignalProtocolManager {
    private static final String TAG = "SignalProtocolManager";
    private final SharedPreferencesSignalProtocolStore store;
    private static SignalProtocolManager instance;
    private final Context context;
    private final ApiService apiService;
    private final KeyStoreManager keyStoreManager;
    private final ExecutorService backgroundExecutor = Executors.newSingleThreadExecutor();
    private static final Map<String, SignalProtocolManager> instances = new HashMap<>();

    // DÜZELTME: Constructor artık userId alıyor ve kullanıcıya özel store oluşturuyor.

    private SignalProtocolManager(Context context, String userId) {
        this.context = context.getApplicationContext();
        this.store = new SharedPreferencesSignalProtocolStore(context, userId);
        this.apiService = ApiService.getInstance(context);
        this.keyStoreManager = KeyStoreManager.getInstance(context);
        Logger.i(TAG, "Kullanıcıya özel SignalProtocolManager başlatıldı. UserID: " + userId);
    }

    public interface DecryptCallback {
        void onMessageDecrypted(String plaintext);
        void onDecryptionError(Exception e);
    }

    public static synchronized SignalProtocolManager getInstance(Context context, String userId) {
        if (userId == null || userId.isEmpty()) {
            Logger.e(TAG, "SignalProtocolManager.getInstance çağrısı için UserID gereklidir.");
            return null;
        }
        if (!instances.containsKey(userId)) {
            Logger.i(TAG, "Yeni bir SignalProtocolManager örneği oluşturuluyor. UserID: " + userId);
            instances.put(userId, new SignalProtocolManager(context, userId));
        }
        return instances.get(userId);
    }
    public static synchronized void removeInstance(String userId) {
        if (userId != null && instances.containsKey(userId)) {
            instances.remove(userId);
            Logger.i(TAG, "SignalProtocolManager örneği hafızadan kaldırıldı. UserID: " + userId);
        }
    }

    public KeyStoreManager getKeyStoreManager() {
        return keyStoreManager;
    }

    public int generateRegistrationId() {
        int regId = new Random().nextInt(16380) + 1;
        Logger.d(TAG, "Yeni kayıt ID'si (RegistrationId) oluşturuldu: " + regId);
        return regId;
    }
    public void clearAllKeys() {
        Logger.w(TAG, "Tüm yerel Signal Protocol anahtarları ve oturumları siliniyor.");
        store.clear();
    }
    // SignalProtocolManager.java

    // generateKeysAsJson metodunu silip yerine bunu koyun.
    public JSONObject registerAndGetKeysAsJson() throws Exception {
        Logger.i(TAG, "Anahtar kaydı ve JSON paket oluşturma süreci başlıyor...");
        try {
            IdentityKeyPair identityKeyPair;
            int registrationId;
            SignedPreKeyRecord signedPreKey;

            // 1. Anahtar var mı diye kontrol et.
            if (store.getIdentityKeyPair() == null || store.getLocalRegistrationId() == 0) {
                Logger.d(TAG, "Yerel depoda anahtar bulunamadı. YENİ ANAHTAR SETİ ÜRETİLİYOR...");

                // 2. Yoksa, YENİDEN OLUŞTUR VE KAYDET.
                identityKeyPair = KeyHelper.generateIdentityKeyPair();
                registrationId = KeyHelper.generateRegistrationId(false);
                signedPreKey = KeyHelper.generateSignedPreKey(identityKeyPair, new Random().nextInt(Integer.MAX_VALUE - 1));
                List<PreKeyRecord> preKeys = KeyHelper.generatePreKeys(new Random().nextInt(Integer.MAX_VALUE - 101), 100);

                store.saveIdentityKeyPair(identityKeyPair);
                store.saveRegistrationId(registrationId);
                store.storeSignedPreKey(signedPreKey.getId(), signedPreKey);
                store.saveActiveSignedPreKeyId(signedPreKey.getId());
                for (PreKeyRecord preKey : preKeys) {
                    store.storePreKey(preKey.getId(), preKey);
                }
                Logger.i(TAG, "Yeni anahtar seti yerel depoya başarıyla kaydedildi.");
            } else {
                // 3. Varsa, MEVCUT OLANI YÜKLE.
                Logger.d(TAG, "Mevcut anahtarlar yerel depodan yükleniyor...");
                identityKeyPair = store.getIdentityKeyPair();
                registrationId = store.getLocalRegistrationId();
                int activeSignedPreKeyId = store.getActiveSignedPreKeyId();
                if (activeSignedPreKeyId == -1) throw new IOException("Kritik Hata: Aktif SignedPreKey ID'si bulunamadı!");

                signedPreKey = store.loadSignedPreKey(activeSignedPreKeyId);
                if (signedPreKey == null) throw new IOException("Kritik Hata: Aktif SignedPreKey yüklenemedi!");
            }

            // 4. Her iki durumda da, artık anahtarların yüklü olduğundan eminiz. Sunucuya gönderilecek JSON'u hazırla.
            JSONObject keyBundle = new JSONObject();
            keyBundle.put("registrationId", registrationId);
            keyBundle.put("identityKey", Base64.encodeToString(identityKeyPair.getPublicKey().serialize(), Base64.NO_WRAP));

            JSONObject signedPreKeyJson = new JSONObject();
            signedPreKeyJson.put("keyId", signedPreKey.getId());
            signedPreKeyJson.put("publicKey", Base64.encodeToString(signedPreKey.getKeyPair().getPublicKey().serialize(), Base64.NO_WRAP));
            signedPreKeyJson.put("signature", Base64.encodeToString(signedPreKey.getSignature(), Base64.NO_WRAP));
            keyBundle.put("signedPreKey", signedPreKeyJson);

            // Sunucuya her zaman taze PreKey'ler gönderelim.
            List<PreKeyRecord> preKeysForServer = KeyHelper.generatePreKeys(new Random().nextInt(Integer.MAX_VALUE - 101), 100);
            for (PreKeyRecord preKey : preKeysForServer) {
                store.storePreKey(preKey.getId(), preKey);
            }

            JSONArray oneTimePreKeysJson = new JSONArray();
            for (PreKeyRecord preKey : preKeysForServer) {
                JSONObject preKeyJson = new JSONObject();
                preKeyJson.put("keyId", preKey.getId());
                preKeyJson.put("publicKey", Base64.encodeToString(preKey.getKeyPair().getPublicKey().serialize(), Base64.NO_WRAP));
                oneTimePreKeysJson.put(preKeyJson);
            }
            keyBundle.put("oneTimePreKeys", oneTimePreKeysJson);

            Logger.i(TAG, "Anahtar paketi JSON olarak başarıyla hazırlandı.");
            return keyBundle;

        } catch (Exception e) {
            Logger.e(TAG, "Signal anahtarları oluşturulurken/yüklenirken kritik hata.", e);
            throw e;
        }
    }
    public JSONObject generateKeysAsJson() throws Exception {
        Logger.i(TAG, "Signal Protocol anahtarları üretiliyor ve JSON paketine dönüştürülüyor.");
        try {
            IdentityKeyPair identityKeyPair;
            int registrationId;
            SignedPreKeyRecord signedPreKey;
            List<PreKeyRecord> preKeys;

            if (store.getIdentityKeyPair() == null) {
                Logger.d(TAG, "Yerel depoda anahtar bulunamadı. Yeni anahtar seti üretiliyor...");
                identityKeyPair = KeyHelper.generateIdentityKeyPair();

                registrationId = new SecureRandom().nextInt(16380) + 1;

                signedPreKey = KeyHelper.generateSignedPreKey(identityKeyPair, new Random().nextInt(Integer.MAX_VALUE - 1));
                preKeys = KeyHelper.generatePreKeys(new Random().nextInt(Integer.MAX_VALUE - 101), 100);

                // Tüm anahtarları ve ID'leri yerel depoya kaydet
                store.saveIdentityKeyPair(identityKeyPair);
                store.saveRegistrationId(registrationId);
                store.storeSignedPreKey(signedPreKey.getId(), signedPreKey);
                // YENİ: Hangi SignedPreKey'in aktif olduğunu kaydediyoruz. Bu en önemli adım.
                store.saveActiveSignedPreKeyId(signedPreKey.getId());
                for (PreKeyRecord preKey : preKeys) {
                    store.storePreKey(preKey.getId(), preKey);
                }
                Logger.i(TAG, "Yeni anahtar seti yerel depoya başarıyla kaydedildi.");
            } else {
                Logger.d(TAG, "Mevcut anahtarlar yerel depodan yükleniyor...");
                identityKeyPair = store.getIdentityKeyPair();
                registrationId = store.getLocalRegistrationId();
                preKeys = store.loadPreKeys();

                // DÜZELTME: Aktif SignedPreKey'i ID ile yüklüyoruz. .get(0) varsayımı KALDIRILDI.
                int activeSignedPreKeyId = store.getActiveSignedPreKeyId();
                if (activeSignedPreKeyId == -1) {
                    throw new IOException("Kritik Hata: Aktif SignedPreKey ID'si bulunamadı!");
                }
                signedPreKey = store.loadSignedPreKey(activeSignedPreKeyId);
                if (signedPreKey == null) {
                    throw new IOException("Kritik Hata: Aktif SignedPreKey (ID: " + activeSignedPreKeyId + ") yüklenemedi!");
                }
            }

            // Sunucuya gönderilecek JSON paketini oluştur.
            JSONObject keyBundle = new JSONObject();
            keyBundle.put("registrationId", registrationId);
            keyBundle.put("identityKey", Base64.encodeToString(identityKeyPair.getPublicKey().serialize(), Base64.NO_WRAP));

            JSONObject signedPreKeyJson = new JSONObject();
            signedPreKeyJson.put("keyId", signedPreKey.getId());
            signedPreKeyJson.put("publicKey", Base64.encodeToString(signedPreKey.getKeyPair().getPublicKey().serialize(), Base64.NO_WRAP));
            signedPreKeyJson.put("signature", Base64.encodeToString(signedPreKey.getSignature(), Base64.NO_WRAP));
            keyBundle.put("signedPreKey", signedPreKeyJson);

            JSONArray oneTimePreKeysJson = new JSONArray();
            for (PreKeyRecord preKey : preKeys) {
                JSONObject preKeyJson = new JSONObject();
                preKeyJson.put("keyId", preKey.getId());
                preKeyJson.put("publicKey", Base64.encodeToString(preKey.getKeyPair().getPublicKey().serialize(), Base64.NO_WRAP));
                oneTimePreKeysJson.put(preKeyJson);
            }
            keyBundle.put("oneTimePreKeys", oneTimePreKeysJson);

            Logger.i(TAG, "Anahtar paketi JSON olarak başarıyla hazırlandı.");
            return keyBundle;

        } catch (Exception e) {
            Logger.e(TAG, "Signal anahtarları oluşturulurken veya JSON'a dönüştürülürken kritik hata.", e);
            throw e;
        }
    }
    public void generateAndRegisterKeys(int registrationId) {
        Logger.i(TAG, "Signal Protocol anahtarlarını üretme ve kaydetme süreci başlatıldı.");
        try {
            if (store.getIdentityKeyPair() != null) {
                Logger.i(TAG, "Signal anahtarları zaten mevcut, işlem atlanıyor.");
                return;
            }
            Logger.d(TAG, "Yeni Signal Protocol anahtarları üretiliyor...");

            IdentityKeyPair identityKeyPair = KeyHelper.generateIdentityKeyPair();
            SignedPreKeyRecord signedPreKey = KeyHelper.generateSignedPreKey(identityKeyPair, 0);
            List<PreKeyRecord> preKeys = KeyHelper.generatePreKeys(0, 100);

            store.saveIdentityKeyPair(identityKeyPair);
            store.saveRegistrationId(registrationId);
            store.storeSignedPreKey(signedPreKey.getId(), signedPreKey);
            for (PreKeyRecord preKey : preKeys) {
                store.storePreKey(preKey.getId(), preKey);
            }
            Logger.i(TAG, "Anahtarlar cihaza (yerel depoya) başarıyla kaydedildi.");
            Logger.d(TAG, "Anahtarlar sunucuya kaydedilmek üzere JSON paketine dönüştürülüyor...");

            JSONObject keyBundle = new JSONObject();
            keyBundle.put("registrationId", registrationId);
            keyBundle.put("identityKey", Base64.encodeToString(identityKeyPair.getPublicKey().serialize(), Base64.NO_WRAP));

            JSONObject signedPreKeyJson = new JSONObject();
            signedPreKeyJson.put("keyId", signedPreKey.getId());
            signedPreKeyJson.put("publicKey", Base64.encodeToString(signedPreKey.getKeyPair().getPublicKey().serialize(), Base64.NO_WRAP));
            signedPreKeyJson.put("signature", Base64.encodeToString(signedPreKey.getSignature(), Base64.NO_WRAP));
            keyBundle.put("signedPreKey", signedPreKeyJson);

            JSONArray oneTimePreKeysJson = new JSONArray();
            for (PreKeyRecord preKey : preKeys) {
                JSONObject preKeyJson = new JSONObject();
                preKeyJson.put("keyId", preKey.getId());
                preKeyJson.put("publicKey", Base64.encodeToString(preKey.getKeyPair().getPublicKey().serialize(), Base64.NO_WRAP));
                oneTimePreKeysJson.put(preKeyJson);
            }
            keyBundle.put("oneTimePreKeys", oneTimePreKeysJson);

            Logger.d(TAG, "Anahtarlar sunucuya kaydedilmek üzere API'ye gönderiliyor...");
            apiService.registerSignalKeys(keyBundle,
                    response -> Logger.i(TAG, "Signal anahtarları sunucuya başarıyla kaydedildi."),
                    error -> Logger.e(TAG, "Signal anahtarları sunucuya kaydedilemedi.", error)
            );

        } catch (Exception e) {
            Logger.e(TAG, "Signal anahtarları oluşturulurken veya kaydedilirken kritik bir hata oluştu.", e);
        }
    }



    public void encryptMessageForAllDevices(String recipientUserId, String plainTextContent, ApiService.Callback<List<MessagePacket>> callback) {
        Logger.i(TAG, "'" + recipientUserId + "' kullanıcısının tüm cihazları için mesaj şifrelenecek. Anahtar paketleri isteniyor...");

        final IdentityKeyPair ourIdentityKeyPair = store.getIdentityKeyPair();
        if (ourIdentityKeyPair == null) {
            Logger.e(TAG, "KRİTİK HATA: Mesaj şifrelenemiyor çünkü göndericinin (bizim) kimlik anahtarı bulunamadı!");
            callback.onError(new IllegalStateException("Gönderici kimlik anahtarı yüklenemedi. Lütfen tekrar giriş yapın."));
            return; // İşlemi burada sonlandır
        }

        apiService.getKeyBundlesForUser(recipientUserId,
                response -> {
                    try {
                        JSONArray devices = response.getJSONArray("devices");
                        Logger.i(TAG, "'" + recipientUserId + "' için " + devices.length() + " adet aktif cihaz bulundu.");
                        if (devices.length() == 0) {
                            throw new Exception("Kullanıcının mesaj gönderilecek aktif bir cihazı bulunamadı.");
                        }

                        List<MessagePacket> encryptedPackets = new ArrayList<>();

                        for (int i = 0; i < devices.length(); i++) {
                            JSONObject deviceBundle = devices.getJSONObject(i);
                            String deviceId = deviceBundle.getString("deviceId");

                            // DÜZELTME: Signal kütüphanesi deviceId olarak bir SAYI bekliyor.
                            // Sunucudan gelen ve sayısal olan 'registrationId'yi kullanacağız.
                            // LOG: NumberFormatException hatasını çözmek için SignalProtocolAddress'e
                            // 'deviceId' yerine 'registrationId' gönderiliyor.
                            int registrationId = deviceBundle.getInt("registrationId");

                            Logger.d(TAG, "Cihaz " + deviceId + " (RegID: " + registrationId + ") için şifreleme başlıyor...");

                            // Hatanın olduğu yer burasıydı. Artık doğru parametreyi kullanıyoruz.
                            SignalProtocolAddress recipientAddress = new SignalProtocolAddress(recipientUserId, registrationId);

                            if (!store.containsSession(recipientAddress)) {
                                Logger.i(TAG, "Cihaz " + deviceId + " için mevcut oturum bulunamadı, yeni bir oturum kuruluyor.");
                                PreKeyBundle preKeyBundle = parsePreKeyBundle(deviceBundle);
                                SessionBuilder sessionBuilder = new SessionBuilder(store, recipientAddress);
                                sessionBuilder.process(preKeyBundle);
                                Logger.d(TAG, "Cihaz " + deviceId + " için yeni oturum başarıyla kuruldu.");
                            }

                            SessionCipher sessionCipher = new SessionCipher(store, recipientAddress);
                            CiphertextMessage ciphertext = sessionCipher.encrypt(plainTextContent.getBytes(StandardCharsets.UTF_8));

                            JSONObject ciphertextJson = new JSONObject();
                            ciphertextJson.put("type", ciphertext.getType());
                            ciphertextJson.put("body", Base64.encodeToString(ciphertext.serialize(), Base64.DEFAULT));
                            ciphertextJson.put("registrationId", store.getLocalRegistrationId());

                            encryptedPackets.add(new MessagePacket(deviceId, ciphertextJson));
                            Logger.d(TAG, "Cihaz " + deviceId + " için şifreleme başarıyla tamamlandı.");
                        }
                        callback.onSuccess(encryptedPackets);
                    } catch (Exception e) {
                        Logger.e(TAG, "Çoklu cihaz şifrelemesi sırasında bir istisna oluştu.", e);
                        callback.onError(e);
                    }
                },
                error -> {
                    Logger.e(TAG, "'" + recipientUserId + "' için anahtar paketleri alınamadı.", error);
                    callback.onError(error);
                }
        );
    }

    private PreKeyBundle parsePreKeyBundle(JSONObject deviceBundle) throws InvalidKeyException, JSONException, IOException {
        Logger.d(TAG, "Sunucudan gelen PreKeyBundle JSON'dan ayrıştırılıyor...");

        // LOG: Gelen tam JSON verisini loglayarak 'identityKey'in gelip gelmediğini görelim.
        Logger.d(TAG, "Gelen KeyBundle: " + deviceBundle.toString(2));

        int registrationId = deviceBundle.getInt("registrationId");

        // Hatanın olduğu yer burasıydı. Gelen veride bu alan olmalı.
        byte[] identityKeyBytes = Base64.decode(deviceBundle.getString("identityKey"), Base64.DEFAULT);

        JSONObject signedPreKeyJson = deviceBundle.getJSONObject("signedPreKey");
        int signedPreKeyId = signedPreKeyJson.getInt("keyId");
        byte[] signedPreKeyPublicBytes = Base64.decode(signedPreKeyJson.getString("publicKey"), Base64.DEFAULT);
        byte[] signedPreKeySignatureBytes = Base64.decode(signedPreKeyJson.getString("signature"), Base64.DEFAULT);

        JSONObject oneTimePreKeyJson = deviceBundle.optJSONObject("oneTimePreKey");
        int oneTimePreKeyId = oneTimePreKeyJson != null ? oneTimePreKeyJson.getInt("keyId") : -1;
        byte[] oneTimePreKeyPublicBytes = oneTimePreKeyJson != null ? Base64.decode(oneTimePreKeyJson.getString("publicKey"), Base64.DEFAULT) : null;

        Logger.d(TAG, "PreKeyBundle ayrıştırma tamamlandı. Oturum oluşturulacak.");
        return new PreKeyBundle(
                registrationId,
                registrationId,
                oneTimePreKeyId,
                oneTimePreKeyPublicBytes != null ? Curve.decodePoint(oneTimePreKeyPublicBytes, 0) : null,
                signedPreKeyId,
                Curve.decodePoint(signedPreKeyPublicBytes, 0),
                signedPreKeySignatureBytes,
                new IdentityKey(identityKeyBytes, 0)
        );
    }
    public void decryptMessageAsync(String senderUserId, int senderDeviceId, String ciphertext, DecryptCallback callback) {
        backgroundExecutor.execute(() -> {
            Logger.d(TAG, senderUserId + " kullanıcısından (" + senderDeviceId + " nolu cihaz) gelen mesajın şifresini çözme işlemi arkaplanda başlatıldı.");
            try {
                JSONObject ciphertextJson = new JSONObject(ciphertext);
                SignalProtocolAddress senderAddress = new SignalProtocolAddress(senderUserId, senderDeviceId);
                SessionCipher sessionCipher = new SessionCipher(store, senderAddress);
                byte[] decryptedBytes;

                int type = ciphertextJson.getInt("type");
                byte[] body = Base64.decode(ciphertextJson.getString("body"), Base64.DEFAULT);

                if (type == CiphertextMessage.PREKEY_TYPE) {
                    Logger.d(TAG, "Mesaj türü: PreKeySignalMessage (yeni oturum).");
                    PreKeySignalMessage message = new PreKeySignalMessage(body);
                    decryptedBytes = sessionCipher.decrypt(message);
                } else {
                    Logger.d(TAG, "Mesaj türü: SignalMessage (mevcut oturum).");
                    SignalMessage message = new SignalMessage(body);
                    decryptedBytes = sessionCipher.decrypt(message);
                }

                String plaintext = new String(decryptedBytes, StandardCharsets.UTF_8);

                Logger.i(TAG, "Mesaj başarıyla çözüldü. İçerik callback ile gönderiliyor.");
                callback.onMessageDecrypted(plaintext);

            } catch (Exception e) {
                Logger.e(TAG, "Mesaj şifresi çözülürken bir hata oluştu.", e);
                callback.onDecryptionError(e);
            }
        });
    }
}
