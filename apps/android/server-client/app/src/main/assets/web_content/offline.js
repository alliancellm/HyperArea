/**
 * Offline Support Module for HyperArea
 * Handles offline functionality, caching, and sync when back online
 */

class OfflineManager {
    constructor() {
        this.isOnline = navigator.onLine;
        this.pendingActions = [];
        this.cache = new Map();
        this.syncQueue = [];
        
        this.init();
    }
    
    init() {
        // Listen for online/offline events
        window.addEventListener('online', () => this.handleOnline());
        window.addEventListener('offline', () => this.handleOffline());
        
        // Initialize cache from localStorage
        this.loadCache();
        
        console.log('📱 Offline Manager initialized');
    }
    
    handleOnline() {
        this.isOnline = true;
        console.log('📱 Back online - syncing pending actions');
        this.syncPendingActions();
        this.showToast('İnternet bağlantısı geri geldi', 'success');
    }
    
    handleOffline() {
        this.isOnline = false;
        console.log('📱 Gone offline - enabling offline mode');
        this.showToast('İnternet bağlantısı yok - offline modda çalışıyor', 'warning');
    }
    
    // Cache management
    setCache(key, data, ttl = 300000) { // 5 minutes default TTL
        const cacheItem = {
            data: data,
            timestamp: Date.now(),
            ttl: ttl
        };
        
        this.cache.set(key, cacheItem);
        this.saveCache();
    }
    
    getCache(key) {
        const item = this.cache.get(key);
        if (!item) return null;
        
        // Check if expired
        if (Date.now() - item.timestamp > item.ttl) {
            this.cache.delete(key);
            this.saveCache();
            return null;
        }
        
        return item.data;
    }
    
    // Save cache to localStorage
    saveCache() {
        try {
            const cacheData = Array.from(this.cache.entries());
            localStorage.setItem('hyperarea_cache', JSON.stringify(cacheData));
        } catch (error) {
            console.error('Failed to save cache:', error);
        }
    }
    
    // Load cache from localStorage
    loadCache() {
        try {
            const cacheData = localStorage.getItem('hyperarea_cache');
            if (cacheData) {
                const entries = JSON.parse(cacheData);
                this.cache = new Map(entries);
                console.log('📱 Cache loaded:', this.cache.size, 'items');
            }
        } catch (error) {
            console.error('Failed to load cache:', error);
        }
    }
    
    // Queue actions for when back online
    queueAction(action) {
        this.syncQueue.push({
            ...action,
            timestamp: Date.now()
        });
        
        // Save to localStorage
        this.saveSyncQueue();
    }
    
    // Sync pending actions when back online
    async syncPendingActions() {
        if (this.syncQueue.length === 0) return;
        
        console.log('📱 Syncing', this.syncQueue.length, 'pending actions');
        
        const actions = [...this.syncQueue];
        this.syncQueue = [];
        
        for (const action of actions) {
            try {
                await this.executeAction(action);
            } catch (error) {
                console.error('Failed to sync action:', error);
                // Re-queue failed actions
                this.syncQueue.push(action);
            }
        }
        
        this.saveSyncQueue();
    }
    
    // Execute a queued action
    async executeAction(action) {
        switch (action.type) {
            case 'send_message':
                return this.sendMessage(action.data);
            case 'update_profile':
                return this.updateProfile(action.data);
            case 'create_chat':
                return this.createChat(action.data);
            default:
                console.warn('Unknown action type:', action.type);
        }
    }
    
    // Save sync queue to localStorage
    saveSyncQueue() {
        try {
            localStorage.setItem('hyperarea_sync_queue', JSON.stringify(this.syncQueue));
        } catch (error) {
            console.error('Failed to save sync queue:', error);
        }
    }
    
    // Load sync queue from localStorage
    loadSyncQueue() {
        try {
            const queueData = localStorage.getItem('hyperarea_sync_queue');
            if (queueData) {
                this.syncQueue = JSON.parse(queueData);
                console.log('📱 Sync queue loaded:', this.syncQueue.length, 'actions');
            }
        } catch (error) {
            console.error('Failed to load sync queue:', error);
        }
    }
    
    // Offline message handling
    sendMessageOffline(messageData) {
        // Store message locally
        const messages = this.getOfflineMessages() || [];
        messages.push({
            ...messageData,
            id: 'offline_' + Date.now(),
            status: 'pending',
            timestamp: Date.now()
        });
        
        localStorage.setItem('hyperarea_offline_messages', JSON.stringify(messages));
        
        // Queue for sync
        this.queueAction({
            type: 'send_message',
            data: messageData
        });
        
        return true;
    }
    
    getOfflineMessages() {
        try {
            const messages = localStorage.getItem('hyperarea_offline_messages');
            return messages ? JSON.parse(messages) : [];
        } catch (error) {
            console.error('Failed to get offline messages:', error);
            return [];
        }
    }
    
    clearOfflineMessages() {
        localStorage.removeItem('hyperarea_offline_messages');
    }
    
    // Utility methods
    showToast(message, type = 'info') {
        if (typeof window.showToast === 'function') {
            window.showToast(message, type);
        } else {
            console.log(`Toast [${type}]: ${message}`);
        }
    }
    
    // Check if we should use offline mode
    shouldUseOffline() {
        return !this.isOnline;
    }
    
    // Get connection status
    getConnectionStatus() {
        return {
            isOnline: this.isOnline,
            pendingActions: this.syncQueue.length,
            cacheSize: this.cache.size
        };
    }
}

// Initialize offline manager
window.offlineManager = new OfflineManager();

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = OfflineManager;
}
