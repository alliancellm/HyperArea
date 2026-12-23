package com.nicemenclub.hyperarea.database;

import android.content.Context;
import androidx.room.Room;
import com.nicemenclub.hyperarea.core.Logger; // Logger sınıfını import ediyoruz
import com.nicemenclub.hyperarea.security.KeyStoreManager;

import net.sqlcipher.database.SupportFactory;

import java.util.HashMap;
import java.util.Map;

/**
 * Room veritabanı örneklerini yöneten, SQLCipher ile şifreleme sağlayan
 * ve tüm işlemleri profesyonel bir şekilde loglayan sınıf.
 */
public class DatabaseManager {
    private static final String TAG = "DatabaseManager";

    private static volatile MessageDatabase messageDbInstance;
    private static volatile SettingsDatabase settingsDbInstance;

    private static final String MESSAGE_DB_NAME = "msg.db";
    private static final String SETTINGS_DB_NAME = "settings.db";

    private static final Map<String, MessageDatabase> messageDbInstances = new HashMap<>();

    // Ayarlar veritabanı ortak kalabilir, sorun değil.


    /**
     * MessageDatabase için singleton bir örnek (instance) döndürür.
     * Örnek mevcut değilse, SQLCipher anahtarıyla yeni bir tane oluşturur.
     * @param context Uygulama context'i.
     * @return MessageDatabase örneği veya hata durumunda null.
     */
    public static synchronized MessageDatabase getMessageDatabase(final Context context) {
        Logger.d(TAG, "getMessageDatabase çağrıldı.");

        if (context == null) {
            Logger.e(TAG, "MessageDatabase alınamıyor: Context null.");
            return null;
        }

        if (messageDbInstance == null) {
            Logger.i(TAG, "MessageDatabase örneği null. Yeni bir tane oluşturuluyor...");
            try {
                byte[] key = KeyStoreManager.getInstance(context).getDbKey(MESSAGE_DB_NAME);
                if (key == null || key.length == 0) {
                    Logger.e(TAG, "KRİTİK HATA: MessageDatabase için geçerli bir anahtar alınamadı. Başlatma başarısız.");
                    return null;
                }
                messageDbInstance = Room.databaseBuilder(context.getApplicationContext(),
                                MessageDatabase.class, MESSAGE_DB_NAME)
                        .openHelperFactory(new SupportFactory(key))
                        .fallbackToDestructiveMigration()
                        .build();
                Logger.i(TAG, "MessageDatabase örneği başarıyla oluşturuldu.");
            } catch (Exception e) {
                Logger.e(TAG, "MessageDatabase örneği oluşturulurken veya açılırken hata oluştu.", e);
                // Hata durumunda null döndürerek uygulamanın çökmesini engelleyebiliriz.
                return null;
            }
        } else {
            Logger.d(TAG, "Mevcut MessageDatabase örneği döndürülüyor.");
        }
        return messageDbInstance;
    }

    /**
     * SettingsDatabase için singleton bir örnek (instance) döndürür.
     * Örnek mevcut değilse, SQLCipher anahtarıyla yeni bir tane oluşturur.
     * @param context Uygulama context'i.
     * @return SettingsDatabase örneği veya hata durumunda null.
     */
    public static synchronized SettingsDatabase getSettingsDatabase(final Context context) {
        Logger.d(TAG, "getSettingsDatabase çağrıldı.");

        if (context == null) {
            Logger.e(TAG, "SettingsDatabase alınamıyor: Context null.");
            return null;
        }

        if (settingsDbInstance == null) {
            Logger.i(TAG, "SettingsDatabase örneği null. Yeni bir tane oluşturuluyor...");
            try {
                byte[] key = KeyStoreManager.getInstance(context).getDbKey(SETTINGS_DB_NAME);
                if (key == null || key.length == 0) {
                    Logger.e(TAG, "KRİTİK HATA: SettingsDatabase için geçerli bir anahtar alınamadı. Başlatma başarısız.");
                    return null;
                }
                settingsDbInstance = Room.databaseBuilder(context.getApplicationContext(),
                                SettingsDatabase.class, SETTINGS_DB_NAME)
                        .openHelperFactory(new SupportFactory(key))
                        .fallbackToDestructiveMigration()
                        .build();
                Logger.i(TAG, "SettingsDatabase örneği başarıyla oluşturuldu.");
            } catch (Exception e) {
                Logger.e(TAG, "SettingsDatabase örneği oluşturulurken veya açılırken hata oluştu.", e);
                return null;
            }
        } else {
            Logger.d(TAG, "Mevcut SettingsDatabase örneği döndürülüyor.");
        }
        return settingsDbInstance;
    }
    /**
     * Belirtilen kullanıcı ID'si için MessageDatabase örneğini döndürür.
     * Her kullanıcı için ayrı bir .db dosyası ve şifreleme anahtarı oluşturur/yönetir.
     * @param context Uygulama context'i.
     * @param userId Veritabanı örneği alınacak olan kullanıcının ID'si.
     * @return MessageDatabase örneği veya hata durumunda null.
     */
    public static synchronized MessageDatabase getMessageDatabase(final Context context, final String userId) {
        Logger.d(TAG, "Kullanıcıya özel MessageDatabase isteniyor. UserID: " + userId);

        if (userId == null || userId.isEmpty()) {
            Logger.e(TAG, "MessageDatabase alınamıyor: Kullanıcı ID'si boş olamaz.");
            return null;
        }

        // Eğer bu kullanıcı için zaten açık bir veritabanı varsa, onu döndür.
        if (messageDbInstances.containsKey(userId)) {
            Logger.d(TAG, "Mevcut MessageDatabase örneği önbellekten döndürülüyor.");
            return messageDbInstances.get(userId);
        }

        // Yoksa, yeni bir tane oluştur.
        Logger.i(TAG, "Yeni MessageDatabase örneği oluşturuluyor. UserID: " + userId);
        try {
            String dbName = "msg_" + userId + ".db";
            byte[] key = KeyStoreManager.getInstance(context).getDbKey(dbName);
            if (key == null || key.length == 0) {
                Logger.e(TAG, "KRİTİK HATA: MessageDatabase için geçerli bir anahtar alınamadı.");
                return null;
            }

            MessageDatabase dbInstance = Room.databaseBuilder(context.getApplicationContext(),
                            MessageDatabase.class, dbName)
                    .openHelperFactory(new SupportFactory(key))
                    .fallbackToDestructiveMigration()
                    .build();

            // Yeni oluşturulan örneği haritaya ekle.
            messageDbInstances.put(userId, dbInstance);
            Logger.i(TAG, "MessageDatabase örneği başarıyla oluşturuldu ve önbelleğe eklendi.");
            return dbInstance;

        } catch (Exception e) {
            Logger.e(TAG, "MessageDatabase örneği oluşturulurken hata oluştu.", e);
            return null;
        }
    }
    /**
     * Belirtilen kullanıcıya ait veritabanı bağlantısını kapatır ve önbellekten kaldırır.
     * Bu, 'Çıkış Yap' sırasında çağrılmalıdır.
     * @param userId Kapatılacak veritabanının sahibi olan kullanıcı ID'si.
     */
    public static synchronized void closeDatabaseForUser(String userId) {
        if (userId != null && messageDbInstances.containsKey(userId)) {
            Logger.i(TAG, "Veritabanı bağlantısı kapatılıyor. UserID: " + userId);
            MessageDatabase db = messageDbInstances.get(userId);
            if (db != null && db.isOpen()) {
                db.close();
            }
            messageDbInstances.remove(userId);
            Logger.i(TAG, "Veritabanı bağlantısı kapatıldı ve önbellekten kaldırıldı.");
        }
    }
    /**
     * Tüm aktif veritabanı bağlantılarını kapatır ve bellekten temizler.
     * Bu metot, kullanıcı çıkışı veya uygulama sonlandırıldığında çağrılmalıdır.
     */
    public static void closeDatabases() {
        Logger.i(TAG, "closeDatabases çağrıldı. Tüm aktif veritabanı bağlantıları kapatılıyor...");

        if (messageDbInstance != null) {
            try {
                Logger.d(TAG, "MessageDatabase kapatılıyor...");
                messageDbInstance.close();
                Logger.i(TAG, "MessageDatabase başarıyla kapatıldı.");
            } catch (Exception e) {
                Logger.e(TAG, "MessageDatabase kapatılırken hata oluştu.", e);
            } finally {
                messageDbInstance = null;
            }
        }

        if (settingsDbInstance != null) {
            try {
                Logger.d(TAG, "SettingsDatabase kapatılıyor...");
                settingsDbInstance.close();
                Logger.i(TAG, "SettingsDatabase başarıyla kapatıldı.");
            } catch (Exception e) {
                Logger.e(TAG, "SettingsDatabase kapatılırken hata oluştu.", e);
            } finally {
                settingsDbInstance = null;
            }
        }
        Logger.i(TAG, "Tüm veritabanı bağlantılarının kapatılma işlemi tamamlandı.");
    }
}

