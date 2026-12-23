"use strict";

// =================================================================
// --- CALL JAVASCRIPT - OPTIMIZED VERSION ---
// =================================================================

// Logger for call
const callLogger = {
    info: (msg, data) => console.log(`[Call] ${msg}`, data || ''),
    error: (msg, data) => console.error(`[Call] ${msg}`, data || ''),
    warn: (msg, data) => console.warn(`[Call] ${msg}`, data || ''),
    debug: (msg, data) => console.debug(`[Call] ${msg}`, data || '')
};

// Call state
    let callState = {
    callId: null,
    callType: 'audio',
        isIncoming: false,
    remoteUserName: null,
    remoteUserId: null,
    isConnected: false,
        isMuted: false,
    isVideoEnabled: true
};

// UI elements
        const UI = {
    callerName: document.getElementById('caller-name'),
    callType: document.getElementById('call-type'),
    callStatus: document.getElementById('call-status'),
    incomingCallUI: document.getElementById('incoming-call-ui'),
    outgoingCallUI: document.getElementById('outgoing-call-ui'),
    activeCallUI: document.getElementById('active-call-ui'),
        acceptCallBtn: document.getElementById('accept-call-btn'),
        rejectCallBtn: document.getElementById('reject-call-btn'),
        endCallBtn: document.getElementById('end-call-btn'),
    micBtn: document.getElementById('mic-btn'),
    camBtn: document.getElementById('cam-btn'),
    speakerBtn: document.getElementById('speaker-btn'),
    localVideo: document.getElementById('local-video'),
    remoteVideo: document.getElementById('remote-video'),
    loadingOverlay: document.getElementById('loading-overlay'),
    toastContainer: document.getElementById('toast-container')
};

// Bridge ready callback
window.onBridgeReady = function() {
    console.log('📞 Call bridge ready');
    // Bridge is ready, can now receive calls from native
};

// Initialize call
window.initCall = function(callDataJson) {
    try {
        console.log('📞 Call başlatılıyor:', callDataJson);
        
        const callData = JSON.parse(callDataJson);
        
        // Update call state
        callState = {
            ...callState,
            callId: callData.callId,
            callType: callData.callType,
            isIncoming: callData.isIncoming,
            remoteUserName: callData.remoteUserName,
            remoteUserId: callData.remoteUserId
        };
        
        // Update UI
        updateCallUI();
        setupEventListeners();
        
        console.log('📞 Call başarıyla başlatıldı');
        
    } catch (error) {
        console.error('📞 Call başlatma hatası:', error);
        showToast('Call başlatılamadı', 'error');
    }
};

// Update call UI
function updateCallUI() {
    try {
        console.log('📞 Updating call UI with state:', callState);
        
        // Update caller name
        if (UI.callerName) {
            UI.callerName.textContent = callState.remoteUserName || 'Bilinmeyen Kullanıcı';
        }
        
        // Update call type
        if (UI.callType) {
            UI.callType.textContent = callState.callType === 'video' ? 'Video Call' : 'Voice Call';
        }
        
        // Show/hide appropriate UI based on call state
                if (callState.isIncoming) {
            // Incoming call UI
            if (UI.incomingCallUI) show(UI.incomingCallUI);
            if (UI.outgoingCallUI) hide(UI.outgoingCallUI);
            if (UI.activeCallUI) hide(UI.activeCallUI);
                } else {
            // Outgoing call UI
            if (UI.incomingCallUI) hide(UI.incomingCallUI);
            if (UI.outgoingCallUI) show(UI.outgoingCallUI);
            if (UI.activeCallUI) hide(UI.activeCallUI);
        }
        
        console.log('📞 Call UI updated successfully');
    } catch (error) {
        console.error('📞 Error updating call UI:', error);
    }
}

// Show element
function show(element) {
    if (element) element.style.display = 'flex';
}

// Hide element
function hide(element) {
    if (element) element.style.display = 'none';
}

// Setup event listeners
function setupEventListeners() {
    try {
        // Accept call button
        if (UI.acceptCallBtn) {
            UI.acceptCallBtn.addEventListener('click', acceptCall);
        }
        
        // Reject call button
        if (UI.rejectCallBtn) {
            UI.rejectCallBtn.addEventListener('click', rejectCall);
        }
        
        // End call button
        if (UI.endCallBtn) {
            UI.endCallBtn.addEventListener('click', endCall);
        }
        
        // Microphone button
        if (UI.micBtn) {
            UI.micBtn.addEventListener('click', toggleMute);
        }
        
        // Camera button
        if (UI.camBtn) {
            UI.camBtn.addEventListener('click', toggleVideo);
        }
        
        // Speaker button
        if (UI.speakerBtn) {
            UI.speakerBtn.addEventListener('click', toggleSpeaker);
        }
        
        console.log('📞 Event listeners setup complete');
    } catch (error) {
        console.error('📞 Error setting up event listeners:', error);
    }
}

// Accept call
function acceptCall() {
    try {
        console.log('📞 Accepting call:', callState.callId);
        
        // Send accept signal to native
        window.bridge.acceptCall(callState.callId, generateCallbackId());
        
        // Update UI to active call
        callState.isConnected = true;
        updateCallUI();
        
        // Show active call UI
        if (UI.incomingCallUI) hide(UI.incomingCallUI);
        if (UI.outgoingCallUI) hide(UI.outgoingCallUI);
        if (UI.activeCallUI) show(UI.activeCallUI);
        
        console.log('📞 Call accepted');
    } catch (error) {
        console.error('📞 Error accepting call:', error);
        showToast('Arama kabul edilemedi', 'error');
    }
}

// Reject call
function rejectCall() {
    try {
        console.log('📞 Rejecting call:', callState.callId);
        
        // Send reject signal to native
        window.bridge.rejectCall(callState.callId, generateCallbackId());
        
        console.log('📞 Call rejected');
    } catch (error) {
        console.error('📞 Error rejecting call:', error);
        showToast('Arama reddedilemedi', 'error');
    }
}

// End call
function endCall() {
    try {
        console.log('📞 Ending call:', callState.callId);
        
        // Send end signal to native
        window.bridge.endCall(callState.callId, callState.remoteUserId, generateCallbackId());
        
        console.log('📞 Call ended');
    } catch (error) {
        console.error('📞 Error ending call:', error);
        showToast('Arama sonlandırılamadı', 'error');
    }
}

// Toggle mute
function toggleMute() {
    try {
        callState.isMuted = !callState.isMuted;
        
        // Update UI
        if (UI.micBtn) {
            UI.micBtn.classList.toggle('muted', callState.isMuted);
        }
        
        // Send mute signal to native
        window.bridge.toggleMute(callState.isMuted, generateCallbackId());
        
        console.log('📞 Mute toggled:', callState.isMuted);
    } catch (error) {
        console.error('📞 Error toggling mute:', error);
    }
}

// Toggle video
function toggleVideo() {
    try {
        callState.isVideoEnabled = !callState.isVideoEnabled;
        
        // Update UI
        if (UI.camBtn) {
            UI.camBtn.classList.toggle('disabled', !callState.isVideoEnabled);
        }
        
        // Send video toggle signal to native
        window.bridge.toggleVideo(callState.isVideoEnabled, generateCallbackId());
        
        console.log('📞 Video toggled:', callState.isVideoEnabled);
    } catch (error) {
        console.error('📞 Error toggling video:', error);
    }
}

// Toggle speaker
function toggleSpeaker() {
    try {
        // Send speaker toggle signal to native
        window.bridge.toggleSpeaker(generateCallbackId());
        
        console.log('📞 Speaker toggled');
    } catch (error) {
        console.error('📞 Error toggling speaker:', error);
    }
}

// Generate callback ID
function generateCallbackId() {
    return `cb_${Date.now()}_${Math.random()}`;
}

// Show toast message
function showToast(message, type = 'info') {
    try {
        console.log(`📞 Toast [${type}]: ${message}`);
        // Simple toast implementation - can be enhanced later
        if (typeof window.showToast === 'function') {
            window.showToast(message, type);
        } else {
            // Fallback to console log
            console.log(`Toast: ${message}`);
        }
    } catch (error) {
        console.error('📞 Error showing toast:', error);
    }
}

// Handle WebRTC signal
window.onWebRtcSignal = function(signalDataJson) {
    try {
        console.log('📞 WebRTC signal received:', signalDataJson);
        
        const signalData = JSON.parse(signalDataJson);
        
        // Process WebRTC signal
        // This will be handled by the WebRTC implementation
        
        console.log('📞 WebRTC signal processed');
    } catch (error) {
        console.error('📞 Error processing WebRTC signal:', error);
    }
};

// Handle call ended
window.onCallEnded = function(callId) {
    try {
        console.log('📞 Call ended:', callId);
        
        // Update UI
        callState.isConnected = false;
        
        // Show call ended message
        showToast('Arama sonlandı', 'info');
        
        console.log('📞 Call ended processed');
    } catch (error) {
        console.error('📞 Error processing call ended:', error);
    }
};

// Handle call rejected
window.onCallRejected = function(callId) {
    try {
        console.log('📞 Call rejected:', callId);
        
        // Show call rejected message
        showToast('Arama reddedildi', 'info');
        
        console.log('📞 Call rejected processed');
    } catch (error) {
        console.error('📞 Error processing call rejected:', error);
    }
};

// Native callback handler
window.handleNativeCallback = function(callbackId, success, data) {
    console.log('📞 Native callback:', { callbackId, success, data });
    
    try {
        const result = JSON.parse(data);
        
        if (result.status === 'accepted') {
            showToast('Arama kabul edildi', 'success');
        } else if (result.status === 'rejected') {
            showToast('Arama reddedildi', 'info');
        } else if (result.status === 'ended') {
            showToast('Arama sonlandı', 'info');
        } else if (result.status === 'muted') {
            showToast('Mikrofon kapatıldı', 'info');
        } else if (result.status === 'unmuted') {
            showToast('Mikrofon açıldı', 'info');
        } else if (result.status === 'video_enabled') {
            showToast('Kamera açıldı', 'info');
        } else if (result.status === 'video_disabled') {
            showToast('Kamera kapatıldı', 'info');
        }
        
    } catch (error) {
        console.error('📞 Callback işleme hatası:', error);
    }
};

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
    console.log('📞 Call sayfası yüklendi');
    
    // Initialize call UI
    updateCallUI();
    
    console.log('📞 Call page initialization complete');
});

console.log('📞 Call JavaScript ready');