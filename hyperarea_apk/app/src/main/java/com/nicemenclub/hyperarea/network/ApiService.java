package com.nicemenclub.hyperarea.network;

import android.content.Context;
import com.android.volley.DefaultRetryPolicy;
import com.android.volley.Request;
import com.android.volley.RequestQueue;
import com.android.volley.Response;
import com.android.volley.toolbox.JsonArrayRequest;
import com.android.volley.toolbox.JsonObjectRequest;
import com.android.volley.toolbox.Volley;
import com.nicemenclub.hyperarea.core.Logger; // Logger sınıfını import ediyoruz
import com.nicemenclub.hyperarea.core.SettingsManager;
import com.nicemenclub.hyperarea.security.AuthHelper;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Map;

public class ApiService {
    
    public interface ApiCallback {
        void onSuccess(String response);
        void onError(String error);
    }
    private static final String TAG = "ApiService";
    private static ApiService instance;
    private final RequestQueue requestQueue;

    private static final int TIMEOUT_MS = 5000;

    private ApiService(Context context) {
        requestQueue = Volley.newRequestQueue(context.getApplicationContext());
        Logger.i(TAG, "Volley RequestQueue başlatıldı.");
        setBaseUrl("http://10.0.2.2:5999");

    }

    public static synchronized ApiService getInstance(Context context) {
        if (instance == null) {
            Logger.i(TAG, "ApiService örneği null, yeni bir tane oluşturuluyor...");
            instance = new ApiService(context);
            Logger.i(TAG, "ApiService singleton örneği başarıyla oluşturuldu.");
        }
        return instance;
    }

    /**
     * Sunucu adresini dinamik olarak ayarlar.
     * Bu metot, JsBridge üzerinden çağrılarak URL'nin güncellenmesini sağlar.
     * @param url Yeni sunucu adresi.
     */
    public static void setBaseUrl(String url) {
        if (url != null && !url.isEmpty()) {
            Logger.i(TAG, "BASE_URL değiştiriliyor. Eski: '" + SettingsManager.getString(SettingsManager.KEY_SERVER_URL,null) + "', Yeni: '" + url + "'");
            SettingsManager.setString(SettingsManager.KEY_SERVER_URL,url);
        } else {
            Logger.w(TAG, "setBaseUrl'e geçersiz veya boş bir URL gönderildi.");
        }
    }

    /**
     * SettingsManager'dan mevcut sunucu adresini alır.
     * @return Kayıtlı sunucu adresi.
     */
    private String getBaseUrl() {
        return SettingsManager.getString(SettingsManager.KEY_SERVER_URL, null);
    }

    public interface Callback<T> {
        void onSuccess(T response);
        void onError(Exception error);
    }

    private void addToRequestQueue(Request<?> req) {
        req.setRetryPolicy(new DefaultRetryPolicy(
                TIMEOUT_MS,
                DefaultRetryPolicy.DEFAULT_MAX_RETRIES,
                DefaultRetryPolicy.DEFAULT_BACKOFF_MULT));
        Logger.d(TAG, "İstek kuyruğa ekleniyor: " + req.getMethod() + " -> " + req.getUrl());
        requestQueue.add(req);
    }

    public void registerUser(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/register";
        Logger.i(TAG, "Kullanıcı kayıt isteği gönderiliyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener);
        addToRequestQueue(req);
    }

    public void login(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/login";
        Logger.i(TAG, "Giriş isteği gönderiliyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener);
        addToRequestQueue(req);
    }

    public void registerDevice(String authToken, JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/register-device";
        Logger.i(TAG, "Cihaz kayıt isteği gönderiliyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                Map<String, String> headers = new java.util.HashMap<>();
                headers.put("Authorization", "Bearer " + authToken);
                return headers;
            }
        };
        addToRequestQueue(req);
    }


    public void getMyAcceptedChats(Response.Listener<JSONArray> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/chats";
        Logger.i(TAG, "Kabul edilmiş sohbet listesi isteği gönderiliyor: " + url);


        JsonArrayRequest req = new JsonArrayRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void getMyChats(Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/chats";
        Logger.i(TAG, "Sohbet listesi isteği gönderiliyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void registerSignalKeys(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/keys/register";
        Logger.i(TAG, "Signal anahtarları kayıt isteği gönderiliyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() { return AuthHelper.getAuthHeaders(); }
        };
        addToRequestQueue(req);
    }

    public void getAllUsers(Response.Listener<JSONArray> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users";
        Logger.i(TAG, "Tüm kullanıcıları getirme isteği gönderiliyor: " + url);
        JsonArrayRequest req = new JsonArrayRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void sendChatRequest(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/chats/request";
        Logger.i(TAG, "Sohbet isteği gönderme talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void acceptChatRequest(String chatId, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/chats/accept/" + chatId;
        Logger.i(TAG, "Sohbet isteği kabul etme talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void getPendingRequests(Response.Listener<JSONArray> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/chats/requests";
        Logger.i(TAG, "Bekleyen sohbet istekleri talebi yapılıyor: " + url);
        JsonArrayRequest req = new JsonArrayRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }
    public void rejectChatRequest(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/chats/reject";
        Logger.i(TAG, "Sohbet isteği reddetme talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void getMessagesForChat(String chatId, Response.Listener<JSONArray> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/chats/" + chatId + "/messages";
        Logger.i(TAG, "Sohbet mesajları getirme talebi yapılıyor: " + url);
        JsonArrayRequest req = new JsonArrayRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void getMe(Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/me";
        Logger.i(TAG, "Kullanıcı profil bilgisi ('me') talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void getKeyBundlesForUser(String userId, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/keys/" + userId;
        Logger.i(TAG, "'" + userId + "' için anahtar paketi talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }

    public void sendMessage(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/messages/send";
        Logger.i(TAG, "Mesaj gönderme talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() { return AuthHelper.getAuthHeaders(); }
        };
        addToRequestQueue(req);
    }

    public void updateUserProfile(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/me";
        Logger.i(TAG, "Kullanıcı profili güncelleme talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.PUT, url, requestBody, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() { return AuthHelper.getAuthHeaders(); }
        };
        addToRequestQueue(req);
    }

    public void getUserById(String userId, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/" + userId;
        Logger.i(TAG, "'" + userId + "' ID'li kullanıcı bilgisi talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() { return AuthHelper.getAuthHeaders(); }
        };
        addToRequestQueue(req);
    }

    public void blockUser(JSONObject requestBody, Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/block";
        Logger.i(TAG, "Kullanıcı engelleme talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, requestBody, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() { return AuthHelper.getAuthHeaders(); }
        };
        addToRequestQueue(req);
    }
    public void testAuth(Response.Listener<JSONObject> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/auth/test";
        Logger.i(TAG, "Yetkilendirme testi talebi yapılıyor: " + url);
        JsonObjectRequest req = new JsonObjectRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() {
                return AuthHelper.getAuthHeaders();
            }
        };
        addToRequestQueue(req);
    }
    public void getBlockedUsers(Response.Listener<JSONArray> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/users/blocked";
        Logger.i(TAG, "Engellenen kullanıcılar listesi talebi yapılıyor: " + url);
        JsonArrayRequest req = new JsonArrayRequest(Request.Method.GET, url, null, listener, errorListener) {
            @Override
            public Map<String, String> getHeaders() { return AuthHelper.getAuthHeaders(); }
        };
        addToRequestQueue(req);
    }
    
    public void getChatHistory(String chatId, ApiCallback callback) {
        String url = getBaseUrl() + "/api/chat/" + chatId + "/messages";
        
        JsonArrayRequest req = new JsonArrayRequest(Request.Method.GET, url, null,
            response -> {
                Logger.i(TAG, "Chat geçmişi başarıyla alındı: " + chatId);
                callback.onSuccess(response.toString());
            },
            error -> {
                Logger.e(TAG, "Chat geçmişi alınamadı: " + error.getMessage());
                callback.onError(error.getMessage());
            }
        ) {
            @Override
            public Map<String, String> getHeaders() { return AuthHelper.getAuthHeaders(); }
        };
        addToRequestQueue(req);
    }

    // Authentication methods
    public void login(String loginData, Response.Listener<String> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/auth/login";
        
        try {
            JSONObject jsonData = new JSONObject(loginData);
            JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, jsonData,
                response -> {
                    Logger.i(TAG, "Login request successful");
                    listener.onResponse(response.toString());
                },
                error -> {
                    Logger.e(TAG, "Login request failed: " + error.getMessage());
                    errorListener.onErrorResponse(error);
                }
            );
            addToRequestQueue(req);
        } catch (Exception e) {
            Logger.e(TAG, "Error creating login request", e);
            errorListener.onErrorResponse(new com.android.volley.VolleyError("Invalid login data"));
        }
    }

    public void register(String registerData, Response.Listener<String> listener, Response.ErrorListener errorListener) {
        String url = getBaseUrl() + "/api/auth/register";
        
        try {
            JSONObject jsonData = new JSONObject(registerData);
            JsonObjectRequest req = new JsonObjectRequest(Request.Method.POST, url, jsonData,
                response -> {
                    Logger.i(TAG, "Register request successful");
                    listener.onResponse(response.toString());
                },
                error -> {
                    Logger.e(TAG, "Register request failed: " + error.getMessage());
                    errorListener.onErrorResponse(error);
                }
            );
            addToRequestQueue(req);
        } catch (Exception e) {
            Logger.e(TAG, "Error creating register request", e);
            errorListener.onErrorResponse(new com.android.volley.VolleyError("Invalid register data"));
        }
    }


}