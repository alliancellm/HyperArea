package com.nicemenclub.hyperarea;

import android.content.Context;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.network.ApiService;
import com.nicemenclub.hyperarea.network.SocketManager;
import com.nicemenclub.hyperarea.security.KeyStoreManager;

import org.json.JSONObject;

public class JsBridge_hypercall {
    private static final String TAG = "JsBridgeHyperCall";
    private final Context mContext;
    private final WebView mWebView;
    private final SocketManager socketManager;
    
    public JsBridge_hypercall(Context context, WebView webView) {
        this.mContext = context;
        this.mWebView = webView;
        this.socketManager = SocketManager.getInstance(context);
        Logger.i(TAG, "JsBridge_hypercall başarıyla başlatıldı.");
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
    public void endCall(String callId, String targetUserId, String callbackId) {
        Logger.i(TAG, "Arama sonlandırılıyor. Call ID: " + callId + ", Target User ID: " + targetUserId);
        try {
            // Server'a arama sonlandırma sinyali gönder
            JSONObject endData = new JSONObject();
            endData.put("callId", callId);
            endData.put("targetUserId", targetUserId);
            socketManager.sendWebRtcSignal("call-ended", endData);
            
            // Navigate back to main fragment
            if (mContext instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) mContext;
                if (mainActivity.isNavigationReady()) {
                    mainActivity.getNavController().navigateUp();
                }
            }
            
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Arama sonlandırılamadı", e);
            jsCallback(callbackId, false, "Arama sonlandırılamadı: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void toggleMute(boolean isMuted, String callbackId) {
        Logger.i(TAG, "Mikrofon durumu değiştiriliyor: " + isMuted);
        try {
            JSONObject muteData = new JSONObject();
            muteData.put("muted", isMuted);
            socketManager.sendWebRtcSignal("mute_toggle", muteData);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Mikrofon durumu değiştirilemedi", e);
            jsCallback(callbackId, false, "Mikrofon durumu değiştirilemedi: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void toggleVideo(boolean isVideoOn, String callbackId) {
        Logger.i(TAG, "Kamera durumu değiştiriliyor: " + isVideoOn);
        try {
            JSONObject videoData = new JSONObject();
            videoData.put("videoOn", isVideoOn);
            socketManager.sendWebRtcSignal("video_toggle", videoData);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Kamera durumu değiştirilemedi", e);
            jsCallback(callbackId, false, "Kamera durumu değiştirilemedi: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void answerCall(String callId, String callbackId) {
        Logger.i(TAG, "Gelen arama kabul ediliyor. Call ID: " + callId);
        try {
            JSONObject answerData = new JSONObject();
            answerData.put("callId", callId);
            socketManager.sendWebRtcSignal("answer-made", answerData);
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Arama kabul edilemedi", e);
            jsCallback(callbackId, false, "Arama kabul edilemedi: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void rejectCall(String callId, String callbackId) {
        Logger.i(TAG, "Gelen arama reddediliyor. Call ID: " + callId);
        try {
            JSONObject rejectData = new JSONObject();
            rejectData.put("callId", callId);
            socketManager.sendWebRtcSignal("call-rejected", rejectData);
            
            // Navigate back to main fragment
            if (mContext instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) mContext;
                if (mainActivity.isNavigationReady()) {
                    mainActivity.getNavController().navigateUp();
                }
            }
            
            jsCallback(callbackId, true, "{\"status\":\"ok\"}");
        } catch (Exception e) {
            Logger.e(TAG, "Arama reddedilemedi", e);
            jsCallback(callbackId, false, "Arama reddedilemedi: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public void playIncomingCallSound() {
        Logger.i(TAG, "Gelen arama sesi çalınıyor");
        try {
            // Gelen arama sesi çalma işlemi
            // Bu fonksiyon native tarafında ses çalma işlemini tetikleyecek
            // Şimdilik sadece log yazıyoruz
            Logger.i(TAG, "Gelen arama sesi çalma işlemi başlatıldı");
            
            // TODO: MediaPlayer ile ses dosyasını çal
            // String soundPath = "android_asset/web_content/sounds/incoming_call.mp3";
            // MediaPlayer mediaPlayer = MediaPlayer.create(mContext, Uri.parse(soundPath));
            // mediaPlayer.start();
        } catch (Exception e) {
            Logger.e(TAG, "Gelen arama sesi çalınamadı", e);
        }
    }

    @JavascriptInterface
    public void playOutgoingCallSound() {
        Logger.i(TAG, "Çıkan arama sesi çalınıyor");
        try {
            // Çıkan arama sesi çalma işlemi (dıııt dıııt)
            Logger.i(TAG, "Çıkan arama sesi çalma işlemi başlatıldı");
            
            // TODO: MediaPlayer ile ses dosyasını çal
            // String soundPath = "android_asset/web_content/sounds/outgoing_call.mp3";
            // MediaPlayer mediaPlayer = MediaPlayer.create(mContext, Uri.parse(soundPath));
            // mediaPlayer.start();
        } catch (Exception e) {
            Logger.e(TAG, "Çıkan arama sesi çalınamadı", e);
        }
    }

    private void jsCallback(String callbackId, boolean success, String data) {
        String script = String.format("window.handleNativeCallback('%s', %s, '%s');", 
                callbackId, success ? "null" : "'error'", data);
        mWebView.post(() -> mWebView.evaluateJavascript(script, null));
    }
}