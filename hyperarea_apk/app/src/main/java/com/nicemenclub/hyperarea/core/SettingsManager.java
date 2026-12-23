package com.nicemenclub.hyperarea.core;

import android.content.Context;
import android.content.SharedPreferences;
import com.nicemenclub.hyperarea.core.Logger; // Logger sınıfını import ediyoruz

import java.util.Set;

/**
 * SharedPreferences işlemlerini yöneten, başlatma kontrolü yapan
 * ve tüm işlemleri profesyonel bir şekilde Türkçe olarak loglayan yardımcı sınıf.
 */
public final class SettingsManager {

    private static final String TAG = "SettingsManager";
    private static final String PREFS_NAME = "HyperAreaSettings";
    public static final String KEY_USER_UID = "userUID";
    public static final String KEY_USER_EMAIL = "userEmail";
    public static final String KEY_DEVICE_ID = "deviceId";
    public static final String KEY_SERVER_URL = "serverUrl";
    public static final String KEY_REG_ID = "regId";


    private static volatile SharedPreferences sharedPreferences;
    private static final Object lock = new Object();

    private SettingsManager() {
        // Bu sınıfın örneklenmesini engelle
    }

    /**
     * SettingsManager'ı uygulama context'i ile başlatır.
     * Bu metot, diğer metotlar çağrılmadan önce en az bir kez çalıştırılmalıdır.
     * @param context Uygulama context'i.
     */
    public static void initialize(Context context) {
        if (sharedPreferences == null) {
            synchronized (lock) {
                if (sharedPreferences == null) {
                    if (context != null) {
                        Logger.i(TAG, "SettingsManager başlatılıyor...");
                        sharedPreferences = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                        Logger.i(TAG, "SettingsManager başarıyla başlatıldı.");
                    } else {
                        Logger.e(TAG, "Başlatma başarısız: Context null olamaz.");
                    }
                }
            }
        }
    }

    /**
     * SharedPreferences örneğinin başlatılıp başlatılmadığını kontrol eder.
     * Başlatılmadıysa IllegalStateException fırlatır.
     */
    private static void checkInitialization() {
        if (sharedPreferences == null) {
            Logger.e(TAG, "KRİTİK HATA: SettingsManager başlatılmadı. Önce initialize() metodunu çağırın.");
            throw new IllegalStateException("SettingsManager henüz başlatılmadı. Lütfen initialize() metodunu çağırın.");
        }
    }

    public static void setString(String key, String value) {
        try {
            checkInitialization();
            sharedPreferences.edit().putString(key, value).apply();
            Logger.d(TAG, "'" + key + "' anahtarı için string ayarlandı.");
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için string ayarlanırken hata oluştu.", e);
        }
    }

    public static String getString(String key, String defaultValue) {
        try {
            checkInitialization();
            Logger.d(TAG, "'" + key + "' anahtarı için string alınıyor.");
            return sharedPreferences.getString(key, defaultValue);
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için string alınırken hata oluştu.", e);
            return defaultValue;
        }
    }

    public static void setBoolean(String key, boolean value) {
        try {
            checkInitialization();
            sharedPreferences.edit().putBoolean(key, value).apply();
            Logger.d(TAG, "'" + key + "' anahtarı için boolean '" + value + "' olarak ayarlandı.");
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için boolean ayarlanırken hata oluştu.", e);
        }
    }

    public static boolean getBoolean(String key, boolean defaultValue) {
        try {
            checkInitialization();
            Logger.d(TAG, "'" + key + "' anahtarı için boolean alınıyor.");
            return sharedPreferences.getBoolean(key, defaultValue);
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için boolean alınırken hata oluştu.", e);
            return defaultValue;
        }
    }

    public static void setInt(String key, int value) {
        try {
            checkInitialization();
            sharedPreferences.edit().putInt(key, value).apply();
            Logger.d(TAG, "'" + key + "' anahtarı için int '" + value + "' olarak ayarlandı.");
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için int ayarlanırken hata oluştu.", e);
        }
    }

    public static int getInt(String key, int defaultValue) {
        try {
            checkInitialization();
            Logger.d(TAG, "'" + key + "' anahtarı için int alınıyor.");
            return sharedPreferences.getInt(key, defaultValue);
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için int alınırken hata oluştu.", e);
            return defaultValue;
        }
    }

    public static void setStringSet(String key, Set<String> values) {
        try {
            checkInitialization();
            sharedPreferences.edit().putStringSet(key, values).apply();
            Logger.d(TAG, "'" + key + "' anahtarı için string seti ayarlandı.");
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için string seti ayarlanırken hata oluştu.", e);
        }
    }

    public static Set<String> getStringSet(String key, Set<String> defaultValues) {
        try {
            checkInitialization();
            Logger.d(TAG, "'" + key + "' anahtarı için string seti alınıyor.");
            return sharedPreferences.getStringSet(key, defaultValues);
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı için string seti alınırken hata oluştu.", e);
            return defaultValues;
        }
    }

    public static void remove(String key) {
        try {
            checkInitialization();
            sharedPreferences.edit().remove(key).apply();
            Logger.i(TAG, "'" + key + "' anahtarı için değer kaldırıldı.");
        } catch (Exception e) {
            Logger.e(TAG, "'" + key + "' anahtarı kaldırılırken hata oluştu.", e);
        }
    }

    /**
     * Tüm ayarları temizler. Bu işlem geri alınamaz.
     */
    public static void clearAll() {
        try {
            checkInitialization();
            sharedPreferences.edit().clear().apply();
            Logger.w(TAG, "Tüm ayarlar temizlendi! Bu işlem geri alınamaz.");
        } catch (Exception e) {
            Logger.e(TAG, "Tüm ayarlar temizlenirken hata oluştu.", e);
        }
    }
}

