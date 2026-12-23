package com.nicemenclub.hyperarea;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.NotificationHelper;

/**
 * Arka planda çalışan arama servisi.
 * Arama sırasında bildirim gösterir ve arama durumunu yönetir.
 */
public class CallService extends Service {
    private static final String TAG = "CallService";
    private static final String CHANNEL_ID = "call_service_channel";
    private static final int NOTIFICATION_ID = 1001;
    
    private boolean isCallActive = false;
    private String currentCallId = null;
    private String remoteUserName = null;
    private String callType = null;

    @Override
    public void onCreate() {
        super.onCreate();
        Logger.i(TAG, "CallService oluşturuldu");
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getStringExtra("action");
            
            switch (action) {
                case "start_call":
                    handleStartCall(intent);
                    break;
                case "end_call":
                    handleEndCall();
                    break;
                case "update_call_status":
                    handleUpdateCallStatus(intent);
                    break;
            }
        }
        
        // Servisi foreground olarak başlat
        if (isCallActive) {
            startForeground(NOTIFICATION_ID, createCallNotification());
        }
        
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        Logger.i(TAG, "CallService yok edildi");
        stopForeground(true);
    }

    /**
     * Arama servisini başlatır
     */
    public static void startCallService(Context context, String callId, String remoteUserName, String callType) {
        try {
            Intent intent = new Intent(context, CallService.class);
            intent.putExtra("action", "start_call");
            intent.putExtra("callId", callId);
            intent.putExtra("remoteUserName", remoteUserName);
            intent.putExtra("callType", callType);
            
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            
            Logger.i(TAG, "CallService başlatıldı: " + callId);
        } catch (Exception e) {
            Logger.e(TAG, "CallService başlatılamadı", e);
        }
    }

    /**
     * Arama servisini durdurur
     */
    public static void stopCallService(Context context) {
        try {
            Intent intent = new Intent(context, CallService.class);
            intent.putExtra("action", "end_call");
            context.startService(intent);
            
            Logger.i(TAG, "CallService durduruldu");
        } catch (Exception e) {
            Logger.e(TAG, "CallService durdurulamadı", e);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Arama Servisi",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Arama sırasında arka plan bildirimleri");
            
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void handleStartCall(Intent intent) {
        // İzin kontrolü - Tüm Android sürümleri için
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            if (ContextCompat.checkSelfPermission(this, "android.permission.FOREGROUND_SERVICE_PHONE_CALL") 
                    != PackageManager.PERMISSION_GRANTED) {
                Logger.e(TAG, "FOREGROUND_SERVICE_PHONE_CALL izni gerekli!");
                stopSelf();
                return;
            }
        }
        
        // Android 14+ için ek izin kontrolü
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            if (ContextCompat.checkSelfPermission(this, "android.permission.MANAGE_OWN_CALLS") 
                    != PackageManager.PERMISSION_GRANTED) {
                Logger.e(TAG, "MANAGE_OWN_CALLS izni gerekli!");
                stopSelf();
                return;
            }
        }
        
        // Mikrofon izni kontrolü
        if (ContextCompat.checkSelfPermission(this, "android.permission.RECORD_AUDIO") 
                != PackageManager.PERMISSION_GRANTED) {
            Logger.e(TAG, "RECORD_AUDIO izni gerekli!");
            stopSelf();
            return;
        }
        
        currentCallId = intent.getStringExtra("callId");
        remoteUserName = intent.getStringExtra("remoteUserName");
        callType = intent.getStringExtra("callType");
        isCallActive = true;
        
        Logger.i(TAG, "Arama başlatıldı: " + remoteUserName + " (" + callType + ")");
        
        try {
            // Foreground servis olarak başlat
            startForeground(NOTIFICATION_ID, createCallNotification());
        } catch (Exception e) {
            Logger.e(TAG, "Foreground service başlatılamadı", e);
            stopSelf();
        }
    }

    private void handleEndCall() {
        isCallActive = false;
        currentCallId = null;
        remoteUserName = null;
        callType = null;
        
        Logger.i(TAG, "Arama sonlandırıldı");
        
        // Servisi durdur
        stopForeground(true);
        stopSelf();
    }

    private void handleUpdateCallStatus(Intent intent) {
        if (isCallActive) {
            // Bildirimi güncelle
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(NOTIFICATION_ID, createCallNotification());
            }
        }
    }

    private Notification createCallNotification() {
        Intent notificationIntent = new Intent(this, MainActivity.class);
        notificationIntent.putExtra("callId", currentCallId);
        notificationIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this, 0, notificationIntent, 
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title = callType != null && callType.equals("audio") ? 
            "Sesli Arama" : "Görüntülü Arama";
        String content = remoteUserName != null ? 
            remoteUserName + " ile arama devam ediyor" : "Arama devam ediyor";

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(content)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .build();
    }


}
