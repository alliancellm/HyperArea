package com.nicemenclub.hyperarea;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;

import com.android.volley.Request;
import com.android.volley.RequestQueue;
import com.android.volley.toolbox.JsonObjectRequest;
import com.android.volley.toolbox.Volley;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import com.nicemenclub.hyperarea.core.MessageQueue;
import com.nicemenclub.hyperarea.core.NotificationHelper;
import com.nicemenclub.hyperarea.utils.MessageProcessor;

import org.json.JSONException;
import org.json.JSONObject;

public class PushService extends FirebaseMessagingService {

    private static final String TAG = "PushService";
    public static final String EXTRA_MESSAGE_CONTENT = "messageContent";

    /**
     * Uygulama ÖN PLANDA açıkken bildirim gelirse bu metod tetiklenir.
     */
    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        Log.d(TAG, "From: " + remoteMessage.getFrom());

        if (remoteMessage.getNotification() != null)
            {
            String encryptedJsonMessage = remoteMessage.getNotification().getBody();
            Log.d(TAG, "Notification Message Title: " + remoteMessage.getNotification().getTitle());
            Log.d(TAG, "Notification Message Body: " + remoteMessage.getNotification().getBody());
            MessageQueue.addMessage(encryptedJsonMessage);
                showIncomingMessageNotification(encryptedJsonMessage);
        }
    }
    private void showIncomingMessageNotification(String message) {
        MessageProcessor.ProcessedMessage processedMessage = MessageProcessor.process(this, message);
        String notificationText = "New message received!";
        String notificationTitle = "New Message";

        if (processedMessage != null) {
            notificationTitle = processedMessage.senderName;
            notificationText = processedMessage.content;
        }

        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        intent.putExtra(EXTRA_MESSAGE_CONTENT, message);

        // NotificationHelper sınıfını kullanarak heads-up bildirim göster
        NotificationHelper.showHeadsUpNotification(this, notificationTitle, notificationText, intent);
    }

    /**
     * Cihazın token'ı değiştiğinde veya ilk oluşturulduğunda bu metod tetiklenir.
     * BU, ARKA PLANDA BİLE ÇALIŞIR.
     */
    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        Log.d(TAG, "Yeni token üretildi (servis tarafından): " + token);

        Log.d(TAG, "Yeni token üretildi (servis): " + token);

        // MainActivity'e doğrudan erişmek YERİNE, uygulama içine bir "duyuru" (broadcast) gönderiyoruz.
        Intent intent = new Intent("FCM_NEW_TOKEN_ACTION"); // Bu bizim özel aksiyon adımız.
        intent.putExtra("token", token);
        LocalBroadcastManager.getInstance(this).sendBroadcast(intent);

        Log.i(TAG, "Yeni token için yerel duyuru gönderildi.");
    }

}