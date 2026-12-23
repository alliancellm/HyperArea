package com.nicemenclub.hyperarea.fragments;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;

import com.nicemenclub.hyperarea.R;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.network.ApiService;
import com.nicemenclub.hyperarea.network.SocketManager;

import org.json.JSONObject;
import com.nicemenclub.hyperarea.JsBridge_chat;
import com.nicemenclub.hyperarea.MainActivity;

/**
 * Chat Fragment - Optimized WebView Interface for Chat
 * This fragment provides a dedicated chat interface with full WebView state preservation
 * and optimized lifecycle management for seamless chat experience.
 */
public class ChatFragment extends Fragment {
    private static final String TAG = "ChatFragment";
    
    // WebView and UI components
    private WebView webView;
    private ProgressBar loadingIndicator;
    
    // Services and managers
    private SocketManager socketManager;
    private ApiService apiService;
    private JsBridge_chat jsBridge;
    
    // State management
    private final Handler mainThreadHandler = new Handler(Looper.getMainLooper());
    private boolean isWebViewReady = false;
    private boolean isFragmentVisible = false;
    
    // Chat data
    private String chatId;
    private String remoteUserId;
    private String remoteUserName;
    
    // WebView state preservation
    private Bundle webViewState;
    private static final String WEBVIEW_STATE_KEY = "chat_webview_state";
    private static final String WEBVIEW_URL_KEY = "chat_webview_url";

    /**
     * BroadcastReceiver for chat-specific events
     * Optimized for performance and memory management
     */
    private final BroadcastReceiver chatEventReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!isFragmentVisible) return;
            
            String action = intent.getAction();
            if (action == null) return;

            try {
                Logger.d(TAG, "Received chat broadcast: " + action);
                
                switch (action) {
                    case SocketManager.ACTION_NEW_MESSAGE: {
                        handleNewMessage(intent);
                        break;
                    }
                    case SocketManager.ACTION_MESSAGE_DECRYPTED: {
                        handleMessageDecrypted(intent);
                        break;
                    }
                    case SocketManager.ACTION_TYPING_START: {
                        handleTypingStart(intent);
                        break;
                    }
                    case SocketManager.ACTION_TYPING_STOP: {
                        handleTypingStop(intent);
                        break;
                    }
                    case SocketManager.ACTION_MESSAGES_READ: {
                        handleMessagesRead(intent);
                        break;
                    }
                    default:
                        Logger.d(TAG, "Unhandled chat broadcast action: " + action);
                        break;
                }
            } catch (Exception e) {
                Logger.e(TAG, "Error processing chat broadcast event", e);
            }
        }
    };

    @Override
    public void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Logger.d(TAG, "ChatFragment onCreate: Initializing fragment");
        
        // Retrieve arguments
        if (getArguments() != null) {
            chatId = getArguments().getString("chatId");
            remoteUserId = getArguments().getString("remoteUserId");
            remoteUserName = getArguments().getString("remoteUserName");
            Logger.d(TAG, "ChatFragment arguments: chatId=" + chatId + ", remoteUserId=" + remoteUserId + ", remoteUserName=" + remoteUserName);
        }
        
        // Restore WebView state if available
        if (savedInstanceState != null) {
            webViewState = savedInstanceState.getBundle(WEBVIEW_STATE_KEY);
            Logger.d(TAG, "WebView state restored from savedInstanceState");
        }
    }

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        Logger.d(TAG, "ChatFragment onCreateView: Creating view");
        View view = inflater.inflate(R.layout.fragment_chat, container, false);
        
        // Initialize UI components
        webView = view.findViewById(R.id.chatWebView);
        loadingIndicator = view.findViewById(R.id.loadingIndicator);
        
        return view;
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        Logger.d(TAG, "ChatFragment onViewCreated: View created successfully");
        
        // Initialize services from MainActivity
        initializeServices();
        
        // Setup WebView after services are ready
        setupWebView();
        
        // Register BroadcastReceiver
        registerChatEventReceiver();
    }

    @Override
    public void onResume() {
        super.onResume();
        Logger.d(TAG, "ChatFragment onResume: Fragment becoming visible");
        isFragmentVisible = true;
        
        // Re-register BroadcastReceiver
        registerChatEventReceiver();
        
        // Restore WebView state if needed
        if (webView != null && webViewState != null) {
            webView.restoreState(webViewState);
            Logger.d(TAG, "WebView state restored in onResume");
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        Logger.d(TAG, "ChatFragment onPause: Fragment becoming invisible");
        isFragmentVisible = false;
        
        // Unregister BroadcastReceiver
        unregisterChatEventReceiver();
        
        // Save WebView state
        if (webView != null) {
            webViewState = new Bundle();
            webView.saveState(webViewState);
            Logger.d(TAG, "WebView state saved in onPause");
        }
    }

    @Override
    public void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        Logger.d(TAG, "ChatFragment onSaveInstanceState: Saving state");
        
        // Save WebView state
        if (webView != null) {
            Bundle webViewBundle = new Bundle();
            webView.saveState(webViewBundle);
            outState.putBundle(WEBVIEW_STATE_KEY, webViewBundle);
            outState.putString(WEBVIEW_URL_KEY, webView.getUrl());
            Logger.d(TAG, "WebView state saved to outState");
        }
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        Logger.d(TAG, "ChatFragment onDestroyView: Cleaning up view");
        
        // Clean up WebView
        if (webView != null) {
            webView.removeAllViews();
            webView.destroy();
            webView = null;
        }
        
        // Clean up JsBridge
        if (jsBridge != null) {
            jsBridge = null;
        }
        
        isWebViewReady = false;
    }

    /**
     * Initialize services from MainActivity
     * Optimized for performance and error handling
     */
    private void initializeServices() {
        try {
            if (getActivity() instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) getActivity();
                socketManager = mainActivity.socketManager;
                apiService = mainActivity.apiService;
                Logger.d(TAG, "Services initialized from MainActivity: socketManager=" + (socketManager != null) + ", apiService=" + (apiService != null));
            } else {
                // Fallback initialization
                socketManager = SocketManager.getInstance(requireContext());
                apiService = ApiService.getInstance(requireContext());
                Logger.d(TAG, "Services initialized as fallback: socketManager=" + (socketManager != null) + ", apiService=" + (apiService != null));
            }
        } catch (Exception e) {
            Logger.e(TAG, "Error initializing services", e);
        }
    }

    /**
     * Setup WebView with optimized settings
     * Ensures proper performance and functionality for chat
     */
    private void setupWebView() {
        Logger.d(TAG, "ChatFragment WebView setup starting...");
        
        try {
            // Configure WebView settings
            WebSettings webSettings = webView.getSettings();
            webSettings.setJavaScriptEnabled(true);
            webSettings.setDomStorageEnabled(true);
            webSettings.setAllowFileAccess(true);
            webSettings.setAllowUniversalAccessFromFileURLs(true);
            webSettings.setAllowFileAccessFromFileURLs(true);
            webSettings.setCacheMode(WebSettings.LOAD_DEFAULT);
            webSettings.setDatabaseEnabled(true);
            webSettings.setGeolocationEnabled(true);
            webSettings.setMediaPlaybackRequiresUserGesture(false);
            
            // Enable hardware acceleration for better performance
            webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            
            // Setup JsBridge for chat
            if (apiService == null || socketManager == null) {
                Logger.e(TAG, "Services not initialized: apiService=" + (apiService != null) + ", socketManager=" + (socketManager != null));
                // Try to reinitialize services
                initializeServices();
                if (apiService == null || socketManager == null) {
                    Logger.e(TAG, "Services still not available after reinitialization");
                    return;
                }
            }
            jsBridge = new JsBridge_chat(requireContext(), socketManager, apiService);
            webView.addJavascriptInterface(jsBridge, "bridge");
            Logger.d(TAG, "Chat JsBridge added to WebView successfully");
            
            // Setup WebViewClient
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    Logger.i(TAG, "ChatFragment WebView page loaded: " + url);
                    
                    // Wait for JavaScript bridge to be ready
                    waitForBridgeReady(view);
                }
                
                @Override
                public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                    super.onPageStarted(view, url, favicon);
                    Logger.d(TAG, "ChatFragment WebView page started: " + url);
                    
                    // Show loading indicator
                    if (loadingIndicator != null) {
                        loadingIndicator.setVisibility(View.VISIBLE);
                    }
                }
            });
            
            // Enable debugging in development
            WebView.setWebContentsDebuggingEnabled(true);
            
            // Load the chat web content
            final String chatUrl = "file:///android_asset/web_content/chat/chat.html";
            Logger.i(TAG, "ChatFragment WebView loading: " + chatUrl);
            webView.loadUrl(chatUrl);
            
        } catch (Exception e) {
            Logger.e(TAG, "Error setting up WebView", e);
        }
    }

    /**
     * Wait for JavaScript bridge to be ready
     * Ensures proper communication between Java and JavaScript
     */
    private void waitForBridgeReady(WebView view) {
        mainThreadHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (view.getUrl() != null && view.getUrl().startsWith("file://")) {
                    view.evaluateJavascript("typeof window.bridge !== 'undefined'", result -> {
                        if ("true".equals(result)) {
                            Logger.i(TAG, "JavaScript bridge ready, calling onBridgeReady");
                            isWebViewReady = true;
                            view.evaluateJavascript("window.onBridgeReady();", null);
                            
                            // Hide loading indicator
                            if (loadingIndicator != null) {
                                loadingIndicator.setVisibility(View.GONE);
                            }
                            
                            // Pass initial chat data to WebView
                            if (chatId != null && remoteUserId != null && remoteUserName != null) {
                                try {
                                    JSONObject chatData = new JSONObject();
                                    chatData.put("chatId", chatId);
                                    chatData.put("remoteUserId", remoteUserId);
                                    chatData.put("remoteUserName", remoteUserName);
                                    chatData.put("remoteUserAvatar", getArguments().getString("remoteUserAvatar"));
                                    chatData.put("currentUserId", getArguments().getString("currentUserId"));
                                    chatData.put("currentUserName", getArguments().getString("currentUserName"));
                                    
                                    String script = String.format("window.initializeChat('%s');", 
                                            chatData.toString().replace("'", "\\'"));
                                    view.evaluateJavascript(script, null);
                                    Logger.d(TAG, "Initial chat data passed to WebView: " + chatData.toString());
                                } catch (Exception e) {
                                    Logger.e(TAG, "Error creating chat data JSON", e);
                                }
                            }
                            
                            Logger.d(TAG, "ChatFragment fully initialized and ready");
                        } else {
                            Logger.w(TAG, "JavaScript bridge not ready, retrying...");
                            mainThreadHandler.postDelayed(this, 100);
                        }
                    });
                }
            }
        }, 100);
    }

    /**
     * Register chat-specific BroadcastReceiver
     * Optimized for performance and memory management
     */
    private void registerChatEventReceiver() {
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(SocketManager.ACTION_NEW_MESSAGE);
            filter.addAction(SocketManager.ACTION_MESSAGE_DECRYPTED);
            filter.addAction(SocketManager.ACTION_TYPING_START);
            filter.addAction(SocketManager.ACTION_TYPING_STOP);
            filter.addAction(SocketManager.ACTION_MESSAGES_READ);
            
            LocalBroadcastManager.getInstance(requireContext()).registerReceiver(chatEventReceiver, filter);
            Logger.d(TAG, "Chat event receiver registered");
        } catch (Exception e) {
            Logger.e(TAG, "Error registering chat event receiver", e);
        }
    }

    /**
     * Unregister chat-specific BroadcastReceiver
     * Prevents memory leaks and unnecessary processing
     */
    private void unregisterChatEventReceiver() {
        try {
            LocalBroadcastManager.getInstance(requireContext()).unregisterReceiver(chatEventReceiver);
            Logger.d(TAG, "Chat event receiver unregistered");
        } catch (Exception e) {
            Logger.e(TAG, "Error unregistering chat event receiver", e);
        }
    }

    /**
     * Handle new message event
     * Updates WebView with new message
     */
    private void handleNewMessage(Intent intent) {
        try {
            String messageData = intent.getStringExtra(SocketManager.EXTRA_MESSAGE_DATA);
            Logger.d(TAG, "New message event received: " + messageData);
            
            // Send event to WebView
            String script = String.format("window.onNewMessage('%s');", 
                    messageData.replace("'", "\\'"));
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling new message event", e);
        }
    }

    /**
     * Handle message decrypted event
     * Updates WebView with decrypted message
     */
    private void handleMessageDecrypted(Intent intent) {
        try {
            String plaintextMessage = intent.getStringExtra(SocketManager.EXTRA_PLAINTEXT_MESSAGE);
            String senderId = intent.getStringExtra(SocketManager.EXTRA_SENDER_ID);
            Logger.d(TAG, "Message decrypted event received from: " + senderId);
            
            // Send event to WebView
            String script = String.format("window.onMessageDecrypted('%s', '%s');", 
                    plaintextMessage.replace("'", "\\'"), senderId);
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling message decrypted event", e);
        }
    }

    /**
     * Handle typing start event
     * Updates WebView with typing indicator
     */
    private void handleTypingStart(Intent intent) {
        try {
            String userId = intent.getStringExtra(SocketManager.EXTRA_USER_ID);
            Logger.d(TAG, "Typing start event received from: " + userId);
            
            // Send event to WebView
            String script = String.format("window.onTypingStart('%s');", userId);
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling typing start event", e);
        }
    }

    /**
     * Handle typing stop event
     * Updates WebView with typing indicator
     */
    private void handleTypingStop(Intent intent) {
        try {
            String userId = intent.getStringExtra(SocketManager.EXTRA_USER_ID);
            Logger.d(TAG, "Typing stop event received from: " + userId);
            
            // Send event to WebView
            String script = String.format("window.onTypingStop('%s');", userId);
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling typing stop event", e);
        }
    }

    /**
     * Handle messages read event
     * Updates WebView with read status
     */
    private void handleMessagesRead(Intent intent) {
        try {
            String chatId = intent.getStringExtra(SocketManager.EXTRA_CHAT_ID);
            Logger.d(TAG, "Messages read event received for chat: " + chatId);
            
            // Send event to WebView
            String script = String.format("window.onMessagesRead('%s');", chatId);
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling messages read event", e);
        }
    }

    /**
     * Get WebView instance for external access
     * Used by JsBridge_chat for JavaScript callbacks
     */
    public WebView getWebView() {
        return webView;
    }

    /**
     * Check if WebView is ready for communication
     * Used by MainActivity to ensure proper timing
     */
    public boolean isWebViewReady() {
        return isWebViewReady;
    }
}