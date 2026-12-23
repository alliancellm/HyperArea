package com.nicemenclub.hyperarea.core;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * NotificationHelper sınıfı:
 * - Normal ve heads-up bildirim desteği
 * - Android 13+ izin kontrolü
 * - Logger ile entegre
 * - Minimal parametre (title, message, intent)
 */
public final class NotificationHelper {

    private static final String DEFAULT_CHANNEL_ID = "default_channel";
    private static final String DEFAULT_CHANNEL_NAME = "Genel Bildirimler";
    private static final String DEFAULT_CHANNEL_DESC = "Uygulama bildirim kanalı";

    private NotificationHelper() {}

    /** Android 13+ izin kontrolü */
    private static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            boolean granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
            if (!granted) {
                Logger.w("NotificationHelper", "POST_NOTIFICATIONS izni verilmedi.");
            }
            return granted;
        }
        return true; // Android 12 ve altı izin gerekmez
    }

    /**
     * Foreground Service için kalıcı bir bildirim oluşturur.
     */
    public static Notification createForegroundServiceNotification(Context context) {
        String channelId = "SocketServiceChannel";
        String channelName = "Bağlantı Durumu";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Bu kanalın önem derecesi düşük olmalı ki kullanıcıyı rahatsız etmesin
            NotificationChannel channel = new NotificationChannel(channelId, channelName, NotificationManager.IMPORTANCE_MIN);
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            manager.createNotificationChannel(channel);
        }

        // Bildirime tıklandığında ne olacağını belirleyen PendingIntent
        // Şimdilik bir şey yapmasına gerek yok
        PendingIntent pendingIntent = PendingIntent.getActivity(context, 0, new Intent(), PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setContentTitle("Bağlantı Açık")
                .setContentText("Mesajlaşma servisi çalışıyor")
                .setSmallIcon(android.R.mipmap.sym_def_app_icon) // Kendi ikonunu kullanmalısın
                .setContentIntent(pendingIntent)
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setOngoing(true); // Bildirimin kaydırılarak kapatılmasını engeller

        return builder.build();
    }

    /** Normal bildirim gösterme */
    public static void showNotification(Context context, String title, String message, Intent intent) {
        Logger.d("NotificationHelper", "showNotification çağrıldı: " + title);

        if (!hasNotificationPermission(context)) return;

        createNotificationChannel(context, DEFAULT_CHANNEL_ID, DEFAULT_CHANNEL_NAME, DEFAULT_CHANNEL_DESC);

        PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                0,
                intent != null ? intent : new Intent(),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, DEFAULT_CHANNEL_ID)
                .setSmallIcon(android.R.mipmap.sym_def_app_icon)
                .setContentTitle(title)
                .setContentText(message)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setDefaults(Notification.DEFAULT_ALL)
                .setSound(soundUri)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        NotificationManagerCompat notificationManager = NotificationManagerCompat.from(context);
        int notificationId = (int) System.currentTimeMillis();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Uyarıyı gidermek için gerekli kontrol eklendi
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.USE_FULL_SCREEN_INTENT) == PackageManager.PERMISSION_GRANTED) {
                builder.setCategory(Notification.CATEGORY_CALL);
                builder.setFullScreenIntent(pendingIntent, true);
            } else {
                Logger.w("NotificationHelper", "USE_FULL_SCREEN_INTENT izni verilmedi, heads-up bildirim özelliği sınırlı olacak.");
            }
        }

        notificationManager.notify(notificationId, builder.build());

        Logger.i("NotificationHelper", "Normal bildirim gösterildi: ID=" + notificationId);
    }

    /** Heads-up / full screen bildirim gösterme */
    public static void showHeadsUpNotification(Context context, String title, String message, Intent intent) {
        Logger.d("NotificationHelper", "showHeadsUpNotification çağrıldı: " + title);

        if (!hasNotificationPermission(context)) return;

        createNotificationChannel(context, DEFAULT_CHANNEL_ID, DEFAULT_CHANNEL_NAME, DEFAULT_CHANNEL_DESC);

        PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                0,
                intent != null ? intent : new Intent(),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, DEFAULT_CHANNEL_ID)
                .setSmallIcon(android.R.mipmap.sym_def_app_icon)
                .setContentTitle(title)
                .setContentText(message)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .setSound(soundUri)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Uyarıyı gidermek için gerekli kontrol eklendi
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.USE_FULL_SCREEN_INTENT) == PackageManager.PERMISSION_GRANTED) {
                builder.setCategory(Notification.CATEGORY_CALL);
                builder.setFullScreenIntent(pendingIntent, true);
            } else {
                Logger.w("NotificationHelper", "USE_FULL_SCREEN_INTENT izni verilmedi, heads-up bildirim özelliği sınırlı olacak.");
            }
        }

        NotificationManagerCompat notificationManager = NotificationManagerCompat.from(context);
        int notificationId = (int) System.currentTimeMillis();
        notificationManager.notify(notificationId, builder.build());

        Logger.i("NotificationHelper", "Heads-up bildirim gösterildi: ID=" + notificationId);
    }

    /** NotificationChannel oluşturma */
    private static void createNotificationChannel(Context context, String channelId, String name, String description) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                NotificationManager notificationManager = context.getSystemService(NotificationManager.class);
                if (notificationManager.getNotificationChannel(channelId) == null) {
                    NotificationChannel channel = new NotificationChannel(channelId, name, NotificationManager.IMPORTANCE_HIGH);
                    channel.setDescription(description);
                    channel.enableLights(true);
                    channel.setLightColor(Color.RED);
                    channel.enableVibration(true);
                    notificationManager.createNotificationChannel(channel);

                    Logger.i("NotificationHelper", "NotificationChannel oluşturuldu: " + channelId);
                } else {
                    Logger.d("NotificationHelper", "NotificationChannel zaten mevcut: " + channelId);
                }
            } catch (Exception ex) {
                Logger.e("NotificationHelper", "NotificationChannel oluşturulurken hata", ex);
            }
        } else {
            Logger.d("NotificationHelper", "NotificationChannel gerek yok (Android < 8.0)");
        }
    }
}

