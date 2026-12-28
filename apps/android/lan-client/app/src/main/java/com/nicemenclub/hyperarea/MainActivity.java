package com.nicemenclub.hyperarea;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;

import com.google.android.gms.tasks.OnCompleteListener;
import com.google.android.gms.tasks.Task;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.nicemenclub.hyperarea.connection.TcpClientManager;
import com.nicemenclub.hyperarea.connection.TcpServer;
import com.nicemenclub.hyperarea.network.DeviceInfo;
import com.nicemenclub.hyperarea.network.DeviceInfoList;
import com.nicemenclub.hyperarea.network.DiscoveryManager;
import com.nicemenclub.hyperarea.network.NetworkConfig;
import com.nicemenclub.hyperarea.network.NetworkInterfaceHelper;
import com.nicemenclub.hyperarea.core.ClientConfig;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.Settings;
import com.nicemenclub.hyperarea.core.SystemInfoHelper;
import com.nicemenclub.hyperarea.core.MessageQueue;
import com.nicemenclub.hyperarea.security.SecureMessenger;
import com.nicemenclub.hyperarea.utils.MessageProcessor;
import com.nicemenclub.hyperarea.Core;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Date;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

public class MainActivity extends AppCompatActivity {
    private static final String TAG = "MainActivity";
    private WebView webView;
    private final Gson gson = new GsonBuilder().setDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ").create();
    private final ExecutorService backgroundExecutor = Executors.newCachedThreadPool();
    private final Handler mainThreadHandler = new Handler(Looper.getMainLooper());

    private DiscoveryManager discoveryManager;
    private TcpServer tcpServer;

    private BroadcastReceiver closeAppReceiver;
    private BroadcastReceiver networkChangeReceiver;


    // 1. Duyuruları (Broadcast'leri) yakalayacak olan alıcıyı (Receiver) tanımla
    private BroadcastReceiver tokenReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if ("FCM_NEW_TOKEN_ACTION".equals(intent.getAction())) {
                String token = intent.getStringExtra("token");
                Logger.d(TAG, "Yeni token BroadcastReceiver ile yakalandı: " + token);
                if (token != null) {
                    // Token'ı WebView'e gönder
                    sendTokenToServer(token);
                }
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webview);
        initializeWebView();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 101);
            }
        }

        if (savedInstanceState == null) {
            handleIncomingMessageFromIntent(getIntent());
        }

        backgroundExecutor.execute(this::startCoreServices);

        setupCloseAppReceiver();
        setupNetworkChangeReceiver();
        getFCMToken();
    }

    private void getFCMToken() {
        FirebaseMessaging.getInstance().getToken()
                .addOnCompleteListener(new OnCompleteListener<String>() {
                    @Override
                    public void onComplete(@NonNull Task<String> task) {
                        if (!task.isSuccessful()) {
                            Logger.w(TAG, "Fetching FCM registration token failed->"+task.getException());
                            return;
                        }

                        // Yeni FCM token'ını al
                        String token = task.getResult();

                        // Token'ı Logcat'te göster (test için)
                        Logger.d(TAG, "FCM Token: " + token);

                        sendTokenToServer(token);
                    }
                });
    }
    /**
     * Token'ı WebView'deki JavaScript fonksiyonuna gönderir.
     */
    void sendTokenToServer(String token) {

        // UID'yi Settings'ten veya SharedPreferences'tan al
        String userUID = Settings.getCurrent().getUserUID().toString();

        if (userUID == null || userUID.isEmpty()) {
            Logger.e(TAG, "WebView'e token gönderilemedi çünkü UID bulunamadı!");
            return;
        }

        String script = String.format("updateUserTokenOnServer('%s', '%s');", userUID, token);
        webView.evaluateJavascript(script, null);
        Logger.i(TAG, "Token, BroadcastReceiver aracılığıyla WebView'e gönderildi.");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingMessageFromIntent(intent);
    }

    @Override
    protected void onStart() {
        super.onStart();
        Core.setAppInForeground(true);

        Intent serviceIntent = new Intent(this, HyperMessageService.class);
        stopService(serviceIntent);
        Logger.i(TAG, "Uygulama açıldı, HyperMessageService durduruldu.");

        startTcpServer();

        processQueuedMessages();

        IntentFilter intentFilter = new IntentFilter(ConnectivityManager.CONNECTIVITY_ACTION);
        registerReceiver(networkChangeReceiver, intentFilter);
    }

    @Override
    protected void onStop() {
        super.onStop();
        Core.setAppInForeground(false);
        closeTcpServer();

        Intent serviceIntent = new Intent(this, HyperMessageService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent);
        } else {
            startService(serviceIntent);
        }
        Logger.i(TAG, "Uygulama arka plana geçti, HyperMessageService başlatıldı.");

        unregisterReceiver(networkChangeReceiver);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        Logger.i(TAG, "MainActivity yok ediliyor, tüm kaynaklar serbest bırakılıyor.");
        if (discoveryManager != null) {
            discoveryManager.close();
        }
        if (backgroundExecutor != null) {
            backgroundExecutor.shutdownNow();
        }
        LocalBroadcastManager.getInstance(this).unregisterReceiver(closeAppReceiver);
    }

    private void setupNetworkChangeReceiver() {
        networkChangeReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (ConnectivityManager.CONNECTIVITY_ACTION.equals(intent.getAction())) {
                    Logger.i(TAG, "Ağ bağlantısı durumu değişti. Ağ adaptörleri güncelleniyor.");
                    sendNetworkInterfacesToUi();
                }
            }
        };
    }

    private void setupCloseAppReceiver() {
        closeAppReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (HyperMessageService.ACTION_CLOSE_APP.equals(intent.getAction())) {
                    finishAndRemoveTask();
                    Logger.i(TAG, "Uygulama kapatılıyor.");
                }
            }
        };
        LocalBroadcastManager.getInstance(this).registerReceiver(closeAppReceiver,
                new IntentFilter(HyperMessageService.ACTION_CLOSE_APP));
    }

    private void handleIncomingMessageFromIntent(Intent intent) {
        if (intent != null && intent.hasExtra(HyperMessageService.EXTRA_MESSAGE_CONTENT)) {
            String encryptedMessage = intent.getStringExtra(HyperMessageService.EXTRA_MESSAGE_CONTENT);
            MessageProcessor.ProcessedMessage processedMessage = MessageProcessor.process(this, encryptedMessage);
            if (processedMessage != null) {
                processIncomingTcpMessage(processedMessage);
            } else {
                Logger.e(TAG, "Gelen mesaj işlenemedi.");
            }
            intent.removeExtra(HyperMessageService.EXTRA_MESSAGE_CONTENT);
        }
    }

    private void processQueuedMessages() {
        backgroundExecutor.execute(() -> {
            String message;
            while ((message = MessageQueue.pollMessage()) != null) {
                MessageProcessor.ProcessedMessage processedMessage = MessageProcessor.process(this, message);
                if (processedMessage != null) {
                    processIncomingTcpMessage(processedMessage);
                }
            }
            Logger.i(TAG, "Bekleyen tüm mesajlar işlendi.");
        });
    }

    private void startTcpServer() {
        backgroundExecutor.execute(() -> {
            if (tcpServer == null) {
                try {
                    tcpServer = new TcpServer();
                    tcpServer.setOnMessageReceivedListener(this::onTcpMessageReceived);
                    tcpServer.start();
                    Logger.i(TAG, "MainActivity TCP Sunucusu başarıyla başlatıldı.");
                } catch (Exception e) {
                    Logger.e(TAG, "MainActivity TCP Sunucusu başlatılırken hata!", e);
                }
            }
        });
    }

    private void onTcpMessageReceived(String encryptedJsonMessage) {
        MessageProcessor.ProcessedMessage processedMessage = MessageProcessor.process(this, encryptedJsonMessage);
        if (processedMessage != null) {
            processIncomingTcpMessage(processedMessage);
        } else {
            Logger.e(TAG, "Gelen TCP mesajı işlenemedi.");
        }
    }

    private void closeTcpServer() {
        if (tcpServer != null) {
            tcpServer.close();
            tcpServer = null;
            Logger.i(TAG, "MainActivity TCP Sunucusu kapatıldı.");
        }
    }

    private void startCoreServices() {
        try {
            SecureMessenger secureMessenger = Core.getSecureMessenger();
            if (secureMessenger == null) {
                Logger.e(TAG, "Core'da SecureMessenger başlatılamadı. Uygulama başlatılamıyor.");
                return;
            }

            if (Settings.getCurrent().getIp().getValue() == null ||
                    Settings.getCurrent().getIp().getValue().isEmpty()) {
                String localIp = SystemInfoHelper.getLocalIPAddress();
                Settings.setIp(localIp);
            }

            if (Settings.getCurrent().getAbout().getValue() == null ||
                    Settings.getCurrent().getAbout().getValue().isEmpty()) {
                Settings.setAbout("Merhaba, ben bir hiperalan kullanıcısıyım.");
            }

            if (Settings.getCurrent().getUserName().getValue() == null ||
                    Settings.getCurrent().getUserName().getValue().isEmpty()) {
                String deviceName = Build.MODEL;
                Settings.setUserName(deviceName);
            }

            String myIp = Settings.getCurrent().getIp().getValue();
            if (myIp == null || myIp.isEmpty() || myIp.equals("127.0.0.1")) {
                myIp = SystemInfoHelper.getLocalIPAddress();
                Settings.setIp(myIp);
            }

            discoveryManager = new DiscoveryManager(getApplicationContext(), myIp);
            discoveryManager.startListening();

            DeviceInfoList.addOnListUpdatedListener(this::updateDeviceListUI);

            Logger.i(TAG, "MainActivity servisleri başarıyla başlatıldı.");
        } catch (Exception e) {
            Logger.e(TAG, "Çekirdek servisler başlatılırken hata!", e);
        }
    }

    private void initializeWebView() {
        WebSettings webSettings = webView.getSettings();
        webSettings.setJavaScriptEnabled(true);
        webSettings.setDomStorageEnabled(true);
        webSettings.setAllowFileAccess(true);
        webSettings.setAllowUniversalAccessFromFileURLs(true);
        webSettings.setAllowFileAccessFromFileURLs(true);

        webView.addJavascriptInterface(new JsBridge(), "bridge");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                Logger.i(TAG, "Web sayfası yüklendi: " + url);
                sendNetworkInterfacesToUi();
            }
        });

        WebView.setWebContentsDebuggingEnabled(true);
        webView.loadUrl("file:///android_asset/html/main.html");
    }

    private void sendNetworkInterfacesToUi() {
        backgroundExecutor.execute(() -> {
            NetworkInterfaceHelper networkHelper = new NetworkInterfaceHelper();
            List<NetworkInterfaceHelper.NetworkInterfaceInfo> interfaces = networkHelper.getActiveNetworkInterfaces();
            // JavaScript'te listeyi temizlemek için yeni bir komut gönder
            mainThreadHandler.post(() -> webView.evaluateJavascript("window.clearNetworkInterfaces();", null));
            for (NetworkInterfaceHelper.NetworkInterfaceInfo netInterface : interfaces) {
                String json = gson.toJson(netInterface);
                String script = "window.loadNetworkInterface(" + json + ");";
                mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
            }
        });
    }

    private void sendInitialDataToUi() {
        Logger.i(TAG, "Arayüz hazır ('cefIsReady' alındı). Başlangıç verileri gönderiliyor...");

        sendNetworkInterfacesToUi();

        String username = Settings.getCurrent().getUserName().getValue();
        String about = Settings.getCurrent().getAbout().getValue();
        String uid = ClientConfig.getUserUID();
        joinMe();

        String safeUsername = JSONObject.quote(username);
        String safeAbout = JSONObject.quote(about);

        String script = String.format("window.loadPersonalInfo(%s, %s, '%s');", safeUsername, safeAbout, uid);
        mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
    }

    private void updateDeviceListUI() {
        List<DeviceInfo> allDevices = DeviceInfoList.getDeviceInfoList();
        List<DeviceInfo> filteredList = allDevices.stream()
                .filter(d -> d.getUserName() != null)
                .collect(Collectors.toList());

        String json = gson.toJson(filteredList);



        String script = "window.onDeviceListReceived(" + json + ");";
        mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
        Logger.i("updateDeviceListUI", "Cihaz listesi UI'a gönderildi!");
    }

    private void processIncomingTcpMessage(MessageProcessor.ProcessedMessage message) {
        backgroundExecutor.execute(() -> {
            if (message != null) {
                try {
                    String script = String.format("window.onMessageReceived('%s', %s);", message.senderUID, gson.toJson(message));
                    mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
                    Logger.i("MainActivity", message.senderName + " adlı kullanıcıdan gelen mesaj UI'a gönderildi.");
                } catch (Exception e) {
                    Logger.e(TAG, "Mesaj UI'a gönderilirken hata oluştu", e);
                }
            } else {
                Logger.e(TAG, "İşlenecek mesaj null.");
            }
        });
    }

    private void sendMessage(String targetUID, String messageJson, String messageId) {
        backgroundExecutor.execute(() -> {
            try {
                SecureMessenger secureMessenger = Core.getSecureMessenger();
                if (secureMessenger == null) {
                    Logger.e(TAG, "SecureMessenger nesnesi bulunamadı. Mesaj gönderilemedi.");
                    String script = String.format("window.onSendMessageStatus(false, '%s');", messageId);
                    mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
                    return;
                }

                String base64Message = android.util.Base64.encodeToString(messageJson.getBytes("UTF-8"), android.util.Base64.NO_WRAP);
                String base64From = android.util.Base64.encodeToString(ClientConfig.getUserUID().getBytes("UTF-8"), android.util.Base64.NO_WRAP);

                String targetPublicKey = DeviceInfoList.getPublicKeyByUID(targetUID);
                String targetIp = DeviceInfoList.getIpByUID(targetUID);

                if (targetPublicKey != null && targetIp != null) {
                    String encryptedJson = secureMessenger.encryptMessage(base64From, base64Message, targetPublicKey);
                    if (encryptedJson != null) {
                        TcpClientManager.sendAsync(targetIp, NetworkConfig.TCP_MESSAGE_PORT, encryptedJson)
                                .thenAccept(success -> {
                                    String script = String.format("window.onSendMessageStatus(%b, '%s');", success, messageId);
                                    mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
                                });
                    }
                } else {
                    String script = String.format("window.onSendMessageStatus(false, '%s');", messageId);
                    mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
                }
            } catch (Exception e) {
                Logger.e(TAG, "Mesaj gönderilirken hata oluştu.", e);
                String script = String.format("window.onSendMessageStatus(false, '%s');", messageId);
                mainThreadHandler.post(() -> webView.evaluateJavascript(script, null));
            }
        });
    }

    private void joinMe() {
        DeviceInfo myInitialDeviceInfo = new DeviceInfo();
        myInitialDeviceInfo.setIpAddress(Settings.getCurrent().getIp().getValue());
        myInitialDeviceInfo.setUserName(Settings.getCurrent().getUserName().getValue());
        myInitialDeviceInfo.setUID(ClientConfig.getUserUID());
        myInitialDeviceInfo.setPublicKey(ClientConfig.getRsaPublicKey());
        myInitialDeviceInfo.setLastSeen(new Date());
        myInitialDeviceInfo.setAbout(Settings.getCurrent().getAbout().getValue());
        myInitialDeviceInfo.setOnline(true);
        DeviceInfoList.addOrUpdateDeviceInfo(myInitialDeviceInfo, true);
    }

    private void selectNetwork(String ip) {
        restartIPServices(ip);
    }

    private void restartIPServices(String newIpAddress) {
        if (discoveryManager != null) {
            discoveryManager.close();
        }

        Settings.setIp(newIpAddress);
        try {
            discoveryManager = new DiscoveryManager(getApplicationContext(), newIpAddress);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
        discoveryManager.startListening();
    }

    public class JsBridge {
        @JavascriptInterface
        public void processCommand(String command, String arg1, String arg2, String arg3) {
            mainThreadHandler.post(() -> {
                switch (command) {
                    case "cefIsReady":
                        sendInitialDataToUi();
                        break;
                    case "sendMsg":
                        sendMessage(arg1, arg2, arg3);
                        break;
                    case "selectNetwork":
                        selectNetwork(arg1);
                        break;
                    case "setPersonalInfo":
                        Settings.setUserName(arg1);
                        Settings.setAbout(arg2);
                        if (discoveryManager != null) {
                            discoveryManager.broadcastInfoUpdate("UserName", arg1);
                            discoveryManager.broadcastInfoUpdate("About", arg2);
                        }
                        Logger.i(TAG, "Kişisel bilgiler güncellendi ve ağa duyuruldu: " + arg1);
                        break;
                    default:
                        Logger.w(TAG, "Bilinmeyen JS komutu: " + command);
                }
            });
        }
    }
}