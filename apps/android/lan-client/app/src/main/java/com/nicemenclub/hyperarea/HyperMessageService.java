package com.nicemenclub.hyperarea;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import com.nicemenclub.hyperarea.connection.TcpServer;
import com.nicemenclub.hyperarea.Core;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.MessageQueue;
import com.nicemenclub.hyperarea.core.NotificationHelper;
import com.nicemenclub.hyperarea.utils.MessageProcessor;

import java.io.IOException;

public class HyperMessageService extends Service {

    private static final String FOREGROUND_CHANNEL_ID = "HyperAreaForegroundChannel";
    private static final int NOTIFICATION_ID = 101;
    public static final String EXTRA_MESSAGE_CONTENT = "messageContent";
    public static final String ACTION_CLOSE_APP = "com.nicemenclub.hyperarea.ACTION_CLOSE_APP";

    private TcpServer tcpServer;

    @Override
    public void onCreate() {
        super.onCreate();
        Logger.i("HyperMessageService", "Service is being created.");

        // Arka plan hizmeti için düşük öncelikli kanal
        createForegroundChannel();

        // Uygulamayı kapatma butonu için Intent oluştur
        Intent closeIntent = new Intent(ACTION_CLOSE_APP);
        PendingIntent closePendingIntent = PendingIntent.getBroadcast(
                this, 0, closeIntent, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0)
        );

        // TCP dinleme bildirimi için builder (Normal öncelikli)
        NotificationCompat.Builder listeningNotificationBuilder = new NotificationCompat.Builder(this, FOREGROUND_CHANNEL_ID)
                .setContentTitle("Hyper Mesajlar")
                .setContentText("Mesaj servisi çalışıyor")
                .setSmallIcon(R.mipmap.ic_launcher_round)
                .setOngoing(true)
                .addAction(R.drawable.ic_launcher_foreground, "Uygulamayı Kapat", closePendingIntent);

        startForeground(NOTIFICATION_ID, listeningNotificationBuilder.build());
        startTcpListener();
    }

    private void startTcpListener() {
        new Thread(() -> {
            if (tcpServer == null) {
                tcpServer = new TcpServer();
                tcpServer.setOnMessageReceivedListener(this::processIncomingTcpMessage);
                tcpServer.start();
                Logger.i("HyperMessageService", "TCP Server started successfully.");
            }
        }).start();
    }

    private void processIncomingTcpMessage(String encryptedJsonMessage) {
        if (Core.isAppInForeground()) {
            Logger.i("HyperMessageService", "App is in foreground, sending message to MainActivity.");
            Intent intent = new Intent(this, MainActivity.class);
            intent.putExtra(EXTRA_MESSAGE_CONTENT, encryptedJsonMessage);
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(intent);
        } else {
            Logger.i("HyperMessageService", "App is in background, showing notification and adding message to queue.");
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

    private void createForegroundChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Arka plan hizmeti için düşük öncelikli kanal
            NotificationChannel foregroundChannel =
                    new NotificationChannel(FOREGROUND_CHANNEL_ID, "HyperArea Arka Plan Kanalı",
                            NotificationManager.IMPORTANCE_DEFAULT);
            foregroundChannel.setDescription("Uygulama arka plan servisi için bildirim kanalı.");

            NotificationManager manager = getSystemService(NotificationManager.class);
            manager.createNotificationChannel(foregroundChannel);
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (tcpServer != null) {
            tcpServer.close();
            tcpServer = null;
            Logger.i("HyperMessageService", "TCP Server is shut down.");
        }
        Logger.i("HyperMessageService", "Service is being destroyed.");
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
