package com.nicemenclub.hyperarea;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.android.volley.VolleyError;
import com.google.firebase.messaging.FirebaseMessaging;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.NotificationHelper;
import com.nicemenclub.hyperarea.core.SettingsManager;
import com.nicemenclub.hyperarea.database.MessageDatabase;
import com.nicemenclub.hyperarea.database.DatabaseManager;
import com.nicemenclub.hyperarea.database.daos.ChatDao;
import com.nicemenclub.hyperarea.database.daos.MessageDao;
import com.nicemenclub.hyperarea.database.models.Chat;
import com.nicemenclub.hyperarea.database.models.Message;
import com.nicemenclub.hyperarea.network.ApiService;
import com.nicemenclub.hyperarea.network.SocketManager;
import com.nicemenclub.hyperarea.network.SocketService;
import com.nicemenclub.hyperarea.security.MessagePacket;
import com.nicemenclub.hyperarea.security.SignalProtocolManager;
import com.nicemenclub.hyperarea.security.KeyStoreManager;
import com.nicemenclub.hyperarea.security.AuthHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.security.GeneralSecurityException;
import java.security.PrivateKey;

/**
 * Native Java kodu ile WebView içindeki JavaScript arasında köprü görevi gören sınıf.
 * Tüm UI işlemleri ve veri akışı bu sınıf üzerinden yönetilir.
 */
public class JsBridge {
    private static final String TAG = "JsBridge";
    private final Context mContext;
    private final WebView mWebView;
    private final Handler mainThreadHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService backgroundExecutor = Executors.newSingleThreadExecutor();
    private final ApiService apiService;
    private final KeyStoreManager keyStoreManager;
    private final SocketManager socketManager;

    // Constructor'ı bu şekilde güncelle
    public JsBridge(Context context, WebView webView, ApiService api, SocketManager socketManager) {
        this.mContext = context;
        this.mWebView = webView;
        this.apiService = api;
        this.socketManager = socketManager;
        this.keyStoreManager = KeyStoreManager.getInstance(context);
        Logger.i(TAG, "JsBridge başarıyla başlatıldı.");
    }

    /**
     * Native taraftan gelen sonucu JavaScript'teki callback fonksiyonuna gönderir.
     * @param callbackId JS tarafında bekleyen callback'in ID'si.
     * @param success İşlemin başarılı olup olmadığı.
     * @param data Başarılıysa sonuç verisi (JSON string), başarısızsa hata mesajı.
     */
    private void jsCallback(String callbackId, boolean success, String data) {
        mainThreadHandler.post(() -> {
            if (callbackId == null || callbackId.isEmpty() || callbackId.equals("undefined")) {
                Logger.w(TAG, "JS'e callback gönderilemedi: callbackId tanımsız.");
                return;
            }
            String errorStr = success ? "null" : JSONObject.quote(data);
            String dataStr = success ? data : "null";
            String script = String.format("window.handleNativeCallback('%s', %s, %s);", callbackId, errorStr, dataStr);

            Logger.d(TAG, "JS'e callback gönderiliyor -> ID: " + callbackId + ", Başarı: " + success);
            mWebView.evaluateJavascript(script, null);
        });
    }

    @JavascriptInterface
    public void uiReady(String callbackId) {
        Logger.i(TAG, "JS'ten 'uiReady' sinyali alındı. Native taraf hazır.");
        jsCallback(callbackId, true, "{\"status\":\"ok\"}");
    }
    @JavascriptInterface
    public void startCall(String userId, String callbackId) {
        Logger.i(TAG, "Giden görüntülü arama başlatılıyor. Hedef: " + userId);
        try {
            String callId = "call_" + System.currentTimeMillis() + "_" + userId;
            
            // Navigate to call fragment for video call
            if (mContext instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) mContext;
                if (mainActivity.isNavigationReady()) {
                    Bundle args = new Bundle();
                    args.putString("callId", callId);
                    args.putString("callType", "video");
                    args.putBoolean("isIncoming", false);
                    args.putString("remoteUserName", "Kullanıcı");
                    args.putString("remoteUserId", userId);
                    
                    // Run navigation on main thread
                    mainActivity.runOnUiThread(() -> {
                        try {
                            mainActivity.getNavController().navigate(R.id.action_main_to_call, args);
                            Logger.i(TAG, "Navigated to call fragment for video call");
                        } catch (Exception e) {
                            Logger.e(TAG, "Navigation error", e);
                        }
                    });
                } else {
                    Logger.e(TAG, "Navigation not ready, cannot start video call");
                }
            } else {
                Logger.e(TAG, "Context is not MainActivity, cannot navigate to call fragment");
            }
            
            // CallService'i başlat
            CallService.startCallService(mContext, callId, "Kullanıcı", "video");
            
            // Server'a arama sinyali gönder
            JSONObject callData = new JSONObject();
            callData.put("targetUserId", userId);
            callData.put("callType", "video");
            callData.put("callId", callId);
            // Offer'ı WebRTC tarafında oluşturulacak, şimdilik boş gönder
            
            socketManager.sendWebRtcSignal("call-user", callData);
            
            // Call fragment already navigated above, just send success callback
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");

        } catch (Exception e) {
            Logger.e(TAG, "Görüntülü arama başlatılamadı", e);
            jsCallback(callbackId, false, "Görüntülü arama başlatılamadı: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void startAudioCall(String userId, String callbackId) {
        Logger.i(TAG, "Giden sesli arama başlatılıyor. Hedef: " + userId);
        try {
            String callId = "call_" + System.currentTimeMillis() + "_" + userId;
            
            // Navigate to call fragment for audio call
            if (mContext instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) mContext;
                if (mainActivity.isNavigationReady()) {
                    Bundle args = new Bundle();
                    args.putString("callId", callId);
                    args.putString("callType", "audio");
                    args.putBoolean("isIncoming", false);
                    args.putString("remoteUserName", "Kullanıcı");
                    args.putString("remoteUserId", userId);
                    
                    // Run navigation on main thread
                    mainActivity.runOnUiThread(() -> {
                        try {
                            mainActivity.getNavController().navigate(R.id.action_main_to_call, args);
                            Logger.i(TAG, "Navigated to call fragment for audio call");
                        } catch (Exception e) {
                            Logger.e(TAG, "Navigation error", e);
                        }
                    });
                } else {
                    Logger.e(TAG, "Navigation not ready, cannot start audio call");
                }
            } else {
                Logger.e(TAG, "Context is not MainActivity, cannot navigate to call fragment");
            }
            
            // Show notification for audio call
            Intent notificationIntent = new Intent(mContext, MainActivity.class);
            NotificationHelper.showNotification(mContext, "Sesli Arama", "Arama başlatılıyor...", notificationIntent);
            Logger.i(TAG, "Giden sesli arama bildirimi gösterildi");
            
            // CallService'i başlat
            CallService.startCallService(mContext, callId, "Kullanıcı", "audio");
            
            // Server'a arama sinyali gönder
            JSONObject callData = new JSONObject();
            callData.put("targetUserId", userId);
            callData.put("callType", "audio");
            callData.put("callId", callId);
            // Offer'ı WebRTC tarafında oluşturulacak, şimdilik boş gönder
            
            socketManager.sendWebRtcSignal("call-user", callData);
            
            // Navigate to call fragment on main thread
            if (mContext instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) mContext;
                if (mainActivity.isNavigationReady()) {
                    Bundle args = new Bundle();
                    args.putString("callId", callId);
                    args.putString("callType", "audio");
                    args.putBoolean("isIncoming", false);
                    args.putString("remoteUserName", "Kullanıcı");
                    args.putString("remoteUserId", userId);
                    
                    // Run navigation on main thread
                    mainActivity.runOnUiThread(() -> {
                        try {
                            mainActivity.getNavController().navigate(R.id.action_main_to_call, args);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
                        } catch (Exception e) {
                            Logger.e(TAG, "Navigation error", e);
                            jsCallback(callbackId, false, "Navigation error: " + e.getMessage());
                        }
                    });
                } else {
                    Logger.e(TAG, "Navigation not ready, cannot start call");
                    jsCallback(callbackId, false, "Navigation not ready");
                }
            } else {
                Logger.e(TAG, "Context is not MainActivity, cannot navigate to call fragment");
                jsCallback(callbackId, false, "Invalid context for navigation");
            }

        } catch (Exception e) {
            Logger.e(TAG, "Sesli arama başlatılamadı", e);
            jsCallback(callbackId, false, "Sesli arama başlatılamadı: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void endCall(String callId, String targetUserId, String callbackId) {
        Logger.i(TAG, "Arama sonlandırılıyor. Call ID: " + callId + ", Target User ID: " + targetUserId);
        try {
            // CallService'i durdur
            CallService.stopCallService(mContext);
            
            // Socket üzerinden arama sonlandırma sinyali gönder
            JSONObject endCallData = new JSONObject();
            endCallData.put("callId", callId);
            endCallData.put("targetUserId", targetUserId);
            endCallData.put("action", "end_call");
            
            socketManager.sendWebRtcSignal("call-ended", endCallData);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");

        } catch (Exception e) {
            Logger.e(TAG, "Arama sonlandırılamadı", e);
            jsCallback(callbackId, false, "Arama sonlandırılamadı: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void toggleMute(boolean isMuted, String callbackId) {
        Logger.i(TAG, "Mikrofon durumu değiştiriliyor. Muted: " + isMuted);
        try {
            // Socket üzerinden mute durumu gönder
            JSONObject muteData = new JSONObject();
            muteData.put("muted", isMuted);
            muteData.put("action", "toggle_mute");
            
            socketManager.sendWebRtcSignal("mute_toggle", muteData);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");

        } catch (Exception e) {
            Logger.e(TAG, "Mikrofon durumu değiştirilemedi", e);
            jsCallback(callbackId, false, "Mikrofon durumu değiştirilemedi: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void toggleVideo(boolean isVideoOn, String callbackId) {
        Logger.i(TAG, "Kamera durumu değiştiriliyor. Video On: " + isVideoOn);
        try {
            // Socket üzerinden video durumu gönder
            JSONObject videoData = new JSONObject();
            videoData.put("videoOn", isVideoOn);
            videoData.put("action", "toggle_video");
            
            socketManager.sendWebRtcSignal("video_toggle", videoData);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");

        } catch (Exception e) {
            Logger.e(TAG, "Kamera durumu değiştirilemedi", e);
            jsCallback(callbackId, false, "Kamera durumu değiştirilemedi: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void expandCall(String callDataJson, String callbackId) {
        Logger.i(TAG, "Arama genişletiliyor. Call Data: " + callDataJson);
        
        // Null check
        if (callDataJson == null || callDataJson.isEmpty()) {
            Logger.e(TAG, "Call data boş veya null");
            jsCallback(callbackId, false, "Call data boş veya null");
            return;
        }
        
        // Context null check
        if (mContext == null) {
            Logger.e(TAG, "Context null");
            jsCallback(callbackId, false, "Context null");
            return;
        }
        
        try {
            // Call data'yı parse et
            JSONObject callData = new JSONObject(callDataJson);
            boolean isIncoming = callData.has("callerId"); // Eğer callerId varsa gelen arama
            
            // Navigate to call fragment
            if (mContext instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) mContext;
                if (mainActivity.isNavigationReady()) {
                    Bundle args = new Bundle();
                    args.putString("callId", callData.optString("callId", ""));
                    args.putString("callType", callData.optString("callType", "audio"));
                    args.putBoolean("isIncoming", isIncoming);
                    args.putString("remoteUserName", callData.optString("callerName", "Unknown User"));
                    args.putString("remoteUserId", callData.optString("callerId", ""));
                    
                    // Run navigation on main thread
                    mainActivity.runOnUiThread(() -> {
                        try {
                            mainActivity.getNavController().navigate(R.id.action_main_to_call, args);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
                        } catch (Exception e) {
                            Logger.e(TAG, "Navigation error", e);
                            jsCallback(callbackId, false, "Navigation error: " + e.getMessage());
                        }
                    });
                } else {
                    Logger.e(TAG, "Navigation not ready, cannot expand call");
                    jsCallback(callbackId, false, "Navigation not ready");
                }
            } else {
                Logger.e(TAG, "Context is not MainActivity, cannot navigate to call fragment");
                jsCallback(callbackId, false, "Invalid context for navigation");
            }

        } catch (JSONException e) {
            Logger.e(TAG, "Call data parse hatası", e);
            jsCallback(callbackId, false, "Call data parse hatası: " + e.getMessage());
        } catch (Exception e) {
            Logger.e(TAG, "Arama genişletilemedi", e);
            jsCallback(callbackId, false, "Arama genişletilemedi: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void openChat(String chatDataJson, String callbackId) {
        Logger.i(TAG, "Chat açılıyor. Chat Data: " + chatDataJson);
        
        // Null check
        if (chatDataJson == null || chatDataJson.isEmpty()) {
            Logger.e(TAG, "Chat data boş veya null");
            jsCallback(callbackId, false, "Chat data boş veya null");
            return;
        }
        
        // Context null check
        if (mContext == null) {
            Logger.e(TAG, "Context null");
            jsCallback(callbackId, false, "Context null");
            return;
        }
        
        try {
            // Chat data'yı parse et
            JSONObject chatData = new JSONObject(chatDataJson);
            
            // Navigate to chat fragment on main thread
            if (mContext instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) mContext;
                if (mainActivity.isNavigationReady()) {
                    Bundle args = new Bundle();
                    args.putString("chatId", chatData.optString("chatId"));
                    args.putString("remoteUserId", chatData.optString("remoteUserId"));
                    args.putString("remoteUserName", chatData.optString("remoteUserName"));
                    args.putString("remoteUserAvatar", chatData.optString("remoteUserAvatar"));
                    args.putString("currentUserId", chatData.optString("currentUserId"));
                    args.putString("currentUserName", chatData.optString("currentUserName"));
                    
                    // Run navigation on main thread
                    mainActivity.runOnUiThread(() -> {
                        try {
                            mainActivity.getNavController().navigate(R.id.action_main_to_chat, args);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
                        } catch (Exception e) {
                            Logger.e(TAG, "Navigation error", e);
                            jsCallback(callbackId, false, "Navigation error: " + e.getMessage());
                        }
                    });
                } else {
                    Logger.e(TAG, "Navigation not ready, cannot open chat");
                    jsCallback(callbackId, false, "Navigation not ready");
                }
            } else {
                Logger.e(TAG, "Context is not MainActivity, cannot navigate to chat fragment");
                jsCallback(callbackId, false, "Invalid context for navigation");
            }

        } catch (JSONException e) {
            Logger.e(TAG, "Chat data parse hatası", e);
            jsCallback(callbackId, false, "Chat data parse hatası: " + e.getMessage());
        } catch (Exception e) {
            Logger.e(TAG, "Chat açılamadı", e);
            jsCallback(callbackId, false, "Chat açılamadı: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void sendWebRtcSignal(String event, String data, String callbackId) {
        Logger.i(TAG, "WebRTC sinyali gönderiliyor. Event: " + event);
        try {
            JSONObject signalData = new JSONObject(data);
            socketManager.sendWebRtcSignal(event, signalData);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        } catch (Exception e) {
            Logger.e(TAG, "WebRTC sinyali gönderilemedi", e);
            jsCallback(callbackId, false, "WebRTC sinyali gönderilemedi: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void connectToSocket(String callbackId) {
        Logger.i(TAG, "[JS -> Native] Socket servisini başlatma isteği alındı.");
        mainThreadHandler.post(() -> {
            Logger.i(TAG, "[JS -> Native] Ön plan socket bağlantısı isteniyor.");
            socketManager.connect();
            jsCallback(callbackId, true, "{\"status\":\"connection_initiated\"}");
        });
    }
    @JavascriptInterface
    public void disconnectSocket(String callbackId) {
        Logger.i(TAG, "[JS -> Native] Socket servisini durdurma isteği alındı.");
        socketManager.disconnect();
        jsCallback(callbackId, true, "{\"status\":\"disconnected\"}");
    }

    @JavascriptInterface
    public void sendTypingStart(String chatId, String callbackId) {
        Logger.d(TAG, "[JS -> Native] 'Yazıyor...' durumu başlatma isteği. Sohbet ID: " + chatId);
        backgroundExecutor.execute(() -> {
            socketManager.sendTypingStart(chatId);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        });
    }

    @JavascriptInterface
    public void sendTypingStop(String chatId, String callbackId) {
        Logger.d(TAG, "[JS -> Native] 'Yazıyor...' durumu durdurma isteği. Sohbet ID: " + chatId);
        backgroundExecutor.execute(() -> {
            socketManager.sendTypingStop(chatId);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        });
    }
    @JavascriptInterface
    public void getFcmToken(String callbackId) {
        FirebaseMessaging.getInstance().getToken()
                .addOnCompleteListener(task -> {
                    if (!task.isSuccessful()) {
                        Logger.w(TAG, "FCM kayıt token'ı alınamadı", task.getException());
                        jsCallback(callbackId, false, "FCM token alınamadı.");
                        return;
                    }
                    // Token'ı al ve JavaScript'e tırnak içinde gönder (JSON uyumlu olması için)
                    String token = task.getResult();
                    Logger.i(TAG, "FCM Token başarıyla alındı.");
                    jsCallback(callbackId, true, "\"" + token + "\"");
                });
    }
    @JavascriptInterface
    public void sendMessagesRead(String chatId, String callbackId) {
        Logger.d(TAG, "[JS -> Native] 'Mesajlar okundu' bilgisi gönderme isteği. Sohbet ID: " + chatId);
        backgroundExecutor.execute(() -> {
            socketManager.sendMessagesRead(chatId);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        });
    }

    /**
     * JavaScript'ten gelen log mesajlarını Android'in yerel Logger sınıfına yönlendirir.
     * Bu metot, WebView'daki 'nativeApi.log' çağrısı tarafından tetiklenir.
     *
     * @param level   Log seviyesi (debug, info, warn, error).
     * @param tag     Log etiketi (JS tarafından gönderilen modül adı, örn: 'Main', 'App').
     * @param message Log mesajı.
     */
    @JavascriptInterface
    public void log(String level, String tag, String message) {
        // Gelen seviye (level) string'ine göre uygun Logger metodunu çağırıyoruz.
        // JavaScript'ten gelen seviyelerin her zaman küçük harf olmasını sağlamak için
        // toLowerCase() kullanmak güvenli bir yaklaşımdır.
        tag = "WEBUI - JS";
        switch (level.toLowerCase()) {
            case "debug":
                Logger.d(tag, message);
                break;
            case "info":
                Logger.i(tag, message);
                break;
            case "warn":
                Logger.w(tag, message);
                break;
            case "error":
                Logger.e(tag, message);
                break;
            default:
                // Tanımlanmamış bir seviye gelirse varsayılan olarak INFO seviyesinde loglanır.
                Logger.i(tag, message);
                break;
        }
    }


    @JavascriptInterface
    public void login(String email, String password, String callbackId) {
        Logger.i(TAG, "[JS -> Native] Login (giriş) isteği alındı. E-posta: " + email);
        try {
            JSONObject body = new JSONObject();
            body.put("email", email);
            body.put("password", password);
            apiService.login(body,
                    response -> {
                        Logger.i(TAG, "Login başarılı. Sunucu yanıtı JS'e gönderiliyor.");
                        // ÖNEMLİ: Artık buradan 'uid' de JS tarafına dönüyor.
                        jsCallback(callbackId, true, response.toString());
                    },
                    error -> {
                        String errorMessage = getVolleyErrorMessage(error);
                        Logger.e(TAG, "Login başarısız: " + errorMessage);
                        jsCallback(callbackId, false, errorMessage);
                    }
            );
        } catch (Exception e) {
            jsCallback(callbackId, false, e.getMessage());
        }
    }

    @JavascriptInterface
    public void registerUser(String username, String email, String password, String callbackId) {
        Logger.i(TAG, "[JS -> Native] Register (kullanıcı kaydı) isteği alındı. E-posta: " + email);
        try {
            JSONObject body = new JSONObject();
            body.put("username", username);
            body.put("email", email);
            body.put("password", password);
            apiService.registerUser(body,
                    response -> {
                        Logger.i(TAG, "Kullanıcı kaydı başarılı. Sunucu yanıtı JS'e gönderiliyor.");
                        jsCallback(callbackId, true, response.toString());
                    },
                    error -> {
                        String errorMessage = getVolleyErrorMessage(error);
                        Logger.e(TAG, "Kullanıcı kaydı başarısız: " + errorMessage);
                        jsCallback(callbackId, false, errorMessage);
                    }
            );
        } catch (Exception e) {
            Logger.e(TAG, "Kayıt isteği oluşturulurken hata.", e);
            jsCallback(callbackId, false, e.getMessage());
        }
    }

    private SignalProtocolManager getSignalManagerForCurrentUser() {
        String currentUserId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
        if (currentUserId == null) return null;
        return SignalProtocolManager.getInstance(mContext, currentUserId);
    }

    private MessageDao getMessageDaoForCurrentUser() {
        String currentUserId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
        if (currentUserId == null) return null;
        MessageDatabase db = DatabaseManager.getMessageDatabase(mContext, currentUserId);
        return (db != null) ? db.messageDao() : null;
    }

    private ChatDao getChatDaoForCurrentUser() {
        String currentUserId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
        if (currentUserId == null) return null;
        MessageDatabase db = DatabaseManager.getMessageDatabase(mContext, currentUserId);
        return (db != null) ? db.chatDao() : null;
    }

    // JsBridge.java - registerDevice metodu
    @JavascriptInterface
    public void registerDevice(String bootstrapToken, String userId, String fcmToken, String callbackId) {
        backgroundExecutor.execute(() -> {
            try {
                // YENİ EKLENEN SATIR BURADA
                final String alias = keyStoreManager.getDeviceSignatureAlias(userId);

                SignalProtocolManager signalManager = SignalProtocolManager.getInstance(mContext, userId);
                JSONObject signalKeysBundle = signalManager.registerAndGetKeysAsJson();

                // Not: generateRsaKeyPairIfNeeded'i çağırmak, anahtarın kesinlikle var olmasını sağlar
                keyStoreManager.generateRsaKeyPairIfNeeded(alias);
                String signingPublicKey = keyStoreManager.getRsaPublicKeyBase64(alias);
                if (signingPublicKey == null) throw new GeneralSecurityException("İmzalama için Public Key alınamadı.");

                JSONObject body = new JSONObject();
                body.put("deviceName", Build.MANUFACTURER + " " + Build.MODEL);
                body.put("signingPublicKey", signingPublicKey);
                body.put("platform", "android");
                body.put("pushToken", fcmToken);

                body.put("registrationId", signalKeysBundle.getInt("registrationId"));
                body.put("identityKey", signalKeysBundle.getString("identityKey"));
                body.put("signedPreKey", signalKeysBundle.getJSONObject("signedPreKey"));
                body.put("oneTimePreKeys", signalKeysBundle.getJSONArray("oneTimePreKeys"));

                apiService.registerDevice(bootstrapToken, body,
                        response -> {
                            try {
                                SettingsManager.setString(SettingsManager.KEY_DEVICE_ID, response.getString("deviceId"));
                                SettingsManager.setString(SettingsManager.KEY_USER_UID, userId);
                                SettingsManager.setInt(SettingsManager.KEY_REG_ID, response.getInt("registrationId"));

                                // Artık 'alias' burada tanınıyor olacak
                                PrivateKey privateKey = keyStoreManager.getRsaPrivateKey(alias);
                                if (privateKey == null) throw new GeneralSecurityException("PrivateKey yüklenemedi!");
                                AuthHelper.initialize(privateKey);

                                jsCallback(callbackId, true, response.toString());
                            } catch (Exception e) {
                                jsCallback(callbackId, false, "Yanıt işlenirken hata: " + e.getMessage());
                            }
                        },
                        error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
                );
            } catch (Exception e) {
                Logger.e(TAG, "Cihaz ve anahtar kayıt süreci sırasında genel hata.", e);
                jsCallback(callbackId, false, "İstemci tarafında hata: " + e.getMessage());
            }
        });
    }
// JsBridge.java


    @JavascriptInterface
    public void getChatHistory(String chatId, int limit, int offset, String callbackId) {
        backgroundExecutor.execute(() -> {
            MessageDao dao = getMessageDaoForCurrentUser();
            if (dao == null) {
                jsCallback(callbackId, false, "Aktif kullanıcı oturumu bulunamadı.");
                return;
            }
            try {
                List<Message> messages = dao.getMessagesForChat(chatId, limit, offset);
                JSONArray jsonArray = new JSONArray();
                for (Message msg : messages) {
                    JSONObject jsonObj = new JSONObject();
                    // DEĞİŞİKLİK: Sadeleştirilmiş modeldeki tüm alanları JS'e gönderiyoruz
                    jsonObj.put("messageId", msg.messageId);
                    jsonObj.put("chatId", msg.chatId);
                    jsonObj.put("senderUserId", msg.senderUserId);
                    jsonObj.put("recipientUserId", msg.recipientUserId);
                    jsonObj.put("content", msg.content);
                    jsonObj.put("status", msg.status);
                    jsonObj.put("timestamp", msg.timestamp);
                    jsonObj.put("type", msg.type);
                    jsonArray.put(jsonObj);
                }
                jsCallback(callbackId, true, jsonArray.toString());
            } catch (Exception e) {
                Logger.e(TAG, "Sohbet geçmişi alınırken hata.", e);
                jsCallback(callbackId, false, "Sohbet geçmişi alınamadı: " + e.getMessage());
            }
        });
    }
    // JsBridge.java içine bu YENİ metodu ekle
    @JavascriptInterface
    public void getEntireChatHistory(String callbackId) {
        backgroundExecutor.execute(() -> {
            MessageDao dao = getMessageDaoForCurrentUser();
            if (dao == null) {
                jsCallback(callbackId, false, "Aktif kullanıcı oturumu bulunamadı.");
                return;
            }
            try {
                // Not: Bu tüm mesajları çeker. Çok fazla mesaj olunca optimize edilebilir.
                List<Message> allMessages = dao.getAllMessages();

                // Gelen mesajları sohbet ID'sine göre gruplayalım
                JSONObject chatsMap = new JSONObject();
                for (Message msg : allMessages) {
                    String chatId = msg.chatId;
                    if (!chatsMap.has(chatId)) {
                        chatsMap.put(chatId, new JSONArray());
                    }

                    JSONObject jsonObj = new JSONObject();
                    jsonObj.put("messageId", msg.messageId);
                    jsonObj.put("chatId", msg.chatId);
                    jsonObj.put("senderUserId", msg.senderUserId);
                    jsonObj.put("recipientUserId", msg.recipientUserId);
                    jsonObj.put("content", msg.content);
                    jsonObj.put("status", msg.status);
                    jsonObj.put("timestamp", msg.timestamp);
                    jsonObj.put("type", msg.type);

                    chatsMap.getJSONArray(chatId).put(jsonObj);
                }

                jsCallback(callbackId, true, chatsMap.toString());
            } catch (Exception e) {
                Logger.e(TAG, "Tüm sohbet geçmişi alınırken hata.", e);
                jsCallback(callbackId, false, "Geçmiş alınamadı: " + e.getMessage());
            }
        });
    }
    @JavascriptInterface
    public void saveMessage(String messageJson, String callbackId) {
        backgroundExecutor.execute(() -> {
            MessageDao dao = getMessageDaoForCurrentUser();
            if (dao == null) {
                jsCallback(callbackId, false, "Aktif kullanıcı oturumu bulunamadı.");
                return;
            }
            try {
                JSONObject msgJson = new JSONObject(messageJson);

                // DEĞİŞİKLİK: Yeni ve sade Message nesnesini oluşturuyoruz
                Message message = new Message(
                        msgJson.getString("messageId"),
                        msgJson.getString("chatId"),
                        msgJson.getString("senderUserId"),
                        msgJson.getString("recipientUserId"), // Bu bilgiyi de JS'den alacağız
                        msgJson.getString("content"),
                        msgJson.getString("type"),
                        msgJson.getString("status"),
                        msgJson.getLong("timestamp")
                );
                dao.insertMessage(message);
                jsCallback(callbackId, true, "{\"status\":\"ok\"}");
            } catch (Exception e) {
                Logger.e(TAG, "Mesaj veritabanına kaydedilirken hata.", e);
                jsCallback(callbackId, false, "Mesaj kaydedilemedi: " + e.getMessage());
            }
        });
    }
    @JavascriptInterface
    public void sendMessageToApi(String messagePayloadJson, String callbackId) {
        backgroundExecutor.execute(() -> {
            SignalProtocolManager signalManager = getSignalManagerForCurrentUser();
            if (signalManager == null) {
                jsCallback(callbackId, false, "Mesaj gönderilemedi: Aktif oturum yok.");
                return;
            }
            try {
                JSONObject payload = new JSONObject(messagePayloadJson);
                String recipientId = payload.getString("recipientId");
                String chatId = payload.getString("chatId");
                String messageContent = payload.getJSONObject("content").getString("text");

                signalManager.encryptMessageForAllDevices(recipientId, messageContent, new ApiService.Callback<List<MessagePacket>>() {
                    @Override
                    public void onSuccess(List<MessagePacket> packets) {
                        for (MessagePacket packet : packets) {
                            try {
                                JSONObject requestBody = new JSONObject();
                                requestBody.put("chatId", chatId);
                                requestBody.put("recipientUserId", recipientId);
                                requestBody.put("recipientDeviceId", packet.getRecipientDeviceId());

                                JSONObject ciphertext = packet.getCiphertext();
                                if (ciphertext.has("body")) {
                                    String ciphertextBody = ciphertext.getString("body");
                                    ciphertext.put("body", ciphertextBody.replaceAll("\\s", ""));
                                }
                                requestBody.put("ciphertext", ciphertext);

                                apiService.sendMessage(requestBody,
                                        response -> {
                                            if (packets.indexOf(packet) == 0) jsCallback(callbackId, true, response.toString());
                                        },
                                        error -> {
                                            if (packets.indexOf(packet) == 0) jsCallback(callbackId, false, getVolleyErrorMessage(error));
                                        });
                            } catch (Exception e) {
                                Logger.e(TAG, "Mesaj gönderme döngüsünde hata.", e);
                            }
                        }
                    }
                    @Override
                    public void onError(Exception error) {
                        jsCallback(callbackId, false, "Mesaj şifrelenemedi: " + error.getMessage());
                    }
                });
            } catch (Exception e) {
                jsCallback(callbackId, false, "sendMessageToApi çağrısı işlenirken hata: " + e.getMessage());
            }
        });
    }

    @JavascriptInterface
    public void getBlockedUsers(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Engellenen kullanıcılar listesi isteği alındı.");
        apiService.getBlockedUsers(
                response -> jsCallback(callbackId, true, response.toString()),
                error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
        );
    }

    @JavascriptInterface
    public void getUserById(String userId, String callbackId) {
        Logger.d(TAG, "[JS -> Native] Kullanıcı bilgisi isteği. UserID: " + userId);
        apiService.getUserById(userId,
                response -> jsCallback(callbackId, true, response.toString()),
                error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
        );
    }
    @JavascriptInterface
    public void getMyAcceptedChats(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Kabul edilmiş sohbet listesi (getMyAcceptedChats) isteği alındı.");
        backgroundExecutor.execute(() -> {
            // DİKKAT: Listener artık bir JSONArray bekliyor.
            apiService.getMyAcceptedChats(
                    (JSONArray response) -> { // response'un tipi JSONArray olarak değiştirildi.
                        Logger.i(TAG, "Kabul edilmiş sohbet listesi sunucudan başarıyla alındı.");
                        // response.toString() hem obje hem de dizi için çalıştığından bu satır aynı kalabilir.
                        jsCallback(callbackId, true, response.toString());
                    },
                    error -> {
                        String errorMessage = getVolleyErrorMessage(error);
                        Logger.e(TAG, "Kabul edilmiş sohbet listesi alınamadı: " + errorMessage);
                        jsCallback(callbackId, false, errorMessage);
                    }
            );
        });
    }
    @JavascriptInterface
    public void getMyChatsAndSync(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Sohbet listesi (getMyChatsAndSync) isteği alındı.");
        backgroundExecutor.execute(() -> {
            apiService.getMyChats(
                    response -> {
                        try {
                            JSONArray chatsArray = response.getJSONArray("chats");
                            Logger.i(TAG, "Sunucudan " + chatsArray.length() + " adet sohbet bilgisi alındı.");
                            jsCallback(callbackId, true, chatsArray.toString());
                        } catch (JSONException e) {
                            Logger.e(TAG, "Sohbet verisi alınırken JSON parse hatası.", e);
                            jsCallback(callbackId, false, "Sohbet verisi formatı hatalı: " + e.getMessage());
                        }
                    },
                    error -> {
                        String errorMessage = getVolleyErrorMessage(error);
                        Logger.e(TAG, "Sohbet listesi alınamadı: " + errorMessage);
                        jsCallback(callbackId, false, errorMessage);
                    }
            );
        });
    }

    @JavascriptInterface
    public void getMe(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Kullanıcı bilgileri (getMe) isteği alındı.");
        backgroundExecutor.execute(() -> {
            apiService.getMe(
                    response -> jsCallback(callbackId, true, response.toString()),
                    error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
            );
        });
    }

    @JavascriptInterface
    public void getAllUsers(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Tüm kullanıcıları listeleme (getAllUsers) isteği alındı.");
        backgroundExecutor.execute(() -> {
            apiService.getAllUsers(
                    response -> jsCallback(callbackId, true, response.toString()),
                    error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
            );
        });
    }

    // --- Sohbet ve Mesajlaşma İşlemleri ---

    @JavascriptInterface
    public void sendChatRequest(String requestBodyJson, String callbackId) {
        Logger.d(TAG, "[JS -> Native] Yeni sohbet isteği (sendChatRequest) alındı.");
        backgroundExecutor.execute(() -> {
            try {
                JSONObject requestBody = new JSONObject(requestBodyJson);
                apiService.sendChatRequest(
                        requestBody,
                        response -> jsCallback(callbackId, true, response.toString()),
                        error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
                );
            } catch (JSONException e) {
                Logger.e(TAG, "Sohbet isteği JSON'u oluşturulurken hata.", e);
                jsCallback(callbackId, false, "İstek verisi oluşturulurken hata: " + e.getMessage());
            }
        });
    }



    // --- Veritabanı ve Oturum Yönetimi ---

    // DÜZELTME: Bu metod, artık `messageDao` yerine `getMessageDaoForCurrentUser()` kullanıyor.
    @JavascriptInterface
    public void updateMessageStatus(String messageId, String newStatus, String callbackId) {
        Logger.d(TAG, "[JS -> Native] Mesaj durumu güncelleme isteği. ID: " + messageId + ", Yeni Durum: " + newStatus);
        backgroundExecutor.execute(() -> {
            MessageDao dao = getMessageDaoForCurrentUser();
            if (dao == null) {
                jsCallback(callbackId, false, "Aktif kullanıcı oturumu bulunamadı.");
                return;
            }
            dao.updateMessageStatus(messageId, newStatus);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        });
    }


    @JavascriptInterface
    public void deleteAllChatHistory(String callbackId) {
        Logger.w(TAG, "[JS -> Native] TÜM sohbet geçmişini silme isteği alındı.");
        backgroundExecutor.execute(() -> {
            ChatDao dao = getChatDaoForCurrentUser();
            if (dao == null) {
                jsCallback(callbackId, false, "Aktif kullanıcı oturumu bulunamadı.");
                return;
            }
            // DAO'yu aldığımıza göre işlemleri yapabiliriz.
            List<Chat> allChats = dao.getAllChats();
            for(Chat chat : allChats) {
                dao.deleteChat(chat);
            }
            Logger.i(TAG, "Aktif kullanıcının tüm sohbet geçmişi yerel veritabanından silindi.");
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        });
    }

    @JavascriptInterface
    public void saveSession(String sessionJson, String callbackId) {
        Logger.d(TAG, "[JS -> Native] Oturum bilgilerini (session) kaydetme isteği alındı.");
        backgroundExecutor.execute(() -> {
            try {
                JSONObject session = new JSONObject(sessionJson);
                SettingsManager.setString(SettingsManager.KEY_USER_UID, session.getString("userId"));
                SettingsManager.setString(SettingsManager.KEY_DEVICE_ID, session.getString("deviceId"));
                SettingsManager.setInt(SettingsManager.KEY_REG_ID, session.getInt("registrationId"));
                Logger.i(TAG, "Oturum bilgileri başarıyla kaydedildi.");
                jsCallback(callbackId, true, "{\"status\":\"ok\"}");
            } catch (Exception e) {
                Logger.e(TAG, "Oturum kaydedilirken hata.", e);
                jsCallback(callbackId, false, "Oturum kaydedilirken hata: " + e.getMessage());
            }
        });
    }

    @JavascriptInterface
    public void getSession(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Kayıtlı oturum bilgilerini (session) getirme isteği alındı.");
        backgroundExecutor.execute(() -> {
            String userId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
            String deviceId = SettingsManager.getString(SettingsManager.KEY_DEVICE_ID, null);
            int regId = SettingsManager.getInt(SettingsManager.KEY_REG_ID, -1);

            if (userId != null && deviceId != null && regId != -1) {
                try {
                    JSONObject session = new JSONObject();
                    session.put("userId", userId);
                    session.put("deviceId", deviceId);
                    session.put("registrationId", regId);
                    Logger.i(TAG, "Kayıtlı oturum bilgileri bulundu ve JS'e gönderiliyor.");
                    jsCallback(callbackId, true, session.toString());
                } catch (JSONException e) {
                    Logger.e(TAG, "Oturum bilgileri JSON'a çevrilirken hata.", e);
                    jsCallback(callbackId, false, "Oturum bilgileri alınırken hata: " + e.getMessage());
                }
            } else {
                Logger.i(TAG, "Kayıtlı oturum bilgisi bulunamadı.");
                jsCallback(callbackId, true, "null");
            }
        });
    }

    @JavascriptInterface
    public void clearSession(String callbackId) {
        backgroundExecutor.execute(() -> {
            try {
                String userId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
                if (userId != null) {
                    String alias = keyStoreManager.getDeviceSignatureAlias(userId);
                    if (alias != null) keyStoreManager.deleteRsaKeyPair(alias);
                    DatabaseManager.closeDatabaseForUser(userId);
                    SignalProtocolManager.removeInstance(userId);
                }
                SettingsManager.clearAll();
                Logger.i(TAG, "Oturum başarıyla temizlendi. Kullanıcının Signal anahtarları korundu.");
                jsCallback(callbackId, true, "{\"status\":\"ok\"}");
            } catch (Exception e) {
                jsCallback(callbackId, false, "Oturum temizlenirken hata: " + e.getMessage());
            }
        });
    }


    @JavascriptInterface
    public void saveServerUrl(String url, String callbackId) {
        Logger.d(TAG, "[JS -> Native] Sunucu adresi kaydetme isteği: " + url);
        backgroundExecutor.execute(() -> {
            try {
                if (url == null || url.isEmpty()) {
                    jsCallback(callbackId, false, "Sunucu adresi boş olamaz.");
                    return;
                }
                ApiService.setBaseUrl(url);
                SettingsManager.setString(SettingsManager.KEY_SERVER_URL, url);
                Logger.i(TAG, "Sunucu adresi başarıyla güncellendi: " + url);
                jsCallback(callbackId, true, "{\"status\":\"ok\"}");
            } catch (Exception e) {
                Logger.e(TAG, "Sunucu adresi ayarlanırken hata.", e);
                jsCallback(callbackId, false, "Sunucu adresi ayarlanırken hata.");
            }
        });
    }

    @JavascriptInterface
    public void getServerUrl(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Kayıtlı sunucu adresini getirme isteği.");
        String url = SettingsManager.getString(SettingsManager.KEY_SERVER_URL, "http://192.168.1.100:5000");
        jsCallback(callbackId, true, JSONObject.quote(url));
    }

    @JavascriptInterface
    public void testAuth(String callbackId) {
        Logger.i(TAG, "[JS -> Native] Authentication test isteği alındı.");
        backgroundExecutor.execute(() -> {
            try {
                // Check if user is already logged in
                String userId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
                String userEmail = SettingsManager.getString(SettingsManager.KEY_USER_EMAIL, null);
                
                if (userId != null && userEmail != null) {
                    // User is logged in, create simple user object
                    JSONObject result = new JSONObject();
                    result.put("authenticated", true);
                    
                    JSONObject user = new JSONObject();
                    user.put("id", userId);
                    user.put("email", userEmail);
                    result.put("user", user);
                    
                    jsCallback(callbackId, true, result.toString());
                    Logger.i(TAG, "User is authenticated: " + userEmail);
                } else {
                    // User is not logged in
                    JSONObject result = new JSONObject();
                    result.put("authenticated", false);
                    jsCallback(callbackId, true, result.toString());
                    Logger.i(TAG, "User is not authenticated");
                }
            } catch (Exception e) {
                Logger.e(TAG, "Authentication test error", e);
                jsCallback(callbackId, false, "Authentication test error: " + e.getMessage());
            }
        });
    }



    @JavascriptInterface
    public void logout(String callbackId) {
        Logger.i(TAG, "[JS -> Native] Logout isteği alındı.");
        backgroundExecutor.execute(() -> {
            try {
                // Clear session data
                SettingsManager.setString(SettingsManager.KEY_USER_UID, null);
                SettingsManager.setString(SettingsManager.KEY_USER_EMAIL, null);
                
                // Disconnect socket
                if (socketManager != null) {
                    socketManager.disconnect();
                }
                
                Logger.i(TAG, "Logout başarılı");
                jsCallback(callbackId, true, "{\"success\":true}");
            } catch (Exception e) {
                Logger.e(TAG, "Logout error", e);
                jsCallback(callbackId, false, "Logout error: " + e.getMessage());
            }
        });
    }

    @JavascriptInterface
    public void initializeAuthIfSessionExists(String callbackId) {
        backgroundExecutor.execute(() -> {
            try {
                String userId = SettingsManager.getString(SettingsManager.KEY_USER_UID, null);
                if (userId != null) {
                    String alias = keyStoreManager.getDeviceSignatureAlias(userId);
                    PrivateKey privateKey = keyStoreManager.getRsaPrivateKey(alias);
                    if (privateKey != null) {
                        AuthHelper.initialize(privateKey);
                        Logger.i(TAG, "AuthHelper, mevcut kullanıcıya özel PrivateKey ile başarıyla yeniden başlatıldı.");
                        jsCallback(callbackId, true, "{\"status\":\"ok\"}");
                    } else {
                        jsCallback(callbackId, false, "Güvenlik anahtarı bulunamadı. Lütfen tekrar giriş yapın.");
                    }
                } else {
                    jsCallback(callbackId, true, "{\"status\":\"no_session\"}");
                }
            } catch (Exception e) {
                jsCallback(callbackId, false, e.getMessage());
            }
        });
    }

    // YENİ: Bekleyen istekleri getirmek için JS'in çağıracağı yeni fonksiyon.
    // LOG: JS'in bekleyen istekleri çekebilmesi için getPendingRequests metodu eklendi.
    @JavascriptInterface
    public void getPendingRequests(String callbackId) {
        Logger.d(TAG, "[JS -> Native] Bekleyen sohbet isteklerini getirme (getPendingRequests) isteği alındı.");
        backgroundExecutor.execute(() -> apiService.getPendingRequests(
                response -> jsCallback(callbackId, true, response.toString()),
                error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
        ));
    }

    // YENİ: Sohbet isteğini kabul etme fonksiyonu (zaten vardı, log ekleyelim).
    @JavascriptInterface
    public void acceptChatRequest(String requestJson, String callbackId) {
        Logger.d(TAG, "[JS -> Native] Sohbet isteği kabul etme (acceptChatRequest) isteği alındı.");
        try {
            JSONObject body = new JSONObject(requestJson);
            String chatId = body.getString("chatId");
            apiService.acceptChatRequest(chatId,
                    response -> jsCallback(callbackId, true, response.toString()),
                    error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
            );
        } catch (JSONException e) {
            jsCallback(callbackId, false, "Geçersiz istek formatı.");
        }
    }

    // YENİ: Sohbet isteğini reddetme fonksiyonu.
    // LOG: JS'in sohbet isteklerini reddedebilmesi için rejectChatRequest metodu eklendi.
    @JavascriptInterface
    public void rejectChatRequest(String requestJson, String callbackId) {
        Logger.d(TAG, "[JS -> Native] Sohbet isteği reddetme (rejectChatRequest) isteği alındı.");
        try {
            JSONObject body = new JSONObject(requestJson);
            apiService.rejectChatRequest(body,
                    response -> jsCallback(callbackId, true, response.toString()),
                    error -> jsCallback(callbackId, false, getVolleyErrorMessage(error))
            );
        } catch (JSONException e) {
            jsCallback(callbackId, false, "Geçersiz istek formatı.");
        }
    }

    /**
     * Volley kütüphanesinden dönen hata nesnesini okunabilir bir string mesaja çevirir.
     * @param error VolleyError veya başka bir Exception nesnesi.
     * @return Kullanıcıya gösterilebilecek bir hata mesajı.
     */
    private String getVolleyErrorMessage(Object error) {
        String message = "Bilinmeyen bir ağ hatası oluştu.";
        if (error instanceof VolleyError) {
            VolleyError volleyError = (VolleyError) error;
            if (volleyError.networkResponse != null && volleyError.networkResponse.data != null) {
                try {
                    String errorJson = new String(volleyError.networkResponse.data, "UTF-8");
                    JSONObject errorObject = new JSONObject(errorJson);
                    message = errorObject.optString("message", "Sunucudan gelen hata mesajı anlaşılamadı.");
                } catch (Exception e) {
                    Logger.e(TAG, "Volley hata mesajı (JSON) parse edilemedi.", e);
                }
            } else if (volleyError.getMessage() != null) {
                message = volleyError.getMessage();
            }
        } else if (error instanceof Exception) {
            message = ((Exception) error).getMessage();
        } else if (error != null) {
            message = error.toString();
        }
        return message;
    }
}

