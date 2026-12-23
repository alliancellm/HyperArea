package com.nicemenclub.hyperarea.network;

import android.app.Service;
import android.content.Intent;
import android.os.IBinder;
import androidx.annotation.Nullable;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;

import com.nicemenclub.hyperarea.MainActivity;
import com.nicemenclub.hyperarea.core.AppState;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.NotificationHelper;
import com.nicemenclub.hyperarea.core.SettingsManager;
import com.nicemenclub.hyperarea.database.DatabaseManager;
import com.nicemenclub.hyperarea.database.daos.MessageDao;
import com.nicemenclub.hyperarea.database.models.Message;
import com.nicemenclub.hyperarea.security.AuthHelper;
import com.nicemenclub.hyperarea.security.SignalProtocolManager;
import org.json.JSONException;
import org.json.JSONObject;
import java.net.URISyntaxException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import io.socket.client.IO;
import io.socket.client.Socket;

public class SocketService extends Service {
    private static final String TAG = "SocketService(BG)"; // Arka plan servisi olduğunu belirtmek için
    private Socket mSocket;
    private final ExecutorService dbExecutor = Executors.newSingleThreadExecutor();

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Logger.i(TAG, "FCM tarafından uyandırıldı. Geçici bağlantı kuruluyor...");
        connectAndSync();
        // Bu servis, işi bitince kendi kendini durduracağı için START_NOT_STICKY kullanıyoruz.
        return START_NOT_STICKY;
    }

    private void connectAndSync() {
        // Oturum açmış bir kullanıcı yoksa servisin çalışmasına gerek yok.
        String currentUserId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
        if (currentUserId == null) {
            Logger.w(TAG, "Aktif kullanıcı yok, servis kendini durduruyor.");
            stopSelf();
            return;
        }

        try {
            IO.Options options = new IO.Options();
            // DEĞİŞİKLİK: Bağlantı tipini arka plan olarak belirtiyoruz.
            options.auth = AuthHelper.getSocketAuthHeaders(true);
            options.transports = new String[]{"websocket"};
            options.reconnection = false; // Sadece bir kez bağlanmayı denesin.

            mSocket = IO.socket(SettingsManager.getString(SettingsManager.KEY_SERVER_URL, null), options);

            mSocket.on(Socket.EVENT_CONNECT, args -> {
                Logger.i(TAG, "Geçici bağlantı başarılı. Sunucudan gelecek mesajlar bekleniyor...");
                // Sunucu, bağlandığımız anda bekleyen mesajları otomatik olarak gönderecek.
            });

            mSocket.on("newMessage", args -> {
                handleIncomingMessage((JSONObject) args[0]);
            });

            mSocket.on(Socket.EVENT_DISCONNECT, args -> {
                Logger.i(TAG, "Görev tamamlandı, bağlantı kesildi.");
                stopSelf(); // İşi bitince kendini durdur.
            });

            mSocket.on(Socket.EVENT_CONNECT_ERROR, args -> {
                Logger.e(TAG, "Geçici bağlantı başarısız: " + (args.length > 0 ? args[0] : ""));
                stopSelf(); // Bağlanamazsa da kendini durdur.
            });

            mSocket.connect();

        } catch (Exception e) {
            Logger.e(TAG, "Socket başlatılırken hata.", e);
            stopSelf(); // Hata varsa da kendini durdur.
        }
    }

    private void handleIncomingMessage(final JSONObject data) {
        // Bu metot, mesajı deşifre eder, DB'ye kaydeder ve bildirim gösterir.
        Logger.d(TAG, "Arka planda mesaj alındı ve işleniyor: " + data.toString());

        try {
            final String senderUserId = data.getJSONObject("sender").getString("userId");
            final JSONObject ciphertext = data.getJSONObject("ciphertext");
            final int senderRegistrationId = ciphertext.getInt("registrationId");
            final String currentUserId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);

            if (currentUserId == null) return;

            SignalProtocolManager signalManager = SignalProtocolManager.getInstance(this, currentUserId);
            signalManager.decryptMessageAsync(senderUserId, senderRegistrationId, ciphertext.toString(),
                    new SignalProtocolManager.DecryptCallback() {
                        @Override
                        public void onMessageDecrypted(String plaintext) {
                            try {
                                String messageId = data.getString("messageId");
                                String chatId = data.getString("chatId");

                                // 1. Veritabanına kaydet
                                Message messageToSave = new Message(messageId, chatId, senderUserId, currentUserId, plaintext, "text", "delivered", System.currentTimeMillis());
                                dbExecutor.execute(() -> {
                                    MessageDao dao = DatabaseManager.getMessageDatabase(SocketService.this, currentUserId).messageDao();
                                    dao.insertMessage(messageToSave);
                                    Logger.i(TAG, "Mesaj (ID: " + messageId + ") DB'ye kaydedildi.");
                                });

                                // 2. Bildirim göster
                                Intent notificationIntent = new Intent(SocketService.this, MainActivity.class);
                                notificationIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
                                notificationIntent.putExtra("chatId", chatId);
                                NotificationHelper.showHeadsUpNotification(SocketService.this, senderUserId, plaintext, notificationIntent);

                                // Mesaj başarıyla işlendikten sonra servisi durdur.
                                stopSelf();

                            } catch (JSONException e) {
                                Logger.e(TAG, "Mesaj işlenirken JSON hatası", e);
                            }
                        }

                        @Override
                        public void onDecryptionError(Exception e) {
                            Logger.e(TAG, "Arka planda mesaj çözülemedi!", e);
                            // Hata durumunda da servisi durdur.
                            stopSelf();
                        }
                    });

        } catch (Exception e) {
            Logger.e(TAG, "Gelen mesaj işlenirken hata", e);
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (mSocket != null) {
            mSocket.disconnect();
            mSocket.off();
        }
        Logger.i(TAG, "SocketService görevini tamamladı ve durduruldu.");
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null; // Bu servise bağlanmıyoruz (binding yok).
    }
}
