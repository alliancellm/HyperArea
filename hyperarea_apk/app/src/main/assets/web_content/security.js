/**
 * Security Module for HyperArea
 * Handles encryption, secure storage, and security validations
 */

class SecurityManager {
    constructor() {
        this.encryptionKey = null;
        this.isInitialized = false;
        
        this.init();
    }
    
    async init() {
        try {
            // Initialize encryption key
            await this.initializeEncryption();
            
            // Setup security event listeners
            this.setupSecurityListeners();
            
            this.isInitialized = true;
            console.log('📱 Security Manager initialized');
        } catch (error) {
            console.error('Failed to initialize Security Manager:', error);
        }
    }
    
    // =============================================
    // ENCRYPTION & DECRYPTION
    // =============================================
    
    async initializeEncryption() {
        // Get or generate encryption key
        const storedKey = localStorage.getItem('hyperarea_encryption_key');
        
        if (storedKey) {
            this.encryptionKey = storedKey;
        } else {
            // Generate new key
            this.encryptionKey = await this.generateEncryptionKey();
            localStorage.setItem('hyperarea_encryption_key', this.encryptionKey);
        }
    }
    
    async generateEncryptionKey() {
        // Generate a random key for client-side encryption
        const array = new Uint8Array(32);
        crypto.getRandomValues(array);
        return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
    }
    
    async encryptData(data) {
        if (!this.isInitialized) {
            throw new Error('Security Manager not initialized');
        }
        
        try {
            const text = typeof data === 'string' ? data : JSON.stringify(data);
            const encoder = new TextEncoder();
            const dataBuffer = encoder.encode(text);
            
            // Use Web Crypto API for encryption
            const key = await this.getCryptoKey();
            const iv = crypto.getRandomValues(new Uint8Array(12));
            
            const encrypted = await crypto.subtle.encrypt(
                { name: 'AES-GCM', iv: iv },
                key,
                dataBuffer
            );
            
            // Combine IV and encrypted data
            const combined = new Uint8Array(iv.length + encrypted.byteLength);
            combined.set(iv);
            combined.set(new Uint8Array(encrypted), iv.length);
            
            return btoa(String.fromCharCode(...combined));
        } catch (error) {
            console.error('Encryption failed:', error);
            throw error;
        }
    }
    
    async decryptData(encryptedData) {
        if (!this.isInitialized) {
            throw new Error('Security Manager not initialized');
        }
        
        try {
            const combined = new Uint8Array(
                atob(encryptedData).split('').map(char => char.charCodeAt(0))
            );
            
            const iv = combined.slice(0, 12);
            const encrypted = combined.slice(12);
            
            const key = await this.getCryptoKey();
            const decrypted = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: iv },
                key,
                encrypted
            );
            
            const decoder = new TextDecoder();
            return decoder.decode(decrypted);
        } catch (error) {
            console.error('Decryption failed:', error);
            throw error;
        }
    }
    
    async getCryptoKey() {
        const keyBuffer = new Uint8Array(
            this.encryptionKey.match(/.{2}/g).map(byte => parseInt(byte, 16))
        );
        
        return await crypto.subtle.importKey(
            'raw',
            keyBuffer,
            { name: 'AES-GCM' },
            false,
            ['encrypt', 'decrypt']
        );
    }
    
    // =============================================
    // SECURE STORAGE
    // =============================================
    
    async setSecureItem(key, value) {
        try {
            const encrypted = await this.encryptData(value);
            localStorage.setItem(`secure_${key}`, encrypted);
            return true;
        } catch (error) {
            console.error('Failed to store secure item:', error);
            return false;
        }
    }
    
    async getSecureItem(key) {
        try {
            const encrypted = localStorage.getItem(`secure_${key}`);
            if (!encrypted) return null;
            
            const decrypted = await this.decryptData(encrypted);
            return JSON.parse(decrypted);
        } catch (error) {
            console.error('Failed to retrieve secure item:', error);
            return null;
        }
    }
    
    removeSecureItem(key) {
        localStorage.removeItem(`secure_${key}`);
    }
    
    // =============================================
    // INPUT VALIDATION & SANITIZATION
    // =============================================
    
    sanitizeInput(input) {
        if (typeof input !== 'string') return input;
        
        // Remove potentially dangerous characters
        return input
            .replace(/[<>]/g, '') // Remove HTML tags
            .replace(/javascript:/gi, '') // Remove javascript: protocol
            .replace(/on\w+=/gi, '') // Remove event handlers
            .trim();
    }
    
    validateEmail(email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }
    
    validatePassword(password) {
        // At least 8 characters, 1 uppercase, 1 lowercase, 1 number
        const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d@$!%*?&]{8,}$/;
        return passwordRegex.test(password);
    }
    
    validateUsername(username) {
        // 3-20 characters, alphanumeric and underscore only
        const usernameRegex = /^[a-zA-Z0-9_]{3,20}$/;
        return usernameRegex.test(username);
    }
    
    // =============================================
    // SECURITY EVENT LISTENERS
    // =============================================
    
    setupSecurityListeners() {
        // Prevent right-click context menu
        document.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });
        
        // Prevent F12, Ctrl+Shift+I, etc.
        document.addEventListener('keydown', (e) => {
            if (e.key === 'F12' || 
                (e.ctrlKey && e.shiftKey && e.key === 'I') ||
                (e.ctrlKey && e.shiftKey && e.key === 'C') ||
                (e.ctrlKey && e.key === 'U')) {
                e.preventDefault();
            }
        });
        
        // Prevent text selection
        document.addEventListener('selectstart', (e) => {
            e.preventDefault();
        });
        
        // Monitor for suspicious activity
        this.monitorSuspiciousActivity();
    }
    
    monitorSuspiciousActivity() {
        let suspiciousActivityCount = 0;
        const maxSuspiciousActivity = 5;
        
        // Monitor for rapid clicks (potential bot activity)
        let clickCount = 0;
        let lastClickTime = 0;
        
        document.addEventListener('click', (e) => {
            const now = Date.now();
            if (now - lastClickTime < 100) { // Less than 100ms between clicks
                clickCount++;
                if (clickCount > 10) {
                    suspiciousActivityCount++;
                    console.warn('Suspicious rapid clicking detected');
                }
            } else {
                clickCount = 0;
            }
            lastClickTime = now;
        });
        
        // Monitor for console access attempts
        let devtools = false;
        setInterval(() => {
            if (window.outerHeight - window.innerHeight > 200 || 
                window.outerWidth - window.innerWidth > 200) {
                if (!devtools) {
                    devtools = true;
                    suspiciousActivityCount++;
                    console.warn('Developer tools detected');
                }
            } else {
                devtools = false;
            }
        }, 500);
        
        // Take action if too much suspicious activity
        if (suspiciousActivityCount > maxSuspiciousActivity) {
            this.handleSecurityThreat();
        }
    }
    
    handleSecurityThreat() {
        console.warn('Security threat detected - taking protective measures');
        
        // Clear sensitive data
        this.clearSensitiveData();
        
        // Show warning to user
        if (typeof window.showToast === 'function') {
            window.showToast('Güvenlik uyarısı: Şüpheli aktivite tespit edildi', 'warning');
        }
        
        // Optionally log out user
        // window.location.reload();
    }
    
    clearSensitiveData() {
        // Clear sensitive localStorage items
        const sensitiveKeys = ['hyperarea_encryption_key', 'user_token', 'session_data'];
        sensitiveKeys.forEach(key => {
            localStorage.removeItem(key);
        });
    }
    
    // =============================================
    // SECURITY UTILITIES
    // =============================================
    
    generateSecureToken(length = 32) {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let result = '';
        for (let i = 0; i < length; i++) {
            result += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return result;
    }
    
    hashPassword(password) {
        // Simple hash function (in production, use proper hashing)
        let hash = 0;
        for (let i = 0; i < password.length; i++) {
            const char = password.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convert to 32-bit integer
        }
        return hash.toString();
    }
    
    // Check if running in secure context
    isSecureContext() {
        return window.isSecureContext;
    }
    
    // Get security status
    getSecurityStatus() {
        return {
            isInitialized: this.isInitialized,
            isSecureContext: this.isSecureContext(),
            hasEncryptionKey: !!this.encryptionKey,
            timestamp: Date.now()
        };
    }
}

// Initialize security manager
window.securityManager = new SecurityManager();

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SecurityManager;
}
