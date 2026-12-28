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
import com.nicemenclub.hyperarea.JsBridge;
import com.nicemenclub.hyperarea.MainActivity;

/**
 * Main Fragment - Optimized WebView Interface for Main Screen
 * This fragment provides the main interface with full WebView state preservation
 * and optimized lifecycle management for seamless user experience.
 */
public class MainFragment extends Fragment {
    private static final String TAG = "MainFragment";
    
    // WebView and UI components
    private WebView webView;
    private ProgressBar loadingIndicator;
    
    // Services and managers
    private SocketManager socketManager;
    private ApiService apiService;
    private JsBridge jsBridge;
    
    // State management
    private final Handler mainThreadHandler = new Handler(Looper.getMainLooper());
    private boolean isWebViewReady = false;
    private boolean isFragmentVisible = false;
    
    // WebView state preservation
    private Bundle webViewState;
    private static final String WEBVIEW_STATE_KEY = "main_webview_state";
    private static final String WEBVIEW_URL_KEY = "main_webview_url";

    /**
     * BroadcastReceiver for main fragment events
     * Optimized for performance and memory management
     */
    private final BroadcastReceiver fragmentEventReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!isFragmentVisible) return;
            
            String action = intent.getAction();
            if (action == null) return;

            try {
                Logger.d(TAG, "Received broadcast: " + action);
                
                switch (action) {
                    case SocketManager.ACTION_INCOMING_CALL: {
                        handleIncomingCall(intent);
                        break;
                    }
                    case SocketManager.ACTION_USER_ONLINE: {
                        handleUserOnline(intent);
                        break;
                    }
                    case SocketManager.ACTION_USER_OFFLINE: {
                        handleUserOffline(intent);
                        break;
                    }
                    default:
                        Logger.d(TAG, "Unhandled broadcast action: " + action);
                        break;
                }
            } catch (Exception e) {
                Logger.e(TAG, "Error processing broadcast event", e);
            }
        }
    };

    @Override
    public void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Logger.d(TAG, "MainFragment onCreate: Initializing fragment");
        
        // Restore WebView state if available
        if (savedInstanceState != null) {
            webViewState = savedInstanceState.getBundle(WEBVIEW_STATE_KEY);
            Logger.d(TAG, "WebView state restored from savedInstanceState");
        }
    }

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        Logger.d(TAG, "MainFragment onCreateView: Creating view");
        View view = inflater.inflate(R.layout.fragment_main, container, false);
        
        // Initialize UI components
        webView = view.findViewById(R.id.mainWebView);
        loadingIndicator = view.findViewById(R.id.loadingIndicator);
        
        return view;
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        Logger.d(TAG, "MainFragment onViewCreated: View created successfully");
        
        // Initialize services from MainActivity
        initializeServices();
        
        // Setup WebView after services are ready
        setupWebView();
        
        // Register BroadcastReceiver
        registerFragmentEventReceiver();
    }

    @Override
    public void onResume() {
        super.onResume();
        Logger.d(TAG, "MainFragment onResume: Fragment becoming visible");
        isFragmentVisible = true;
        
        // Re-register BroadcastReceiver
        registerFragmentEventReceiver();
        
        // Restore WebView state if needed
        if (webView != null && webViewState != null) {
            webView.restoreState(webViewState);
            Logger.d(TAG, "WebView state restored in onResume");
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        Logger.d(TAG, "MainFragment onPause: Fragment becoming invisible");
        isFragmentVisible = false;
        
        // Unregister BroadcastReceiver
        unregisterFragmentEventReceiver();
        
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
        Logger.d(TAG, "MainFragment onSaveInstanceState: Saving state");
        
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
        Logger.d(TAG, "MainFragment onDestroyView: Cleaning up view");
        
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
     * Ensures proper performance and functionality
     */
    private void setupWebView() {
        Logger.d(TAG, "MainFragment WebView setup starting...");
        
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
            
            // Setup JsBridge
            if (apiService == null || socketManager == null) {
                Logger.e(TAG, "Services not initialized: apiService=" + (apiService != null) + ", socketManager=" + (socketManager != null));
                // Try to reinitialize services
                initializeServices();
                if (apiService == null || socketManager == null) {
                    Logger.e(TAG, "Services still not available after reinitialization");
                    return;
                }
            }
            jsBridge = new JsBridge(requireContext(), webView, apiService, socketManager);
            webView.addJavascriptInterface(jsBridge, "bridge");
            Logger.d(TAG, "JsBridge added to WebView successfully");
            
            // Setup WebViewClient
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    Logger.i(TAG, "MainFragment WebView page loaded: " + url);
                    
                    // Wait for JavaScript bridge to be ready
                    waitForBridgeReady(view);
                }
                
                @Override
                public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                    super.onPageStarted(view, url, favicon);
                    Logger.d(TAG, "MainFragment WebView page started: " + url);
                    
                    // Show loading indicator
                    if (loadingIndicator != null) {
                        loadingIndicator.setVisibility(View.VISIBLE);
                    }
                }
            });
            
            // Enable debugging in development
            WebView.setWebContentsDebuggingEnabled(true);
            
            // Load the main web content
            final String appUrl = "file:///android_asset/web_content/login.html";
            Logger.i(TAG, "MainFragment WebView loading: " + appUrl);
            webView.loadUrl(appUrl);
            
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
                            
                            Logger.d(TAG, "MainFragment fully initialized and ready");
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
     * Register fragment-specific BroadcastReceiver
     * Optimized for performance and memory management
     */
    private void registerFragmentEventReceiver() {
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(SocketManager.ACTION_INCOMING_CALL);
            filter.addAction(SocketManager.ACTION_USER_ONLINE);
            filter.addAction(SocketManager.ACTION_USER_OFFLINE);
            
            LocalBroadcastManager.getInstance(requireContext()).registerReceiver(fragmentEventReceiver, filter);
            Logger.d(TAG, "Fragment event receiver registered");
        } catch (Exception e) {
            Logger.e(TAG, "Error registering fragment event receiver", e);
        }
    }

    /**
     * Unregister fragment-specific BroadcastReceiver
     * Prevents memory leaks and unnecessary processing
     */
    private void unregisterFragmentEventReceiver() {
        try {
            LocalBroadcastManager.getInstance(requireContext()).unregisterReceiver(fragmentEventReceiver);
            Logger.d(TAG, "Fragment event receiver unregistered");
        } catch (Exception e) {
            Logger.e(TAG, "Error unregistering fragment event receiver", e);
        }
    }

    /**
     * Handle incoming call event
     * Optimized for performance and proper navigation
     */
    private void handleIncomingCall(Intent intent) {
        try {
            String incomingCallData = intent.getStringExtra(SocketManager.EXTRA_WEBRTC_DATA);
            Logger.i(TAG, "Incoming call event received: " + incomingCallData);
            
            // Parse call data
            JSONObject callData = new JSONObject(incomingCallData);
            String callerName = callData.optString("callerName", "Unknown User");
            String callType = callData.optString("callType", "audio");
            String callId = callData.optString("callId", "");
            String callerId = callData.optString("callerId", "");
            
            // Navigate to call fragment
            if (getActivity() instanceof MainActivity) {
                MainActivity mainActivity = (MainActivity) getActivity();
                if (mainActivity.isNavigationReady()) {
                    Bundle args = new Bundle();
                    args.putString("callId", callId);
                    args.putString("callType", callType);
                    args.putBoolean("isIncoming", true);
                    args.putString("remoteUserName", callerName);
                    args.putString("remoteUserId", callerId);
                    
                    mainActivity.getNavController().navigate(R.id.action_main_to_call, args);
                    Logger.i(TAG, "Navigated to call fragment for incoming call from: " + callerName);
                } else {
                    Logger.e(TAG, "Navigation not ready, cannot navigate to call fragment");
                }
            }
            
            // Send event to WebView
            String script = String.format("window.onIncomingCall('%s');", 
                    incomingCallData.replace("'", "\\'"));
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling incoming call event", e);
        }
    }

    /**
     * Handle user online event
     * Updates WebView with user status
     */
    private void handleUserOnline(Intent intent) {
        try {
            String userStatusData = intent.getStringExtra(SocketManager.EXTRA_USER_STATUS_DATA);
            Logger.d(TAG, "User online event received: " + userStatusData);
            
            // Send event to WebView
            String script = String.format("window.onUserStatusChange('%s');", 
                    userStatusData.replace("'", "\\'"));
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling user online event", e);
        }
    }

    /**
     * Handle user offline event
     * Updates WebView with user status
     */
    private void handleUserOffline(Intent intent) {
        try {
            String userStatusData = intent.getStringExtra(SocketManager.EXTRA_USER_STATUS_DATA);
            Logger.d(TAG, "User offline event received: " + userStatusData);
            
            // Send event to WebView
            String script = String.format("window.onUserStatusChange('%s');", 
                    userStatusData.replace("'", "\\'"));
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling user offline event", e);
        }
    }

    /**
     * Get WebView instance for external access
     * Used by MainActivity for global WebView operations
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