"use strict";

// =================================================================
// --- CHAT JAVASCRIPT - OPTIMIZED VERSION ---
// =================================================================

// Logger for chat
const chatLogger = {
    info: (msg, data) => console.log(`[Chat] ${msg}`, data || ''),
    error: (msg, data) => console.error(`[Chat] ${msg}`, data || ''),
    warn: (msg, data) => console.warn(`[Chat] ${msg}`, data || ''),
    debug: (msg, data) => console.debug(`[Chat] ${msg}`, data || '')
};

// Chat state
let chatState = {
    chatId: null,
    remoteUserId: null,
    remoteUserName: null,
    remoteUserAvatar: null,
    currentUserId: null,
    currentUserName: null,
    isOnline: false
};

// UI elements
const UI = {
    messageInput: document.getElementById('message-input'),
    sendButton: document.getElementById('send-button'),
    messagesContainer: document.getElementById('messages-container'),
    userInfo: document.getElementById('user-info'),
    userName: document.getElementById('user-name'),
    userStatus: document.getElementById('user-status'),
    userAvatar: document.getElementById('user-avatar'),
    backButton: document.getElementById('back-button'),
    moreButton: document.getElementById('more-button'),
    moreMenu: document.getElementById('more-menu'),
    loadingOverlay: document.getElementById('loading-overlay'),
    toastContainer: document.getElementById('toast-container')
};

// Bridge ready callback
window.onBridgeReady = function() {
    console.log('📱 Chat bridge ready');
    // Bridge is ready, can now receive calls from native
};

// Initialize chat
window.initializeChat = function(chatDataJson) {
    try {
        console.log('📱 Chat başlatılıyor:', chatDataJson);
        
        const chatData = JSON.parse(chatDataJson);
        
        // Update chat state
        chatState = {
            ...chatState,
            chatId: chatData.chatId,
            remoteUserId: chatData.remoteUserId,
            remoteUserName: chatData.remoteUserName,
            remoteUserAvatar: chatData.remoteUserAvatar,
            currentUserId: chatData.currentUserId,
            currentUserName: chatData.currentUserName,
            isOnline: true
        };
        
        // Update UI
        updateUserInfo();
        setupEventListeners();
        loadChatHistory();
        
        console.log('📱 Chat başarıyla başlatıldı');
        
    } catch (error) {
        console.error('📱 Chat başlatma hatası:', error);
        showToast('Chat başlatılamadı', 'error');
    }
};

// Update user info in UI
function updateUserInfo() {
    try {
    if (UI.userName) {
        UI.userName.textContent = chatState.remoteUserName || 'Bilinmeyen Kullanıcı';
    }
    
    if (UI.userStatus) {
        UI.userStatus.textContent = chatState.isOnline ? 'Çevrimiçi' : 'Çevrimdışı';
            UI.userStatus.className = chatState.isOnline ? 'status online' : 'status offline';
    }
    
        if (UI.userAvatar && chatState.remoteUserAvatar) {
            UI.userAvatar.src = chatState.remoteUserAvatar;
    }
    
        console.log('📱 User info updated');
    } catch (error) {
        console.error('📱 Error updating user info:', error);
    }
}

// Setup event listeners
function setupEventListeners() {
    try {
    // Send button
        if (UI.sendButton) {
            UI.sendButton.addEventListener('click', sendMessage);
    }
    
    // Message input
    if (UI.messageInput) {
            UI.messageInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });
        
            UI.messageInput.addEventListener('input', function() {
                // Handle typing indicators
                if (this.value.trim()) {
                    startTyping();
                } else {
                    stopTyping();
                }
            });
        }
        
        // Back button
        if (UI.backButton) {
            UI.backButton.addEventListener('click', function() {
                window.bridge.closeChat(generateCallbackId());
            });
        }
        
        // More button
        if (UI.moreButton) {
            UI.moreButton.addEventListener('click', function() {
                toggleMoreMenu();
            });
    }
    
    // More menu items
        if (UI.moreMenu) {
            const profileItem = UI.moreMenu.querySelector('[data-action="profile"]');
            const blockItem = UI.moreMenu.querySelector('[data-action="block"]');
            const reportItem = UI.moreMenu.querySelector('[data-action="report"]');
            
            if (profileItem) {
                profileItem.addEventListener('click', viewProfile);
            }
            
            if (blockItem) {
                blockItem.addEventListener('click', blockUser);
            }
            
            if (reportItem) {
                reportItem.addEventListener('click', reportUser);
            }
        }
        
        console.log('📱 Event listeners setup complete');
    } catch (error) {
        console.error('📱 Error setting up event listeners:', error);
    }
}

// Load chat history
function loadChatHistory() {
    try {
        if (chatState.chatId) {
    window.bridge.loadChatHistory(chatState.chatId, generateCallbackId());
        }
    } catch (error) {
        console.error('📱 Error loading chat history:', error);
    }
}

// Send message
function sendMessage() {
    try {
        if (!UI.messageInput || !UI.messageInput.value.trim()) {
            return;
        }
        
    const messageText = UI.messageInput.value.trim();
        UI.messageInput.value = '';
    
    // Create message object
    const message = {
        chatId: chatState.chatId,
        content: messageText,
            timestamp: Date.now(),
            senderId: chatState.currentUserId,
            receiverId: chatState.remoteUserId
        };
        
        // Send message via bridge
    window.bridge.sendMessage(JSON.stringify(message), generateCallbackId());
    
        // Add message to UI immediately
        addMessageToUI(message, true);
        
        console.log('📱 Message sent:', messageText);
    } catch (error) {
        console.error('📱 Error sending message:', error);
        showToast('Mesaj gönderilemedi', 'error');
    }
}

// Add message to UI
function addMessageToUI(message, isOwn) {
    try {
        if (!UI.messagesContainer) return;
        
        const messageElement = document.createElement('div');
        messageElement.className = `message ${isOwn ? 'own' : 'other'}`;
        
        const time = new Date(message.timestamp).toLocaleTimeString('tr-TR', {
            hour: '2-digit',
            minute: '2-digit'
        });
        
        messageElement.innerHTML = `
            <div class="message-content">${message.content}</div>
            <div class="message-time">${time}</div>
        `;
        
        UI.messagesContainer.appendChild(messageElement);
        UI.messagesContainer.scrollTop = UI.messagesContainer.scrollHeight;
        
        console.log('📱 Message added to UI');
    } catch (error) {
        console.error('📱 Error adding message to UI:', error);
    }
}

// Start typing
function startTyping() {
    try {
        if (chatState.chatId) {
        window.bridge.startTyping(chatState.chatId, generateCallbackId());
        }
    } catch (error) {
        console.error('📱 Error starting typing:', error);
    }
}

// Stop typing
function stopTyping() {
    try {
        if (chatState.chatId) {
        window.bridge.stopTyping(chatState.chatId, generateCallbackId());
        }
    } catch (error) {
        console.error('📱 Error stopping typing:', error);
    }
}

// Toggle more menu
function toggleMoreMenu() {
    try {
        if (UI.moreMenu) {
            UI.moreMenu.style.display = UI.moreMenu.style.display === 'block' ? 'none' : 'block';
        }
    } catch (error) {
        console.error('📱 Error toggling more menu:', error);
    }
}

// View profile
function viewProfile() {
    try {
        // Create profile data
        const profileData = {
            userId: chatState.remoteUserId,
            username: chatState.remoteUserName,
            avatar: chatState.remoteUserAvatar,
            isOnline: chatState.isOnline,
            lastSeen: chatState.isOnline ? 'Çevrimiçi' : 'Son görülme: Bilinmiyor'
        };
        
        // Show profile modal or navigate to profile
        showProfileModal(profileData);
        UI.moreMenu.style.display = 'none';
    } catch (error) {
        console.error('📱 Profil görüntüleme hatası:', error);
        showToast('Profil görüntülenemedi', 'error');
    }
}

// Show profile modal
function showProfileModal(profileData) {
    // Create modal HTML
    const modalHTML = `
        <div id="profile-modal" class="profile-modal-overlay">
            <div class="profile-modal">
                <div class="profile-modal-header">
                    <h3>Profil Bilgileri</h3>
                    <button id="close-profile-modal" class="close-btn">&times;</button>
                </div>
                <div class="profile-modal-content">
                    <div class="profile-avatar">
                        <img src="${profileData.avatar || 'img/account.png'}" alt="${profileData.username}">
                        <div class="status-indicator ${profileData.isOnline ? 'online' : 'offline'}"></div>
                    </div>
                    <div class="profile-info">
                        <h4>${profileData.username}</h4>
                        <p class="status">${profileData.lastSeen}</p>
                        <p class="user-id">ID: ${profileData.userId}</p>
                    </div>
                    <div class="profile-actions">
                        <button id="start-call-btn" class="btn btn-primary">Ara</button>
                        <button id="start-video-call-btn" class="btn btn-secondary">Video Ara</button>
                    </div>
                </div>
            </div>
        </div>
    `;
    
    // Add modal to body
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    // Setup event listeners
    const modal = document.getElementById('profile-modal');
    const closeBtn = document.getElementById('close-profile-modal');
    const callBtn = document.getElementById('start-call-btn');
    const videoCallBtn = document.getElementById('start-video-call-btn');
    
    // Close modal
    closeBtn.addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.remove();
    });
    
    // Call actions
    callBtn.addEventListener('click', () => {
        startCall('audio');
        modal.remove();
    });
    
    videoCallBtn.addEventListener('click', () => {
        startCall('video');
        modal.remove();
    });
}

// Start call
function startCall(callType) {
    try {
    const callData = {
        targetUserId: chatState.remoteUserId,
            callType: callType
    };
    
    if (callType === 'audio') {
        window.bridge.startAudioCall(JSON.stringify(callData), generateCallbackId());
    } else {
        window.bridge.startVideoCall(JSON.stringify(callData), generateCallbackId());
        }
        
        console.log('📱 Call started:', callType);
    } catch (error) {
        console.error('📱 Error starting call:', error);
        showToast('Arama başlatılamadı', 'error');
    }
}

// Block user
function blockUser() {
    try {
        if (chatState.remoteUserId) {
        window.bridge.blockUser(chatState.remoteUserId, generateCallbackId());
        }
        UI.moreMenu.style.display = 'none';
    } catch (error) {
        console.error('📱 Error blocking user:', error);
        showToast('Kullanıcı engellenemedi', 'error');
    }
}

// Report user
function reportUser() {
    try {
        const reportData = {
            userId: chatState.remoteUserId,
            reason: 'Spam',
            description: 'Spam mesajlar gönderiyor'
        };
        
        window.bridge.reportUser(JSON.stringify(reportData), generateCallbackId());
        UI.moreMenu.style.display = 'none';
    } catch (error) {
        console.error('📱 Error reporting user:', error);
        showToast('Şikayet gönderilemedi', 'error');
    }
}

// Generate callback ID
function generateCallbackId() {
    return `cb_${Date.now()}_${Math.random()}`;
}

// Show toast message
function showToast(message, type = 'info') {
    try {
    if (!UI.toastContainer) return;
    
    const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
    toast.textContent = message;
    
    UI.toastContainer.appendChild(toast);
    
    // Auto remove after 3 seconds
    setTimeout(() => {
        if (toast.parentNode) {
            toast.parentNode.removeChild(toast);
        }
    }, 3000);
        
        console.log('📱 Toast shown:', message);
    } catch (error) {
        console.error('📱 Error showing toast:', error);
    }
}

// Handle new message
window.onNewMessage = function(messageDataJson) {
    try {
        console.log('📱 New message received:', messageDataJson);
        
        const messageData = JSON.parse(messageDataJson);
        
        // Add message to UI
        addMessageToUI(messageData, false);
        
        console.log('📱 New message processed');
    } catch (error) {
        console.error('📱 Error processing new message:', error);
    }
};

// Handle message decrypted
window.onMessageDecrypted = function(plaintextMessage, senderId) {
    try {
        console.log('📱 Message decrypted from:', senderId);
        
        // Update UI with decrypted message
        // This will be handled by the message display logic
        
        console.log('📱 Message decrypted processed');
    } catch (error) {
        console.error('📱 Error processing decrypted message:', error);
    }
};

// Handle typing start
window.onTypingStart = function(userId) {
    try {
        console.log('📱 Typing started by:', userId);
        
        // Show typing indicator
        // This will be handled by the UI
        
        console.log('📱 Typing start processed');
    } catch (error) {
        console.error('📱 Error processing typing start:', error);
    }
};

// Handle typing stop
window.onTypingStop = function(userId) {
    try {
        console.log('📱 Typing stopped by:', userId);
        
        // Hide typing indicator
        // This will be handled by the UI
        
        console.log('📱 Typing stop processed');
    } catch (error) {
        console.error('📱 Error processing typing stop:', error);
    }
};

// Handle messages read
window.onMessagesRead = function(chatId) {
    try {
        console.log('📱 Messages read for chat:', chatId);
        
        // Update read status in UI
        // This will be handled by the message display logic
        
        console.log('📱 Messages read processed');
    } catch (error) {
        console.error('📱 Error processing messages read:', error);
    }
};

// Native callback handler
window.handleNativeCallback = function(callbackId, success, data) {
    console.log('📱 Native callback:', { callbackId, success, data });
    
    try {
        const result = JSON.parse(data);
        
        if (result.status === 'sent') {
            showToast('Mesaj gönderildi', 'success');
        } else if (result.status === 'read') {
            // Messages marked as read
        } else if (result.status === 'typing') {
            // Typing started
        } else if (result.status === 'stopped') {
            // Typing stopped
        } else if (result.status === 'calling' || result.status === 'video_calling' || result.status === 'audio_calling') {
            showToast('Arama başlatılıyor...', 'info');
        } else if (result.status === 'blocked') {
            showToast('Kullanıcı engellendi', 'success');
        } else if (result.status === 'reported') {
            showToast('Şikayet gönderildi', 'success');
        } else if (result.status === 'closed') {
            // Chat closed
        }
        
    } catch (error) {
        console.error('📱 Callback işleme hatası:', error);
    }
};

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
    console.log('📱 Chat sayfası yüklendi');
    
    // Auto-adjust textarea height
    if (UI.messageInput) {
        UI.messageInput.addEventListener('input', function() {
            this.style.height = 'auto';
            this.style.height = this.scrollHeight + 'px';
        });
    }
    
    // Mark messages as read when page becomes visible
    document.addEventListener('visibilitychange', function() {
        if (!document.hidden && chatState.chatId) {
            window.bridge.markMessagesAsRead(chatState.chatId, generateCallbackId());
        }
    });
});

console.log('📱 Chat Activity JavaScript hazır');