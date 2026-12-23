package com.nicemenclub.hyperarea.network;

import android.content.Context;
import android.content.Intent;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.SettingsManager;
import com.nicemenclub.hyperarea.security.AuthHelper;
import com.nicemenclub.hyperarea.security.SignalProtocolManager;
import org.json.JSONException;
import org.json.JSONObject;
import java.net.URISyntaxException;
import io.socket.client.IO;
import io.socket.client.Socket;

public class SocketManager {
    private static final String TAG = "SocketManager";
    public static final String ACTION_MESSAGE_DECRYPTED = "com.nicemenclub.hyperarea.MESSAGE_DECRYPTED";
    public static final String ACTION_USER_ONLINE = "com.nicemenclub.hyperarea.USER_ONLINE";
    public static final String ACTION_USER_OFFLINE = "com.nicemenclub.hyperarea.USER_OFFLINE";

    public static final String ACTION_TYPING_STARTED = "com.nicemenclub.hyperarea.TYPING_STARTED";
    public static final String ACTION_TYPING_STOPPED = "com.nicemenclub.hyperarea.TYPING_STOPPED";
    public static final String ACTION_MESSAGES_READ = "com.nicemenclub.hyperarea.MESSAGES_READ";

    public static final String ACTION_NEW_CHAT_REQUEST = "com.nicemenclub.hyperarea.NEW_CHAT_REQUEST";

    public static final String EXTRA_CHAT_REQUEST_DATA = "chat_request_data";
    public static final String EXTRA_PLAINTEXT_MESSAGE = "plaintext_message";
    public static final String EXTRA_SENDER_ID = "sender_id";
    public static final String EXTRA_USER_ID = "user_id";
    public static final String EXTRA_CHAT_ID = "chat_id";
    public static final String ACTION_MESSAGE_DELIVERED = "com.nicemenclub.hyperarea.MESSAGE_DELIVERED";
    public static final String ACTION_NEW_MESSAGE = "com.nicemenclub.hyperarea.NEW_MESSAGE";
    public static final String ACTION_TYPING_START = "com.nicemenclub.hyperarea.TYPING_START";
    public static final String ACTION_TYPING_STOP = "com.nicemenclub.hyperarea.TYPING_STOP";
    public static final String ACTION_USER_STATUS = "com.nicemenclub.hyperarea.USER_STATUS";
    public static final String EXTRA_DATA = "data";
    public static final String EXTRA_MESSAGE_DATA = "message_data";
    public static final String EXTRA_USER_STATUS_DATA = "user_status_data";
    private static SocketManager instance;
    private Socket mSocket;
    private final Context context;


    public static final String ACTION_INCOMING_CALL = "com.nicemenclub.hyperarea.INCOMING_CALL";
    public static final String ACTION_CALL_ACCEPTED = "com.nicemenclub.hyperarea.CALL_ACCEPTED";
    public static final String ACTION_CALL_REJECTED = "com.nicemenclub.hyperarea.CALL_REJECTED";
    public static final String ACTION_CALL_ENDED = "com.nicemenclub.hyperarea.CALL_ENDED";
    public static final String ACTION_WEBRTC_SIGNAL = "com.nicemenclub.hyperarea.WEBRTC_SIGNAL";
    public static final String ACTION_ICE_CANDIDATE = "com.nicemenclub.hyperarea.ICE_CANDIDATE";
    public static final String ACTION_CALL_UNAVAILABLE = "com.nicemenclub.hyperarea.CALL_UNAVAILABLE";
    public static final String ACTION_CALL_ERROR = "com.nicemenclub.hyperarea.CALL_ERROR";
    public static final String ACTION_MUTE_TOGGLE = "com.nicemenclub.hyperarea.MUTE_TOGGLE";
    public static final String ACTION_VIDEO_TOGGLE = "com.nicemenclub.hyperarea.VIDEO_TOGGLE";
    public static final String ACTION_CALL_STATE_UPDATE = "com.nicemenclub.hyperarea.CALL_STATE_UPDATE";
    public static final String ACTION_CALL_RINGING = "com.nicemenclub.hyperarea.CALL_RINGING";
    public static final String ACTION_ANSWER_MADE = "com.nicemenclub.hyperarea.ANSWER_MADE";
    public static final String EXTRA_WEBRTC_DATA = "webrtc_data";
    public static final String EXTRA_CALL_ID = "call_id";

    private SocketManager(Context context) {
        this.context = context.getApplicationContext();
        Logger.i(TAG, "SocketManager örneği oluşturuldu.");
    }

    public static synchronized SocketManager getInstance(Context context) {
        if (instance == null) {
            Logger.i(TAG, "SocketManager singleton örneği null, yeni bir tane oluşturuluyor...");
            instance = new SocketManager(context);
        }
        return instance;
    }
    private String getBaseUrl() {
        String url = SettingsManager.getString(SettingsManager.KEY_SERVER_URL, null);
        Logger.d(TAG, "Server URL: " + (url != null ? url : "NULL"));
        if (url == null) {
            Logger.e(TAG, "Server URL ayarlanmamış! Lütfen ayarlardan server URL'ini ayarlayın.");
            // Android emulator için özel IP adresi
            String fallbackUrl = "http://10.0.2.2:5000"; // Emulator için
            Logger.i(TAG, "Fallback URL kullanılıyor: " + fallbackUrl);
            return fallbackUrl;
        }
        return url;
    }
    public void connect() {
        if (mSocket != null && mSocket.connected()) {
            Logger.w(TAG, "Bağlantı isteği geldi ancak socket zaten bağlı durumda.");
            return;
        }

        Logger.i(TAG, "Socket sunucusuna bağlanma işlemi başlatılıyor...");
        try {
            IO.Options options = new IO.Options();
            // DEĞİŞİKLİK: Bağlantı tipini ön plan olarak belirtiyoruz.
            options.auth = AuthHelper.getSocketAuthHeaders(false);
            options.transports = new String[] { "websocket" };
            options.reconnection = true;
            String serverUrl = getBaseUrl();
            Logger.i(TAG, "Bağlanılacak server URL: " + serverUrl);
            Logger.d(TAG, "Socket seçenekleri ayarlandı. URL: " + serverUrl);

            mSocket = IO.socket(serverUrl, options);
        } catch (URISyntaxException e) {
            Logger.e(TAG, "KRİTİK HATA: Socket URL'i hatalı. Bağlantı kurulamayacak.", e);
            // URISyntaxException, genellikle kurtarılamaz bir konfigürasyon hatasıdır.
            // Bu nedenle, uygulamayı bilgilendirmek için bir RuntimeException fırlatmak mantıklıdır.
            throw new RuntimeException(e);
        }

        registerListeners();
        mSocket.connect();
        Logger.d(TAG, "Socket.connect() metodu çağrıldı. Bağlantı bekleniyor...");
    }

    public void sendRtcSignal(JSONObject payload) {
        if (mSocket != null && mSocket.connected()) {
            mSocket.emit("rtc_signal", payload);
            Logger.d(TAG, "WebRTC sinyali ('rtc_signal') gönderildi: " + payload.toString());
        } else {
            Logger.w(TAG, "Socket bağlı olmadığı için WebRTC sinyali gönderilemedi.");
        }
    }

    private void registerListeners() {
        Logger.d(TAG, "Socket dinleyicileri (listeners) kaydediliyor...");
        mSocket.on(Socket.EVENT_CONNECT, args -> {
            Logger.i(TAG, "Socket sunucusuna başarıyla bağlandı! ID: " + mSocket.id());
        });
        mSocket.on(Socket.EVENT_CONNECT_ERROR, args -> {
            Logger.e(TAG, "Socket BAĞLANTI HATASI: " + (args.length > 0 ? args[0] : "Detay yok"));
            if (args.length > 0) {
                Logger.e(TAG, "Hata detayı: " + args[0].toString());
                if (args[0] instanceof Exception) {
                    Exception e = (Exception) args[0];
                    Logger.e(TAG, "Exception mesajı: " + e.getMessage());
                    Logger.e(TAG, "Exception tipi: " + e.getClass().getSimpleName());
                }
            }
        });
        mSocket.on(Socket.EVENT_DISCONNECT, args -> {
            Logger.w(TAG, "Socket sunucu bağlantısı koptu. Sebep: " + (args.length > 0 ? args[0] : "Bilinmiyor"));
        });

        mSocket.on("newMessage", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "Yeni şifreli mesaj ('newMessage') alındı: " + data.toString());
            try {
                String senderUserId = data.getJSONObject("sender").getString("userId");
                JSONObject ciphertext = data.getJSONObject("ciphertext");
                int senderRegistrationId = ciphertext.getInt("registrationId");

                String currentUserId = com.nicemenclub.hyperarea.core.SettingsManager.getString(com.nicemenclub.hyperarea.core.SettingsManager.KEY_USER_UID, null);
                if (currentUserId == null) {
                    Logger.e(TAG, "Mesaj alındı ama aktif kullanıcı bulunamadı, deşifre edilemiyor.");
                    return;
                }
                SignalProtocolManager signalManager = SignalProtocolManager.getInstance(context, currentUserId);

                signalManager.decryptMessageAsync(senderUserId, senderRegistrationId, ciphertext.toString(),
                        new SignalProtocolManager.DecryptCallback() {
                            @Override
                            public void onMessageDecrypted(String plaintext) {
                                Logger.i(TAG, "Mesaj başarıyla çözüldü.");
                                try {

                                    Intent intent = new Intent(ACTION_MESSAGE_DECRYPTED);
                                    intent.putExtra("senderId", senderUserId);
                                    intent.putExtra("plaintext", plaintext);
                                    intent.putExtra("messageId", data.getString("messageId"));
                                    intent.putExtra("chatId", data.getString("chatId"));
                                    LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
                                } catch (JSONException e) {
                                    Logger.e(TAG, "Broadcast için intent oluşturulurken hata.", e);
                                }
                            }
                            @Override
                            public void onDecryptionError(Exception e) {
                                Logger.e(TAG, "Mesaj çözülemedi!", e);
                            }
                        });
            } catch (JSONException e) {
                Logger.e(TAG, "Gelen 'newMessage' verisi parse edilemedi.", e);
            }
        });


        mSocket.on("message_delivered", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "Mesaj teslim edildi bilgisi ('message_delivered') alındı: " + data.toString());
            Intent intent = new Intent(ACTION_MESSAGE_DELIVERED);
            intent.putExtra(EXTRA_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("new_chat_request", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "Yeni sohbet isteği ('new_chat_request') alındı: " + data.toString());
            Intent intent = new Intent(ACTION_NEW_CHAT_REQUEST);
            intent.putExtra(EXTRA_CHAT_REQUEST_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("user_online", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "'user_online' etkinliği alındı: " + data.toString());
            Intent intent = new Intent(ACTION_USER_ONLINE);
            intent.putExtra(EXTRA_USER_ID, data.optString("userId"));
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("user_offline", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "'user_offline' etkinliği alındı: " + data.toString());
            Intent intent = new Intent(ACTION_USER_OFFLINE);
            intent.putExtra(EXTRA_USER_ID, data.optString("userId"));
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("typing_started", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "'typing_started' etkinliği alındı: " + data.toString());
            Intent intent = new Intent(ACTION_TYPING_STARTED);
            intent.putExtra(EXTRA_USER_ID, data.optString("userId"));
            intent.putExtra(EXTRA_CHAT_ID, data.optString("chatId"));
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("incoming-call", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "🔔 [WebRTC] Gelen arama ('incoming-call') alındı: " + data.toString());
            Logger.i(TAG, "🔔 [WebRTC] CallerId: " + data.optString("callerId"));
            Logger.i(TAG, "🔔 [WebRTC] CallerName: " + data.optString("callerName"));
            Logger.i(TAG, "🔔 [WebRTC] CallType: " + data.optString("callType"));
            Logger.i(TAG, "🔔 [WebRTC] CallId: " + data.optString("callId"));
            
            Intent intent = new Intent(ACTION_INCOMING_CALL);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            Logger.i(TAG, "🔔 [WebRTC] Gelen arama broadcast gönderiliyor: " + data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
            Logger.i(TAG, "🔔 [WebRTC] Broadcast başarıyla gönderildi!");
        });

        mSocket.on("call-accepted", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "[WebRTC] Arama kabul edildi ('call-accepted') bilgisi alındı: " + data.toString());
            Intent intent = new Intent(ACTION_CALL_ACCEPTED);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("ice-candidate", args -> {
            JSONObject data = (JSONObject) args[0];
            // Logger.d(TAG, "[WebRTC] ICE Candidate alındı: " + data.toString()); // Bu çok fazla log üretebilir
            Intent intent = new Intent(ACTION_ICE_CANDIDATE);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("call-rejected", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.w(TAG, "[WebRTC] Arama reddedildi ('call-rejected') bilgisi alındı: " + data.toString());
            Intent intent = new Intent(ACTION_CALL_REJECTED);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("call-ended", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "[WebRTC] Arama sonlandırıldı ('call-ended') bilgisi alındı: " + data.toString());
            Intent intent = new Intent(ACTION_CALL_ENDED);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("call-ringing", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "[WebRTC] Arama çalıyor ('call-ringing') bilgisi alındı: " + data.toString());
            Intent intent = new Intent(ACTION_CALL_RINGING);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("answer-made", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.i(TAG, "[WebRTC] Arama cevaplandı ('answer-made') bilgisi alındı: " + data.toString());
            Intent intent = new Intent(ACTION_ANSWER_MADE);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        // Yeni WebRTC event'leri
        mSocket.on("call-unavailable", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.w(TAG, "[WebRTC] Arama mevcut değil ('call-unavailable'): " + data.toString());
            Intent intent = new Intent(ACTION_CALL_UNAVAILABLE);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("call-error", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.e(TAG, "[WebRTC] Arama hatası ('call-error'): " + data.toString());
            Intent intent = new Intent(ACTION_CALL_ERROR);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("mute_toggle", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "[WebRTC] Mikrofon durumu değişti ('mute_toggle'): " + data.toString());
            Intent intent = new Intent(ACTION_MUTE_TOGGLE);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("video_toggle", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "[WebRTC] Kamera durumu değişti ('video_toggle'): " + data.toString());
            Intent intent = new Intent(ACTION_VIDEO_TOGGLE);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("call_state_update", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "[WebRTC] Arama durumu güncellendi ('call_state_update'): " + data.toString());
            Intent intent = new Intent(ACTION_CALL_STATE_UPDATE);
            intent.putExtra(EXTRA_WEBRTC_DATA, data.toString());
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("typing_stopped", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "'typing_stopped' etkinliği alındı: " + data.toString());
            Intent intent = new Intent(ACTION_TYPING_STOPPED);
            intent.putExtra(EXTRA_USER_ID, data.optString("userId"));
            intent.putExtra(EXTRA_CHAT_ID, data.optString("chatId"));
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });

        mSocket.on("messages_were_read", args -> {
            JSONObject data = (JSONObject) args[0];
            Logger.d(TAG, "'messages_were_read' etkinliği alındı: " + data.toString());
            Intent intent = new Intent(ACTION_MESSAGES_READ);
            intent.putExtra(EXTRA_CHAT_ID, data.optString("chatId"));
            intent.putExtra("readerId", data.optString("readerId"));
            intent.putExtra("timestamp", data.optString("timestamp"));
            intent.putExtra("messageCount", data.optInt("messageCount", 0));
            LocalBroadcastManager.getInstance(context).sendBroadcast(intent);
        });
        Logger.d(TAG, "Tüm socket dinleyicileri başarıyla kaydedildi.");
    }

    public void sendTypingStart(String chatId) {
        if (mSocket != null && mSocket.connected()) {
            try {
                JSONObject data = new JSONObject();
                data.put("chatId", chatId);
                mSocket.emit("typing_start", data);
                Logger.d(TAG, "'" + chatId + "' sohbeti için 'typing_start' gönderildi.");
            } catch (JSONException e) {
                Logger.e(TAG, "'typing_start' için JSON oluşturulurken hata.", e);
            }
        } else {
            Logger.w(TAG, "Socket bağlı olmadığı için 'typing_start' gönderilemedi.");
        }
    }

    public void sendTypingStop(String chatId) {
        if (mSocket != null && mSocket.connected()) {
            try {
                JSONObject data = new JSONObject();
                data.put("chatId", chatId);
                mSocket.emit("typing_stop", data);
                Logger.d(TAG, "'" + chatId + "' sohbeti için 'typing_stop' gönderildi.");
            } catch (JSONException e) {
                Logger.e(TAG, "'typing_stop' için JSON oluşturulurken hata.", e);
            }
        } else {
            Logger.w(TAG, "Socket bağlı olmadığı için 'typing_stop' gönderilemedi.");
        }
    }

    public void sendMessagesRead(String chatId) {
        if (mSocket != null && mSocket.connected()) {
            try {
                JSONObject data = new JSONObject();
                data.put("chatId", chatId);
                mSocket.emit("messages_read", data);
                Logger.d(TAG, "'" + chatId + "' sohbeti için 'messages_read' gönderildi.");
            } catch (JSONException e) {
                Logger.e(TAG, "'messages_read' için JSON oluşturulurken hata.", e);
            }
        } else {
            Logger.w(TAG, "Socket bağlı olmadığı için 'messages_read' gönderilemedi.");
        }
    }
    
    public void sendMessage(String messageData) {
        if (mSocket != null && mSocket.connected()) {
            try {
                JSONObject message = new JSONObject(messageData);
                mSocket.emit("send_message", message);
                Logger.d(TAG, "Mesaj gönderildi: " + message.toString());
            } catch (JSONException e) {
                Logger.e(TAG, "Mesaj gönderme hatası", e);
            }
        } else {
            Logger.w(TAG, "Socket bağlı olmadığı için mesaj gönderilemedi.");
        }
    }

    /**
     * Socket bağlantısını tamamen kapatır ve temizler
     */
    public void disconnect() {
        try {
            if (mSocket != null) {
                Logger.i(TAG, "Socket bağlantısı kapatılıyor");
                mSocket.disconnect();
                mSocket.off(); // Tüm event listener'ları kaldır
                mSocket = null;
                Logger.i(TAG, "Socket bağlantısı kapatıldı ve temizlendi");
            } else {
                Logger.w(TAG, "Bağlantı kesme isteği geldi ancak socket zaten null.");
            }
        } catch (Exception e) {
            Logger.e(TAG, "Socket disconnect sırasında hata", e);
        }
    }

    public void sendWebRtcSignal(String event, JSONObject payload) {
        if (mSocket != null && mSocket.connected()) {
            mSocket.emit(event, payload);
            Logger.d(TAG, "[WebRTC] Sinyal gönderildi -> Olay: " + event + ", Veri: " + payload.toString());
        } else {
            Logger.w(TAG, "[WebRTC] Socket bağlı olmadığı için sinyal gönderilemedi: " + event);
        }
    }
}
