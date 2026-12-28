package com.nicemenclub.hyperarea;

import android.app.Application;
import com.nicemenclub.hyperarea.core.ClientConfig;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.LogLevel;
import com.nicemenclub.hyperarea.core.Settings;
import com.nicemenclub.hyperarea.security.RSAManager;
import com.nicemenclub.hyperarea.security.SecureMessenger;

public class Core extends Application {
    private static boolean isAppInForeground = false;
    private static SecureMessenger secureMessengerInstance;

    public static boolean isAppInForeground() {
        return isAppInForeground;
    }

    public static void setAppInForeground(boolean status) {
        isAppInForeground = status;
    }

    // SecureMessenger nesnesini dışarıya açan metot
    public static SecureMessenger getSecureMessenger() {
        return secureMessengerInstance;
    }

    @Override
    public void onCreate() {
        super.onCreate();

        Logger.initialize(this, LogLevel.DEBUG);
        Logger.i("Core", "Uygulama başlatılıyor...");

        Settings.initialize(this);

        try {
            RSAManager rsaManager = new RSAManager(this);
            // SecureMessenger nesnesini burada bir kere oluştur
            secureMessengerInstance = new SecureMessenger(rsaManager.getPrivateKey());

            ClientConfig.setUserUID(Settings.getCurrent().getUserUID().getValue());
            ClientConfig.setRsaPublicKey(rsaManager.getPublicKeyXml());

            Logger.i("Core", "Tüm başlangıç servisleri başarıyla yüklendi.");

        } catch (Exception e) {
            Logger.e("Core", "Uygulama başlatılırken KRİTİK GÜVENLİK HATASI!", e);
        }
    }
}