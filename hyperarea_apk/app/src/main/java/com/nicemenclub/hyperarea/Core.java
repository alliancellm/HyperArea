package com.nicemenclub.hyperarea;

import android.app.Application;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.LogLevel;
import com.nicemenclub.hyperarea.core.SettingsManager;
import com.nicemenclub.hyperarea.security.AuthHelper;
import com.nicemenclub.hyperarea.security.KeyStoreManager;
import java.security.PrivateKey;

public class Core extends Application {

    private static final String TAG = "CoreApplication";

    @Override
    public void onCreate() {
        super.onCreate();

        Logger.initialize(this, LogLevel.DEBUG);
        Logger.i(TAG, "=============================================");
        Logger.i(TAG, "Uygulama Başlatılıyor...");
        Logger.i(TAG, "=============================================");

        try {
            SettingsManager.initialize(this);
            Logger.i(TAG, "SettingsManager başarıyla başlatıldı.");

            Logger.d(TAG, "Kimlik doğrulama altyapısı hazırlanıyor...");
            KeyStoreManager keyStoreManager = KeyStoreManager.getInstance(this);

            // Not: Bu kısım, bir oturum varsa privateKey'i yüklemek için bir deneme yapar.
            // Asıl AuthHelper.initialize çağrısı, login/session restore sonrası JsBridge'de yapılır.
            String userId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
            if (userId != null && !userId.isEmpty()) {
                String alias = keyStoreManager.getDeviceSignatureAlias(userId);
                PrivateKey privateKey = keyStoreManager.getRsaPrivateKey(alias);
                if (privateKey != null) {
                    AuthHelper.initialize(privateKey);
                    Logger.i(TAG, "AuthHelper, mevcut oturumun RSA anahtarları ile başlangıçta yüklendi.");
                } else {
                    Logger.w(TAG, "Oturum var ama RSA private key bulunamadı. Muhtemelen çıkış yapılmış.");
                }
            }
            Logger.i(TAG, "Çekirdek servisler başlangıç için hazır.");

        } catch (Exception e) {
            Logger.e(TAG, "Uygulama başlatılırken KRİTİK BİR HATA oluştu!", e);
        }
    }
}