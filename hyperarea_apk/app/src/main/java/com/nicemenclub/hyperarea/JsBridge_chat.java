package com.nicemenclub.hyperarea;

import android.app.Activity;
import android.content.Context;
import android.webkit.JavascriptInterface;

import androidx.fragment.app.Fragment;

import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.network.SocketManager;
import com.nicemenclub.hyperarea.network.ApiService;

import org.json.JSONObject;
import org.json.JSONException;

public class JsBridge_chat {
    private static final String TAG = "JsBridge_chat";
    
    private final Context mContext;
    private final SocketManager socketManager;
    private final ApiService apiService;
    
    public JsBridge_chat(Context context, SocketManager socketManager, ApiService apiService) {
        this.mContext = context;
        this.socketManager = socketManager;
        this.apiService = apiService;
        Logger.i(TAG, "JsBridge_chat başlatıldı");
    }
    
    @JavascriptInterface
    public void sendMessage(String messageData, String callbackId) {
        Logger.i(TAG, "Mesaj gönderiliyor: " + messageData);
        try {
            JSONObject message = new JSONObject(messageData);
            socketManager.sendMessage(message.toString());
            jsCallback(callbackId, true, "{\"status\":\"sent\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Mesaj gönderme hatası", e);
            jsCallback(callbackId, false, "Mesaj gönderilemedi: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void markMessagesAsRead(String chatId, String callbackId) {
        Logger.i(TAG, "Mesajlar okundu olarak işaretleniyor: " + chatId);
        try {
            socketManager.sendMessagesRead(chatId);
            if (callbackId != null) {
                jsCallback(callbackId, true, "{\"status\":\"read\"}");
            }
        } catch (Exception e) {
            Logger.e(TAG, "Mesaj okundu işaretleme hatası", e);
            if (callbackId != null) {
                jsCallback(callbackId, false, "Mesajlar okundu olarak işaretlenemedi: " + e.getMessage());
            }
        }
    }
    
    @JavascriptInterface
    public void startTyping(String chatId, String callbackId) {
        Logger.i(TAG, "Yazıyor durumu başlatılıyor: " + chatId);
        try {
            socketManager.sendTypingStart(chatId);
            jsCallback(callbackId, true, "{\"status\":\"typing\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Yazıyor durumu başlatma hatası", e);
            jsCallback(callbackId, false, "Yazıyor durumu başlatılamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void stopTyping(String chatId, String callbackId) {
        Logger.i(TAG, "Yazıyor durumu durduruluyor: " + chatId);
        try {
            socketManager.sendTypingStop(chatId);
            jsCallback(callbackId, true, "{\"status\":\"stopped\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Yazıyor durumu durdurma hatası", e);
            jsCallback(callbackId, false, "Yazıyor durumu durdurulamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void loadChatHistory(String chatId, String callbackId) {
        Logger.i(TAG, "Chat geçmişi yükleniyor: " + chatId);
        try {
            // API'den chat geçmişini al
            apiService.getChatHistory(chatId, new ApiService.ApiCallback() {
                @Override
                public void onSuccess(String response) {
                    Logger.i(TAG, "Chat geçmişi başarıyla yüklendi");
                    jsCallback(callbackId, true, response);
                }
                
                @Override
                public void onError(String error) {
                    Logger.e(TAG, "Chat geçmişi yükleme hatası: " + error);
                    jsCallback(callbackId, false, "Chat geçmişi yüklenemedi: " + error);
                }
            });
        } catch (Exception e) {
            Logger.e(TAG, "Chat geçmişi yükleme hatası", e);
            jsCallback(callbackId, false, "Chat geçmişi yüklenemedi: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void startCall(String callData, String callbackId) {
        Logger.i(TAG, "Arama başlatılıyor: " + callData);
        try {
            JSONObject call = new JSONObject(callData);
            socketManager.sendWebRtcSignal("call-user", call);
            jsCallback(callbackId, true, "{\"status\":\"calling\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Arama başlatma hatası", e);
            jsCallback(callbackId, false, "Arama başlatılamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void startVideoCall(String callData, String callbackId) {
        Logger.i(TAG, "Video arama başlatılıyor: " + callData);
        try {
            JSONObject call = new JSONObject(callData);
            call.put("callType", "video");
            socketManager.sendWebRtcSignal("call-user", call);
            jsCallback(callbackId, true, "{\"status\":\"video_calling\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Video arama başlatma hatası", e);
            jsCallback(callbackId, false, "Video arama başlatılamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void startAudioCall(String callData, String callbackId) {
        Logger.i(TAG, "Sesli arama başlatılıyor: " + callData);
        try {
            JSONObject call = new JSONObject(callData);
            call.put("callType", "audio");
            socketManager.sendWebRtcSignal("call-user", call);
            jsCallback(callbackId, true, "{\"status\":\"audio_calling\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Sesli arama başlatma hatası", e);
            jsCallback(callbackId, false, "Sesli arama başlatılamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void sendFile(String fileData, String callbackId) {
        Logger.i(TAG, "Dosya gönderiliyor: " + fileData);
        try {
            JSONObject file = new JSONObject(fileData);
            socketManager.sendMessage(file.toString());
            jsCallback(callbackId, true, "{\"status\":\"file_sent\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Dosya gönderme hatası", e);
            jsCallback(callbackId, false, "Dosya gönderilemedi: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void deleteMessage(String messageId, String callbackId) {
        Logger.i(TAG, "Mesaj siliniyor: " + messageId);
        try {
            JSONObject deleteData = new JSONObject();
            deleteData.put("messageId", messageId);
            deleteData.put("action", "delete");
            socketManager.sendMessage(deleteData.toString());
            jsCallback(callbackId, true, "{\"status\":\"deleted\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Mesaj silme hatası", e);
            jsCallback(callbackId, false, "Mesaj silinemedi: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void blockUser(String userId, String callbackId) {
        Logger.i(TAG, "Kullanıcı engelleniyor: " + userId);
        try {
            JSONObject blockData = new JSONObject();
            blockData.put("userId", userId);
            blockData.put("action", "block");
            socketManager.sendMessage(blockData.toString());
            jsCallback(callbackId, true, "{\"status\":\"blocked\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Kullanıcı engelleme hatası", e);
            jsCallback(callbackId, false, "Kullanıcı engellenemedi: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void unblockUser(String userId, String callbackId) {
        Logger.i(TAG, "Kullanıcı engeli kaldırılıyor: " + userId);
        try {
            JSONObject unblockData = new JSONObject();
            unblockData.put("userId", userId);
            unblockData.put("action", "unblock");
            socketManager.sendMessage(unblockData.toString());
            jsCallback(callbackId, true, "{\"status\":\"unblocked\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Kullanıcı engeli kaldırma hatası", e);
            jsCallback(callbackId, false, "Kullanıcı engeli kaldırılamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void getOnlineStatus(String userId, String callbackId) {
        Logger.i(TAG, "Online durumu sorgulanıyor: " + userId);
        try {
            JSONObject statusData = new JSONObject();
            statusData.put("userId", userId);
            statusData.put("action", "get_status");
            socketManager.sendMessage(statusData.toString());
            jsCallback(callbackId, true, "{\"status\":\"requested\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Online durumu sorgulama hatası", e);
            jsCallback(callbackId, false, "Online durumu sorgulanamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void reportUser(String reportData, String callbackId) {
        Logger.i(TAG, "Kullanıcı şikayet ediliyor: " + reportData);
        try {
            JSONObject report = new JSONObject(reportData);
            report.put("action", "report");
            socketManager.sendMessage(report.toString());
            jsCallback(callbackId, true, "{\"status\":\"reported\"}");
        } catch (JSONException e) {
            Logger.e(TAG, "Kullanıcı şikayet etme hatası", e);
            jsCallback(callbackId, false, "Kullanıcı şikayet edilemedi: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void closeChat(String callbackId) {
        Logger.i(TAG, "Chat kapatılıyor");
        try {
            // Mesajları okundu olarak işaretle
            // Bu işlem ChatActivity'de onBackPressed'de yapılıyor
            jsCallback(callbackId, true, "{\"status\":\"closed\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Chat kapatma hatası", e);
            jsCallback(callbackId, false, "Chat kapatılamadı: " + e.getMessage());
        }
    }
    
    @JavascriptInterface
    public void showToast(String message) {
        Logger.i(TAG, "Toast gösteriliyor: " + message);
        try {
            // Main thread'de toast göster
            ((Activity) mContext).runOnUiThread(() -> {
                android.widget.Toast.makeText(mContext, message, android.widget.Toast.LENGTH_SHORT).show();
            });
        } catch (Exception e) {
            Logger.e(TAG, "Toast gösterme hatası", e);
        }
    }
    
    @JavascriptInterface
    public void log(String message) {
        Logger.d(TAG, "JS Log: " + message);
    }
    
    @JavascriptInterface
    public void error(String message) {
        Logger.e(TAG, "JS Error: " + message);
    }
    
    @JavascriptInterface
    public void info(String message) {
        Logger.i(TAG, "JS Info: " + message);
    }
    
    @JavascriptInterface
    public void warn(String message) {
        Logger.w(TAG, "JS Warning: " + message);
    }
    
    private void jsCallback(String callbackId, boolean success, String data) {
        if (callbackId != null && !callbackId.isEmpty()) {
            try {
                String script = String.format("window.handleNativeCallback('%s', %s, '%s');", 
                    callbackId, success, data.replace("'", "\\'"));
                
                // WebView'e script gönder
                if (mContext instanceof MainActivity) {
                    MainActivity mainActivity = (MainActivity) mContext;
                    // Get current fragment and send script to its WebView
                    if (mainActivity.getSupportFragmentManager().getFragments().size() > 0) {
                        Fragment currentFragment = mainActivity.getSupportFragmentManager().getFragments().get(0);
                    }
                }
            } catch (Exception e) {
                Logger.e(TAG, "JS callback hatası", e);
            }
        }
    }
}
