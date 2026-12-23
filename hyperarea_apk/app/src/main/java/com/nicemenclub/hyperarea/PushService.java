package com.nicemenclub.hyperarea;// PushService.java

import android.content.Intent;
import android.os.Build;

import androidx.annotation.NonNull;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import com.nicemenclub.hyperarea.MainActivity;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.NotificationHelper;
import com.nicemenclub.hyperarea.network.SocketService; // SocketService'i import et

import java.util.Map;

public class PushService extends FirebaseMessagingService {

    private static final String TAG = "PushService";

    // PushService.java

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        Logger.i(TAG, "FCM'den yeni bir mesaj alındı.");

        // Artık tüm mesajlarımızda 'notification' ve 'data' alanı olacak.
        if (remoteMessage.getData().size() > 0) {
            Map<String, String> data = remoteMessage.getData();
            Logger.i(TAG, "FCM data payload alındı. Tip: " + data.get("type"));

            if ("newMessage".equals(data.get("type"))) {
                Logger.d(TAG, "Yeni mesaj için uyandırma çağrısı. Geçici SocketService tetikleniyor...");
                Intent serviceIntent = new Intent(this, SocketService.class);
                startService(serviceIntent); // ForegroundService değil, normal servis başlatıyoruz.
            }
            // 2. KULLANICIYA BİLDİRİM GÖSTER (Eğer uygulama arka plandaysa)
            // Bu kod, zaten çalışan AppState kontrolü sayesinde sadece uygulama odakta değilken çalışacak.
            if (remoteMessage.getNotification() != null) {
                String title = remoteMessage.getNotification().getTitle();
                String body = remoteMessage.getNotification().getBody();
                String chatId = data.get("chatId");

                // Bildirime tıklandığında doğru sohbeti açmak için Intent
                Intent intent = new Intent(this, MainActivity.class);
                intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
                intent.putExtra("chatId", chatId);

                NotificationHelper.showHeadsUpNotification(this, title, body, intent);
            }
        }
    }
    }



