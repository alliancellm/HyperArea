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
import com.nicemenclub.hyperarea.network.SocketManager;

import org.json.JSONObject;
import com.nicemenclub.hyperarea.JsBridge_hypercall;
import com.nicemenclub.hyperarea.MainActivity;

/**
 * Call Fragment - Optimized WebView Interface for Calls
 * This fragment provides a dedicated call interface with full WebView state preservation
 * and optimized lifecycle management for seamless call experience.
 */
public class CallFragment extends Fragment {
    private static final String TAG = "CallFragment";
    
    // WebView and UI components
    private WebView webView;
    private ProgressBar loadingIndicator;
    
    // Services and managers
    private SocketManager socketManager;
    private JsBridge_hypercall jsBridge;
    
    // State management
    private final Handler mainThreadHandler = new Handler(Looper.getMainLooper());
    private boolean isWebViewReady = false;
    private boolean isFragmentVisible = false;
    
    // Call data
    private String callId;
    private String callType;
    private boolean isIncoming;
    private String remoteUserName;
    private String remoteUserId;
    
    // WebView state preservation
    private Bundle webViewState;
    private static final String WEBVIEW_STATE_KEY = "call_webview_state";
    private static final String WEBVIEW_URL_KEY = "call_webview_url";

    /**
     * BroadcastReceiver for call-specific events
     * Optimized for performance and memory management
     */
    private final BroadcastReceiver callEventReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!isFragmentVisible) return;
            
            String action = intent.getAction();
            if (action == null) return;

            try {
                Logger.d(TAG, "Received call broadcast: " + action);
                
                switch (action) {
                    case SocketManager.ACTION_WEBRTC_SIGNAL: {
                        handleWebRtcSignal(intent);
                        break;
                    }
                    case SocketManager.ACTION_CALL_ENDED: {
                        handleCallEnded(intent);
                        break;
                    }
                    case SocketManager.ACTION_CALL_REJECTED: {
                        handleCallRejected(intent);
                        break;
                    }
                    default:
                        Logger.d(TAG, "Unhandled call broadcast action: " + action);
                        break;
                }
            } catch (Exception e) {
                Logger.e(TAG, "Error processing call broadcast event", e);
            }
        }
    };

    @Override
    public void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Logger.d(TAG, "CallFragment onCreate: Initializing fragment");
        
        // Retrieve arguments
        if (getArguments() != null) {
            callId = getArguments().getString("callId");
            callType = getArguments().getString("callType");
            isIncoming = getArguments().getBoolean("isIncoming", false);
            remoteUserName = getArguments().getString("remoteUserName");
            remoteUserId = getArguments().getString("remoteUserId");
            Logger.d(TAG, "CallFragment arguments: callId=" + callId + ", callType=" + callType + ", isIncoming=" + isIncoming + ", remoteUserName=" + remoteUserName);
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
        Logger.d(TAG, "CallFragment onCreateView: Creating view");
        View view = inflater.inflate(R.layout.fragment_call, container, false);
        
        // Initialize UI components
        webView = view.findViewById(R.id.callWebView);
        loadingIndicator = view.findViewById(R.id.loadingIndicator);
        
        return view;
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        Logger.d(TAG, "CallFragment onViewCreated: View created successfully");
        
        // Initialize services from MainActivity
        initializeServices();
        
        // Setup WebView after services are ready
        setupWebView();
        
        // Register BroadcastReceiver
        registerCallEventReceiver();
    }

    @Override
    public void onResume() {
        super.onResume();
        Logger.d(TAG, "CallFragment onResume: Fragment becoming visible");
        isFragmentVisible = true;
        
        // Re-register BroadcastReceiver
        registerCallEventReceiver();
        
        // Restore WebView state if needed
        if (webView != null && webViewState != null) {
            webView.restoreState(webViewState);
            Logger.d(TAG, "WebView state restored in onResume");
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        Logger.d(TAG, "CallFragment onPause: Fragment becoming invisible");
        isFragmentVisible = false;
        
        // Unregister BroadcastReceiver
        unregisterCallEventReceiver();
        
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
        Logger.d(TAG, "CallFragment onSaveInstanceState: Saving state");
        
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
        Logger.d(TAG, "CallFragment onDestroyView: Cleaning up view");
        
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
                Logger.d(TAG, "Services initialized from MainActivity: socketManager=" + (socketManager != null));
            } else {
                // Fallback initialization
                socketManager = SocketManager.getInstance(requireContext());
                Logger.d(TAG, "Services initialized as fallback: socketManager=" + (socketManager != null));
            }
        } catch (Exception e) {
            Logger.e(TAG, "Error initializing services", e);
        }
    }

    /**
     * Setup WebView with optimized settings for calls
     * Ensures proper performance and functionality for WebRTC
     */
    private void setupWebView() {
        Logger.d(TAG, "CallFragment WebView setup starting...");
        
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
            
            // Setup JsBridge for calls
            if (socketManager == null) {
                Logger.e(TAG, "SocketManager not initialized");
                // Try to reinitialize services
                initializeServices();
                if (socketManager == null) {
                    Logger.e(TAG, "SocketManager still not available after reinitialization");
                    return;
                }
            }
            jsBridge = new JsBridge_hypercall(requireContext(), webView);
            webView.addJavascriptInterface(jsBridge, "bridge");
            Logger.d(TAG, "Call JsBridge added to WebView successfully");
            
            // Setup WebViewClient
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    Logger.i(TAG, "CallFragment WebView page loaded: " + url);
                    
                    // Wait for JavaScript bridge to be ready
                    waitForBridgeReady(view);
                }
                
                @Override
                public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                    super.onPageStarted(view, url, favicon);
                    Logger.d(TAG, "CallFragment WebView page started: " + url);
                    
                    // Show loading indicator
                    if (loadingIndicator != null) {
                        loadingIndicator.setVisibility(View.VISIBLE);
                    }
                }
            });
            
            // Enable debugging in development
            WebView.setWebContentsDebuggingEnabled(true);
            
            // Load the call web content
            final String callUrl = "file:///android_asset/web_content/call/call.html";
            Logger.i(TAG, "CallFragment WebView loading: " + callUrl);
            webView.loadUrl(callUrl);
            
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
                            
                            // Pass initial call data to WebView
                            if (callId != null) {
                                try {
                                    JSONObject callData = new JSONObject();
                                    callData.put("callId", callId);
                                    callData.put("callType", callType);
                                    callData.put("isIncoming", isIncoming);
                                    callData.put("remoteUserName", remoteUserName);
                                    callData.put("remoteUserId", remoteUserId);
                                    
                                    String script = String.format("window.initCall('%s');", 
                                            callData.toString().replace("'", "\\'"));
                                    view.evaluateJavascript(script, null);
                                    Logger.d(TAG, "Initial call data passed to WebView: " + callData.toString());
                                } catch (Exception e) {
                                    Logger.e(TAG, "Error creating call data JSON", e);
                                }
                            }
                            
                            Logger.d(TAG, "CallFragment fully initialized and ready");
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
     * Register call-specific BroadcastReceiver
     * Optimized for performance and memory management
     */
    private void registerCallEventReceiver() {
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(SocketManager.ACTION_WEBRTC_SIGNAL);
            filter.addAction(SocketManager.ACTION_CALL_ENDED);
            filter.addAction(SocketManager.ACTION_CALL_REJECTED);
            
            LocalBroadcastManager.getInstance(requireContext()).registerReceiver(callEventReceiver, filter);
            Logger.d(TAG, "Call event receiver registered");
        } catch (Exception e) {
            Logger.e(TAG, "Error registering call event receiver", e);
        }
    }

    /**
     * Unregister call-specific BroadcastReceiver
     * Prevents memory leaks and unnecessary processing
     */
    private void unregisterCallEventReceiver() {
        try {
            LocalBroadcastManager.getInstance(requireContext()).unregisterReceiver(callEventReceiver);
            Logger.d(TAG, "Call event receiver unregistered");
        } catch (Exception e) {
            Logger.e(TAG, "Error unregistering call event receiver", e);
        }
    }

    /**
     * Handle WebRTC signal event
     * Updates WebView with WebRTC signal
     */
    private void handleWebRtcSignal(Intent intent) {
        try {
            String webrtcData = intent.getStringExtra(SocketManager.EXTRA_WEBRTC_DATA);
            Logger.d(TAG, "WebRTC signal event received: " + webrtcData);
            
            // Send event to WebView
            String script = String.format("window.onWebRtcSignal('%s');", 
                    webrtcData.replace("'", "\\'"));
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling WebRTC signal event", e);
        }
    }

    /**
     * Handle call ended event
     * Updates WebView with call end status
     */
    private void handleCallEnded(Intent intent) {
        try {
            String callId = intent.getStringExtra(SocketManager.EXTRA_CALL_ID);
            Logger.d(TAG, "Call ended event received for call: " + callId);
            
            // Send event to WebView
            String script = String.format("window.onCallEnded('%s');", callId);
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling call ended event", e);
        }
    }

    /**
     * Handle call rejected event
     * Updates WebView with call rejection status
     */
    private void handleCallRejected(Intent intent) {
        try {
            String callId = intent.getStringExtra(SocketManager.EXTRA_CALL_ID);
            Logger.d(TAG, "Call rejected event received for call: " + callId);
            
            // Send event to WebView
            String script = String.format("window.onCallRejected('%s');", callId);
            webView.post(() -> webView.evaluateJavascript(script, null));
            
        } catch (Exception e) {
            Logger.e(TAG, "Error handling call rejected event", e);
        }
    }

    /**
     * Get WebView instance for external access
     * Used by JsBridge_hypercall for JavaScript callbacks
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
