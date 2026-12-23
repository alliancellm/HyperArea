"use strict";

// =================================================================
// --- 1. YENİ LOGGER SINIFI (KODUNUZA DOKUNMADAN EKLENDİ) ---
// =================================================================

/**
 * Native tarafa (Java/Kotlin) log göndermek için merkezi bir sınıf.
 * window.bridge hazır değilse veya hata oluşursa console'a yazar.
 */
class Logger {
    constructor(tag) {
        this.tag = tag;
    }

    _log(level, message, data) {
        try {
            const dataString = data.length > 0 ? JSON.stringify(data.length === 1 ? data[0] : data) : "";
            const fullMessage = `${message} ${dataString}`.trim();
            
            // window.bridge.log direkt olarak ve asenkron olmadan çağrılır.
            if (typeof window.bridge?.log === 'function') {
                window.bridge.log(level, this.tag, fullMessage);
            } else {
                // Bridge hazır değilse console'a yazarız.
                console[level](`[${this.tag}] ${fullMessage}`);
            }
        } catch (e) {
            // Loglama sırasında oluşabilecek hataları yakalar.
            console.error(`Loglama sırasında hata (${this.tag}):`, e);
            console.log(`[${this.tag}] Orijinal Mesaj: ${message}`);
        }
    }

    info(message, ...data) { this._log('info', message, data); }
    debug(message, ...data) { this._log('debug', message, data); }
    warn(message, ...data) { this._log('warn', message, data); }
    error(message, ...data) { this._log('error', message, data); }

    static create(tag) {
        return new Logger(tag);
    }
}

// =================================================================
// --- 2. GLOBAL KURULUM VE STATE (ORİJİNAL HALİYLE) ---
// =================================================================

// Farklı modüller için loglayıcıları tek bir yerde oluşturalım.
const mainLogger      = Logger.create('Main');
const bridgeLogger    = Logger.create('Bridge');
const uiLogger        = Logger.create('UI');

// Native callback'leri saklamak için bir Map
const nativeCallbacks = new Map();

// App state
let appState = {
    isAuthenticated: false,
    currentUser: null,
    serverUrl: 'http://10.0.2.2:5000'
};

// Bridge ready callback
window.onBridgeReady = function() {
    console.log('📱 Main bridge ready');
    // Bridge is ready, can now receive calls from native
    
    // Check if user is already authenticated
    checkAuthentication();
};

// =================================================================
// --- 3. NATIVE BRIDGE ARAYÜZÜ (ORİJİNAL HALİYLE) ---
// =================================================================

/**
 * Native (Java) taraftan gelen cevapları işler ve ilgili Promise'i çözer/reddeder.
 * @param {string} callbackId - Cevabın ait olduğu çağrının ID'si.
 * @param {string|null} error - Hata mesajı (hata yoksa null).
 * @param {string|null} data - Başarılı sonuç verisi (JSON formatında).
 */
window.handleNativeCallback = (callbackId, error, data) => {
    bridgeLogger.debug('handleNativeCallback fonksiyonu tetiklendi.', { callbackId, hata: !!error, veri: !!data });
    const callback = nativeCallbacks[callbackId];
    if (!callback) return;

    try {
        if (error && error !== "null") {
            callback.reject(new Error(error));
        } else {
            // Gelen veri JSON ise parse et, değilse olduğu gibi döndür.
            callback.resolve(data ? JSON.parse(data) : data);
        }
    } catch (e) {
        // Parse hatası olursa ham veriyi yine de gönder.
        callback.resolve(data);
    }
    delete nativeCallbacks[callbackId];
};

/**
 * Native Java fonksiyonlarını modern bir async/await yapısıyla çağırmak için
 * kullanılan bir Proxy nesnesi. Bu, kodun daha temiz olmasını sağlar.
 */
const nativeApi = new Proxy({}, {
    get(target, prop) {
        return (...args) => new Promise((resolve, reject) => {
            if (typeof window.bridge?.[prop] !== 'function') {
                const errorMsg = `Native bridge fonksiyonu bulunamadı: window.bridge.${prop}`;
                bridgeLogger.error(errorMsg);
                return reject(new Error(errorMsg));
            }

            const callbackId = `cb_${Date.now()}_${Math.random()}`;
            nativeCallbacks[callbackId] = { resolve, reject };

            const stringArgs = args.map(arg =>
                (typeof arg === 'object' && arg !== null) ? JSON.stringify(arg) : String(arg)
            );

            try {
                window.bridge[prop](...stringArgs, callbackId);
            } catch (e) {
                bridgeLogger.error(`Native bridge çağrılırken hata oluştu: ${prop}`, e);
                delete nativeCallbacks[callbackId];
                reject(e);
            }
        });
    }
});

// =================================================================
// --- 4. UTILITY FONKSİYONLARI ---
// =================================================================

function generateCallbackId() {
    return `cb_${Date.now()}_${Math.random()}`;
}

// Show toast message
function showToast(message, type = 'info', duration = 3000) {
    try {
        const toastContainer = document.getElementById('toast-container');
        if (!toastContainer) return;
        
        // Remove existing toasts of same type to avoid spam
        const existingToasts = toastContainer.querySelectorAll(`.toast-${type}`);
        existingToasts.forEach(toast => toast.remove());
        
        const toast = document.createElement('div');
        toast.className = `toast toast-${type} ripple`;
        
        // Enhanced toast content with icon and close button
        const icon = getToastIcon(type);
        toast.innerHTML = `
            <div class="toast-content">
                <span class="toast-icon">${icon}</span>
                <span class="toast-message">${message}</span>
            </div>
            <button class="toast-close" onclick="this.parentElement.remove()">×</button>
        `;
        
            toastContainer.appendChild(toast);

        // Auto remove after duration
            setTimeout(() => {
            if (toast.parentNode) {
                toast.classList.add('hide');
                setTimeout(() => {
                    if (toast.parentNode) {
                        toast.parentNode.removeChild(toast);
                    }
                }, 300);
            }
        }, duration);
        
        console.log('📱 Toast shown:', message);
        } catch (error) {
        console.error('📱 Error showing toast:', error);
    }
}

// Get appropriate icon for toast type
function getToastIcon(type) {
    const icons = {
        success: '✓',
        error: '✕',
        warning: '⚠',
        info: 'ℹ'
    };
    return icons[type] || icons.info;
}

// Enhanced loading states
function showLoading(element, message = 'Yükleniyor...') {
    if (!element) return;
    
    const originalContent = element.innerHTML;
    element.dataset.originalContent = originalContent;
    element.disabled = true;
    element.classList.add('loading');
    
    element.innerHTML = `
        <span class="loading-spinner"></span>
        <span class="loading-text">${message}</span>
    `;
}

function hideLoading(element) {
    if (!element) return;
    
    element.disabled = false;
    element.classList.remove('loading');
    
    if (element.dataset.originalContent) {
        element.innerHTML = element.dataset.originalContent;
        delete element.dataset.originalContent;
    }
}

// Enhanced error handling
function showError(message, elementId = 'auth-error') {
    const errorElement = document.getElementById(elementId);
    if (errorElement) {
        errorElement.innerHTML = `
            <div class="error-content">
                <span class="error-icon">⚠</span>
                <span class="error-message">${message}</span>
                        </div> 
        `;
        errorElement.style.display = 'block';
        errorElement.classList.add('error-shake');
        
        // Remove shake animation after it completes
        setTimeout(() => {
            errorElement.classList.remove('error-shake');
        }, 500);
    }
    
    // Also show toast for better UX
    showToast(message, 'error');
}

// Clear error message
function clearError(elementId = 'auth-error') {
    const errorElement = document.getElementById(elementId);
    if (errorElement) {
        errorElement.style.display = 'none';
        errorElement.innerHTML = '';
    }
}

// Hide error message (legacy support)
function hideError() {
    clearError('auth-error');
}

// Show loading
function showLoading() {
    const loader = document.getElementById('loader');
            if (loader) {
                loader.style.display = 'flex';
    }
}

// Hide loading
function hideLoading() {
    const loader = document.getElementById('loader');
            if (loader) {
                    loader.style.display = 'none';
    }
}

// Show app container
function showApp() {
    const authContainer = document.getElementById('auth-container');
    const appContainer = document.getElementById('app-container');
    
    if (authContainer) authContainer.style.display = 'none';
    if (appContainer) appContainer.classList.remove('hidden');
}

// Show auth container
function showAuth() {
    const authContainer = document.getElementById('auth-container');
    const appContainer = document.getElementById('app-container');
    
    if (authContainer) authContainer.style.display = 'block';
    if (appContainer) appContainer.classList.add('hidden');
}

// =================================================================
// --- 5. AUTHENTICATION FUNCTIONS ---
// =================================================================

// Check if user is already authenticated
async function checkAuthentication() {
    try {
        console.log('📱 Checking authentication...');
        
        if (typeof window.bridge?.testAuth === 'function') {
            const result = await nativeApi.testAuth();
            if (result && result.authenticated) {
                console.log('📱 User is already authenticated');
                appState.isAuthenticated = true;
                appState.currentUser = result.user;
                showApp();
                initializeMainUI();
            } else {
                console.log('📱 User is not authenticated');
                showAuth();
                    }
            } else {
            console.log('📱 Bridge not ready, showing auth');
            showAuth();
            }
        } catch (error) {
        console.error('📱 Error checking authentication:', error);
        showAuth();
    }
}

// Enhanced login with better UX
async function handleLogin(email, password) {
    try {
        console.log('📱 Attempting login...');
        clearError();
        
        // Show loading on login button
        const loginBtn = document.querySelector('#login-form button[type="submit"]');
        if (loginBtn) {
            showLoading(loginBtn, 'Giriş yapılıyor...');
        }
        
        showLoading();
        
        if (typeof window.bridge?.login === 'function') {
            const result = await nativeApi.login(email, password);
            if (result && result.success) {
                console.log('📱 Login successful');
                appState.isAuthenticated = true;
                appState.currentUser = result.user;
                showApp();
                initializeMainUI();
                } else {
                throw new Error(result?.message || 'Giriş başarısız');
            }
            } else {
            throw new Error('Bridge not ready');
        }
    } catch (error) {
        console.error('📱 Login error:', error);
        showError(error.message || 'Giriş yapılamadı');
        } finally {
        hideLoading();
    }
}

// Handle register
async function handleRegister(username, email, password) {
    try {
        console.log('📱 Attempting registration...');
        hideError();
        showLoading();
        
        if (typeof window.bridge?.register === 'function') {
            const result = await nativeApi.registerUser(username, email, password);
            if (result && result.success) {
                console.log('📱 Registration successful');
                showToast('Kayıt başarılı! Giriş yapabilirsiniz.', 'success');
                // Switch to login form
                switchToLoginForm();
            } else {
                throw new Error(result?.message || 'Kayıt başarısız');
            }
            } else {
            throw new Error('Bridge not ready');
        }
    } catch (error) {
        console.error('📱 Registration error:', error);
        showError(error.message || 'Kayıt yapılamadı');
    } finally {
        hideLoading();
    }
}

// Handle logout
async function handleLogout() {
    try {
        console.log('📱 Logging out...');
        
        if (typeof window.bridge?.logout === 'function') {
            await nativeApi.logout();
        }
        
        appState.isAuthenticated = false;
        appState.currentUser = null;
        showAuth();
        
        console.log('📱 Logout successful');
    } catch (error) {
        console.error('📱 Logout error:', error);
    }
}

// =================================================================
// --- 6. UI FUNCTIONS ---
// =================================================================

// Switch to login form
function switchToLoginForm() {
    const loginTab = document.querySelector('[data-form="login"]');
    const registerTab = document.querySelector('[data-form="register"]');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    
    if (loginTab) loginTab.classList.add('active');
    if (registerTab) registerTab.classList.remove('active');
    if (loginForm) loginForm.classList.add('active');
    if (registerForm) registerForm.classList.remove('active');
}

// Switch to register form
function switchToRegisterForm() {
    const loginTab = document.querySelector('[data-form="login"]');
    const registerTab = document.querySelector('[data-form="register"]');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    
    if (loginTab) loginTab.classList.remove('active');
    if (registerTab) registerTab.classList.add('active');
    if (loginForm) loginForm.classList.remove('active');
    if (registerForm) registerForm.classList.add('active');
}

// Initialize main UI
function initializeMainUI() {
    console.log('📱 Main UI initializing...');
    
    // Setup event listeners
    setupMainEventListeners();
    
    // Load initial data
    loadInitialData();
    
    console.log('📱 Main UI initialized successfully');
}

// Setup main event listeners
function setupMainEventListeners() {
    console.log('📱 Setting up main event listeners...');
    
    // Logout button
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', handleLogout);
    }
    
    // New chat button
    const newChatBtn = document.getElementById('new-chat-btn');
    if (newChatBtn) {
        newChatBtn.addEventListener('click', () => {
            console.log('📱 New chat button clicked');
            // Handle new chat
        });
    }
    
    // Search functionality
    const searchInput = document.getElementById('search-input');
    if (searchInput) {
            searchInput.addEventListener('input', (e) => {
            console.log('📱 Search input:', e.target.value);
            // Handle search
        });
    }
    
    console.log('📱 Main event listeners setup complete');
}

// Load initial data
function loadInitialData() {
    console.log('📱 Loading initial data...');
    
    // Load user data, contacts, etc.
    // This will be called when the main UI is ready
    
    console.log('📱 Initial data loaded');
}

// =================================================================
// --- 7. EVENT LISTENERS ---
// =================================================================

// Setup authentication event listeners
function setupAuthEventListeners() {
    console.log('📱 Setting up auth event listeners...');
    
    // Tab switching
    const tabButtons = document.querySelectorAll('.tab-btn');
    tabButtons.forEach(btn => {
                btn.addEventListener('click', () => {
            const form = btn.getAttribute('data-form');
            if (form === 'login') {
                switchToLoginForm();
            } else if (form === 'register') {
                switchToRegisterForm();
            }
                });
            });
    
    // Login form
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const email = document.getElementById('login-email')?.value;
            const password = document.getElementById('login-password')?.value;
            
            if (email && password) {
                await handleLogin(email, password);
                    } else {
                showError('Lütfen tüm alanları doldurun');
                    }
                });
            }
            
    // Register form
    const registerForm = document.getElementById('register-form');
    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
                        e.preventDefault();
            
            const username = document.getElementById('register-username')?.value;
            const email = document.getElementById('register-email')?.value;
            const password = document.getElementById('register-password')?.value;
            
            if (username && email && password) {
                await handleRegister(username, email, password);
                } else {
                showError('Lütfen tüm alanları doldurun');
            }
        });
    }
    
    // Server URL input
    const serverUrlInput = document.getElementById('server-url');
    if (serverUrlInput) {
        serverUrlInput.addEventListener('change', (e) => {
            appState.serverUrl = e.target.value;
            console.log('📱 Server URL updated:', appState.serverUrl);
        });
    }
    
    console.log('📱 Auth event listeners setup complete');
}

// =================================================================
// --- 8. NATIVE EVENT HANDLERS ---
// =================================================================

// Handle incoming call
window.onIncomingCall = function(callDataJson) {
    try {
        console.log('📱 Incoming call received:', callDataJson);
        
        const callData = JSON.parse(callDataJson);
        
        // Show incoming call notification or UI
        // This will be handled by the native side navigation
        
        console.log('📱 Incoming call processed');
    } catch (error) {
        console.error('📱 Error processing incoming call:', error);
    }
};

// Handle user status change
window.onUserStatusChange = function(statusDataJson) {
    try {
        console.log('📱 User status change received:', statusDataJson);
        
        const statusData = JSON.parse(statusDataJson);
        
        // Update user status in UI
        // This will update online/offline indicators
        
        console.log('📱 User status updated');
    } catch (error) {
        console.error('📱 Error processing user status change:', error);
    }
};

// =================================================================
// --- 9. INITIALIZATION ---
// =================================================================

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
    console.log('📱 Main page loaded');
    
    // Setup authentication event listeners
    setupAuthEventListeners();
    
    // Initially show auth form
    showAuth();
    
    console.log('📱 Main page initialization complete');
});

console.log('📱 Main JavaScript ready');