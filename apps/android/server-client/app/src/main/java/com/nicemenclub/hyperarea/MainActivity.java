package com.nicemenclub.hyperarea;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.appcompat.app.AppCompatActivity;
import androidx.localbroadcastmanager.content.LocalBroadcastManager;
import androidx.navigation.NavController;
import androidx.navigation.Navigation;

import com.nicemenclub.hyperarea.core.AppState;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.NotificationHelper;

import org.json.JSONException;
import org.json.JSONObject;
import com.nicemenclub.hyperarea.network.ApiService;
import com.nicemenclub.hyperarea.network.SocketManager;
import com.nicemenclub.hyperarea.R;
import com.android.volley.Response;
import com.android.volley.VolleyError;

import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Main Activity - Optimized WebView Architecture
 * This activity hosts fragments with WebViews and manages navigation,
 * lifecycle, and global app state efficiently.
 */
public class MainActivity extends AppCompatActivity {
    private static final String TAG = "MainActivity";
    
    // Navigation
    private NavController navController;
    
    // Services and managers
    public SocketManager socketManager; // Public for fragment access
    public ApiService apiService; // Public for fragment access
    private final Handler mainThreadHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService backgroundExecutor = Executors.newSingleThreadExecutor();
    
    // Global state management
    private final ArrayList<String> pendingMessages = new ArrayList<>();
    private boolean mIsPaused = false;
    private boolean isNavigationSetup = false;
    private Intent pendingIncomingCall = null;

    /**
     * Global BroadcastReceiver to handle app-wide events
     * Optimized for performance and memory management
     */
    private final BroadcastReceiver globalEventReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            final String action = intent.getAction();
            if (action == null) {
                Logger.w(TAG, "Empty action received, ignoring broadcast");
                return;
            }

            Logger.d(TAG, "Global broadcast received: " + action);

            // If app is paused, store the event for later processing
            if (mIsPaused) {
                String eventData = createJsonFromIntent(intent);
                if (eventData != null) {
                    Logger.i(TAG, "App in background, queuing event: " + action);
                    synchronized (pendingMessages) {
                        pendingMessages.add(eventData);
                    }
                }

                // Handle notifications for new messages
                if (SocketManager.ACTION_MESSAGE_DECRYPTED.equals(action)) {
                    handleNotificationForMessage(intent);
                }
                return;
            }

            // Process events on main thread
            mainThreadHandler.post(() -> {
                try {
                    Logger.i(TAG, "Processing action: " + action);
                    
                    switch (action) {
                        case SocketManager.ACTION_MESSAGE_DECRYPTED: {
                            handleMessageDecrypted(intent);
                            break;
                        }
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
                            Logger.w(TAG, "Unknown global broadcast action: " + action);
                            break;
                    }
                } catch (Exception e) {
                    Logger.e(TAG, "Error processing global broadcast event", e);
                }
            });
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Logger.i(TAG, "MainActivity onCreate: Optimized WebView architecture starting...");
        
        setContentView(R.layout.activity_main);

        // Initialize services
        initializeServices();
        
        // Setup Navigation Component
        setupNavigation();
        
        // Request permissions
        requestPermissions();
        
        Logger.i(TAG, "MainActivity onCreate: Optimized architecture setup completed");
    }

    @Override
    protected void onResume() {
        super.onResume();
        Logger.i(TAG, "MainActivity onResume: App coming to foreground");
        mIsPaused = false;
        AppState.isActivityVisible = true;
        
        // Process pending messages
        processPendingMessages();

        // Register global BroadcastReceiver
        registerGlobalReceiver();
    }

    @Override
    protected void onPause() {
        super.onPause();
        AppState.isActivityVisible = false;
        Logger.i(TAG, "MainActivity onPause: App going to background");
        mIsPaused = true;

        // Unregister global BroadcastReceiver
        unregisterGlobalReceiver();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        Logger.i(TAG, "MainActivity onDestroy: Cleaning up resources");
        
        try {
            // Shutdown executor
            if (backgroundExecutor != null && !backgroundExecutor.isShutdown()) {
                backgroundExecutor.shutdown();
            }
            
            // Clean up services
            if (socketManager != null) {
                socketManager.disconnect();
                socketManager = null;
            }
            
            if (apiService != null) {
                apiService = null;
            }
            
            // Clear pending messages
            synchronized (pendingMessages) {
                pendingMessages.clear();
            }
            
        } catch (Exception e) {
            Logger.e(TAG, "Error during cleanup", e);
        }
    }

    /**
     * Initialize all required services
     * Optimized for performance and memory efficiency
     */
    private void initializeServices() {
        try {
            apiService = ApiService.getInstance(this);
            socketManager = SocketManager.getInstance(this);
            Logger.d(TAG, "Services initialized successfully: apiService=" + (apiService != null) + ", socketManager=" + (socketManager != null));
        } catch (Exception e) {
            Logger.e(TAG, "Error initializing services", e);
            // Try fallback initialization
            try {
                if (apiService == null) {
                    apiService = ApiService.getInstance(this);
                }
                if (socketManager == null) {
                    socketManager = SocketManager.getInstance(this);
                }
                Logger.d(TAG, "Fallback services initialization: apiService=" + (apiService != null) + ", socketManager=" + (socketManager != null));
            } catch (Exception fallbackException) {
                Logger.e(TAG, "Fallback services initialization failed", fallbackException);
            }
        }
    }

    /**
     * Setup Navigation Component with error handling
     * Ensures navigation works properly across all fragments
     */
    private void setupNavigation() {
        try {
            // Use post() to ensure the view hierarchy is fully created
            findViewById(android.R.id.content).post(() -> {
                try {
                    navController = Navigation.findNavController(MainActivity.this, R.id.nav_host_fragment);
                    isNavigationSetup = true;
                    Logger.d(TAG, "Navigation Component setup completed successfully");
                    
                    // Handle pending incoming call if any
                    if (pendingIncomingCall != null) {
                        Logger.d(TAG, "Processing pending incoming call");
                        handleIncomingCall(pendingIncomingCall);
                        pendingIncomingCall = null;
                    }
                } catch (Exception e) {
                    Logger.e(TAG, "Navigation Component setup failed: " + e.getMessage(), e);
                    isNavigationSetup = false;
                    // Try again after a short delay
                    findViewById(android.R.id.content).postDelayed(() -> {
                        try {
                            navController = Navigation.findNavController(MainActivity.this, R.id.nav_host_fragment);
                            isNavigationSetup = true;
                            Logger.d(TAG, "Navigation Component setup completed on retry");
                        } catch (Exception retryException) {
                            Logger.e(TAG, "Navigation Component setup failed on retry: " + retryException.getMessage(), retryException);
                            isNavigationSetup = false;
                        }
                    }, 500);
                }
            });
        } catch (Exception e) {
            Logger.e(TAG, "Error setting up navigation", e);
            isNavigationSetup = false;
        }
    }

    /**
     * Register global BroadcastReceiver for app-wide events
     * Optimized for performance and memory management
     */
    private void registerGlobalReceiver() {
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(SocketManager.ACTION_MESSAGE_DECRYPTED);
            filter.addAction(SocketManager.ACTION_USER_ONLINE);
            filter.addAction(SocketManager.ACTION_USER_OFFLINE);
            filter.addAction(SocketManager.ACTION_INCOMING_CALL);
            filter.addAction(SocketManager.ACTION_CALL_ACCEPTED);
            filter.addAction(SocketManager.ACTION_CALL_REJECTED);
            filter.addAction(SocketManager.ACTION_CALL_ENDED);
            filter.addAction(SocketManager.ACTION_ICE_CANDIDATE);
            filter.addAction(SocketManager.ACTION_CALL_RINGING);
            filter.addAction(SocketManager.ACTION_ANSWER_MADE);
            
            LocalBroadcastManager.getInstance(this).registerReceiver(globalEventReceiver, filter);
            Logger.d(TAG, "Global BroadcastReceiver registered successfully");
        } catch (Exception e) {
            Logger.e(TAG, "Error registering global BroadcastReceiver", e);
        }
    }

    /**
     * Unregister global BroadcastReceiver
     * Prevents memory leaks and ensures proper cleanup
     */
    private void unregisterGlobalReceiver() {
        try {
            LocalBroadcastManager.getInstance(this).unregisterReceiver(globalEventReceiver);
            Logger.d(TAG, "Global BroadcastReceiver unregistered successfully");
        } catch (Exception e) {
            Logger.e(TAG, "Error unregistering global BroadcastReceiver", e);
        }
    }

    /**
     * Handle message decrypted event
     * Optimized for performance and error handling
     */
    private void handleMessageDecrypted(Intent intent) {
        try {
                            String senderId = intent.getStringExtra("senderId");
                            String plaintext = intent.getStringExtra("plaintext");
                            String messageId = intent.getStringExtra("messageId");
                            String chatId = intent.getStringExtra("chatId");

                            JSONObject messageData = new JSONObject();
                            messageData.put("fromUID", senderId);
                            messageData.put("plaintext", plaintext);
                            messageData.put("messageId", messageId);
                            messageData.put("chatId", chatId);

            Logger.i(TAG, "Message processed successfully: " + messageId);
            
        } catch (JSONException e) {
            Logger.e(TAG, "Error creating message JSON", e);
        } catch (Exception e) {
            Logger.e(TAG, "Error handling message decrypted event", e);
        }
    }

    /**
     * Handle incoming call event
     * Optimized for performance and proper navigation
     */
    private void handleIncomingCall(Intent intent) {
        try {
            final String incomingCallData = intent.getStringExtra(SocketManager.EXTRA_WEBRTC_DATA);
            Logger.i(TAG, "Incoming call received: " + incomingCallData);
            
                                JSONObject callData = new JSONObject(incomingCallData);
            String callerName = callData.optString("callerName", "Unknown User");
                                String callType = callData.optString("callType", "audio");
                                String callId = callData.optString("callId", "");
                                
            String title = callType.equals("video") ? "Video Call" : "Voice Call";
            String message = callerName + " is calling you";
            
            // Navigate to call fragment
            if (isNavigationSetup && navController != null) {
                Bundle args = new Bundle();
                args.putString("callId", callId);
                args.putString("callType", callType);
                args.putBoolean("isIncoming", true);
                args.putString("remoteUserName", callerName);
                args.putString("remoteUserId", callData.optString("callerId", ""));
                
                navController.navigate(R.id.action_main_to_call, args);
                Logger.i(TAG, "Navigated to call fragment for incoming call from: " + callerName);
            } else {
                Logger.e(TAG, "Navigation not ready, storing pending incoming call. isNavigationSetup=" + isNavigationSetup + ", navController=" + (navController != null));
                // Store the incoming call intent for later processing
                pendingIncomingCall = intent;
            }
            
            // Show heads-up notification
            Intent notificationIntent = new Intent(this, MainActivity.class);
            NotificationHelper.showHeadsUpNotification(this, title, message, notificationIntent);
            Logger.i(TAG, "Incoming call notification shown: " + callerName);
            
        } catch (JSONException e) {
            Logger.e(TAG, "Error parsing call data JSON", e);
        } catch (Exception e) {
            Logger.e(TAG, "Error handling incoming call", e);
        }
    }

    /**
     * Handle user online event
     * Optimized for performance
     */
    private void handleUserOnline(Intent intent) {
        try {
            final String onlineUserId = intent.getStringExtra(SocketManager.EXTRA_USER_ID);
            Logger.d(TAG, "User came online: " + onlineUserId);
        } catch (Exception e) {
            Logger.e(TAG, "Error handling user online event", e);
        }
    }

    /**
     * Handle user offline event
     * Optimized for performance
     */
    private void handleUserOffline(Intent intent) {
        try {
            final String offlineUserId = intent.getStringExtra(SocketManager.EXTRA_USER_ID);
            Logger.d(TAG, "User went offline: " + offlineUserId);
                            } catch (Exception e) {
            Logger.e(TAG, "Error handling user offline event", e);
        }
    }

    /**
     * Handle notification for new message when app is in background
     * Optimized for performance and error handling
     */
    private void handleNotificationForMessage(Intent intent) {
        try {
            final String senderId = intent.getStringExtra("senderId");
            final String messageContent = intent.getStringExtra("plaintext");
            final String chatId = intent.getStringExtra("chatId");

            // Get user name for notification
            apiService.getUserById(senderId,
                    new Response.Listener<JSONObject>() {
                        @Override
                        public void onResponse(JSONObject response) {
                            try {
                                String senderName = response.getString("username");
                                Logger.i(TAG, "Creating notification for message from: " + senderName);

                                Intent notificationIntent = new Intent(MainActivity.this, MainActivity.class);
                                notificationIntent.putExtra("chatId", chatId);
                                NotificationHelper.showHeadsUpNotification(MainActivity.this, senderName, messageContent, notificationIntent);

                            } catch (JSONException e) {
                                Logger.e(TAG, "Error parsing username from JSON", e);
                                showFallbackNotification(chatId, messageContent);
                            }
                        }
                    },
                    new Response.ErrorListener() {
                        @Override
                        public void onErrorResponse(VolleyError error) {
                            Logger.e(TAG, "Error getting username for notification", error);
                            showFallbackNotification(chatId, messageContent);
                        }
                    }
            );
                } catch (Exception e) {
            Logger.e(TAG, "Error handling notification for message", e);
        }
    }

    /**
     * Show fallback notification when username cannot be retrieved
     */
    private void showFallbackNotification(String chatId, String messageContent) {
        try {
            Intent notificationIntent = new Intent(this, MainActivity.class);
            notificationIntent.putExtra("chatId", chatId);
            NotificationHelper.showHeadsUpNotification(this, "New Message", messageContent, notificationIntent);
        } catch (Exception e) {
            Logger.e(TAG, "Error showing fallback notification", e);
        }
    }

    /**
     * Process pending messages that were received while app was paused
     * Optimized for performance and memory management
     */
    private void processPendingMessages() {
        synchronized (pendingMessages) {
            if (!pendingMessages.isEmpty()) {
                Logger.i(TAG, "Processing " + pendingMessages.size() + " pending messages");
                // Messages will be processed by individual fragments
                pendingMessages.clear();
            }
        }
    }

    /**
     * Create JSON from Intent for storing pending events
     * Optimized for performance and error handling
     */
    private String createJsonFromIntent(Intent intent) {
        try {
            JSONObject eventJson = new JSONObject();
            JSONObject dataJson = new JSONObject();
            String action = intent.getAction();
            eventJson.put("action", action);

            if (SocketManager.ACTION_MESSAGE_DECRYPTED.equals(action)) {
                dataJson.put("fromUID", intent.getStringExtra("senderId"));
                dataJson.put("plaintext", intent.getStringExtra("plaintext"));
                dataJson.put("messageId", intent.getStringExtra("messageId"));
                dataJson.put("chatId", intent.getStringExtra("chatId"));
            }

            eventJson.put("data", dataJson);
            return eventJson.toString();
        } catch (JSONException e) {
            Logger.e(TAG, "Error creating JSON from intent", e);
            return null;
        } catch (Exception e) {
            Logger.e(TAG, "Unexpected error creating JSON from intent", e);
            return null;
        }
    }

    /**
     * Request necessary permissions
     * Optimized for different Android versions
     */
    private void requestPermissions() {
        requestNotificationPermission();
        requestCallPermissions();
    }

    /**
     * Request notification permission for Android 13+
     * Optimized for performance
     */
    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Logger.d(TAG, "Checking notification permission for Android 13+");
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                Logger.i(TAG, "Requesting notification permission");
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 101);
            } else {
                Logger.d(TAG, "Notification permission already granted");
            }
        }
    }

    /**
     * Request call-related permissions
     * Optimized for different Android versions
     */
    private void requestCallPermissions() {
        ArrayList<String> permissionsToRequest = new ArrayList<>();
        
        // Android 14+ foreground service permission
        if (Build.VERSION.SDK_INT >= 34) {
            if (checkSelfPermission("android.permission.FOREGROUND_SERVICE_PHONE_CALL") 
                    != PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add("android.permission.FOREGROUND_SERVICE_PHONE_CALL");
            }
        }
        
        // Microphone permission
        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) 
                != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(android.Manifest.permission.RECORD_AUDIO);
        }
        
        // Camera permission
        if (checkSelfPermission(android.Manifest.permission.CAMERA) 
                != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(android.Manifest.permission.CAMERA);
        }
        
        // Audio settings permission
        if (checkSelfPermission(android.Manifest.permission.MODIFY_AUDIO_SETTINGS) 
                != PackageManager.PERMISSION_GRANTED) {
            permissionsToRequest.add(android.Manifest.permission.MODIFY_AUDIO_SETTINGS);
        }
        
        if (!permissionsToRequest.isEmpty()) {
            Logger.i(TAG, "Requesting call permissions: " + permissionsToRequest.toString());
            requestPermissions(permissionsToRequest.toArray(new String[0]), 102);
        } else {
            Logger.d(TAG, "All call permissions already granted");
        }
    }

    /**
     * Handle back button press with Navigation Component
     * Optimized for proper navigation flow
     */
    @Override
    public boolean onSupportNavigateUp() {
        if (isNavigationSetup && navController != null) {
            return navController.navigateUp() || super.onSupportNavigateUp();
        }
        return super.onSupportNavigateUp();
    }

    /**
     * Get navigation controller for external access
     * Used by fragments for navigation
     */
    public NavController getNavController() {
        return navController;
    }

    /**
     * Check if navigation is properly setup
     * Used by fragments to verify navigation availability
     */
    public boolean isNavigationReady() {
        return isNavigationSetup && navController != null;
    }
}