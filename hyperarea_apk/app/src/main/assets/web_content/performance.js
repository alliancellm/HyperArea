/**
 * Performance Optimization Module for HyperArea
 * Handles lazy loading, debouncing, throttling, and memory management
 */

class PerformanceManager {
    constructor() {
        this.debounceTimers = new Map();
        this.throttleTimers = new Map();
        this.observers = new Map();
        this.lazyElements = new Set();
        
        this.init();
    }
    
    init() {
        // Initialize intersection observer for lazy loading
        this.initIntersectionObserver();
        
        // Initialize performance monitoring
        this.initPerformanceMonitoring();
        
        console.log('📱 Performance Manager initialized');
    }
    
    // =============================================
    // DEBOUNCING & THROTTLING
    // =============================================
    
    debounce(func, delay, key = 'default') {
        return (...args) => {
            const timerKey = `debounce_${key}`;
            
            if (this.debounceTimers.has(timerKey)) {
                clearTimeout(this.debounceTimers.get(timerKey));
            }
            
            const timer = setTimeout(() => {
                func.apply(this, args);
                this.debounceTimers.delete(timerKey);
            }, delay);
            
            this.debounceTimers.set(timerKey, timer);
        };
    }
    
    throttle(func, delay, key = 'default') {
        return (...args) => {
            const timerKey = `throttle_${key}`;
            
            if (!this.throttleTimers.has(timerKey)) {
                func.apply(this, args);
                this.throttleTimers.set(timerKey, true);
                
                setTimeout(() => {
                    this.throttleTimers.delete(timerKey);
                }, delay);
            }
        };
    }
    
    // =============================================
    // LAZY LOADING
    // =============================================
    
    initIntersectionObserver() {
        if ('IntersectionObserver' in window) {
            this.intersectionObserver = new IntersectionObserver(
                (entries) => this.handleIntersection(entries),
                {
                    rootMargin: '50px',
                    threshold: 0.1
                }
            );
        }
    }
    
    handleIntersection(entries) {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const element = entry.target;
                this.loadLazyElement(element);
                this.intersectionObserver.unobserve(element);
            }
        });
    }
    
    observeLazyElement(element) {
        if (this.intersectionObserver) {
            this.intersectionObserver.observe(element);
            this.lazyElements.add(element);
        }
    }
    
    loadLazyElement(element) {
        const src = element.dataset.src;
        const placeholder = element.dataset.placeholder;
        
        if (src) {
            // Load image
            if (element.tagName === 'IMG') {
                element.src = src;
                element.classList.add('loaded');
            }
            // Load content
            else if (element.dataset.loadType === 'content') {
                this.loadLazyContent(element, src);
            }
        }
        
        this.lazyElements.delete(element);
    }
    
    async loadLazyContent(element, url) {
        try {
            const response = await fetch(url);
            const content = await response.text();
            element.innerHTML = content;
            element.classList.add('loaded');
        } catch (error) {
            console.error('Failed to load lazy content:', error);
            element.innerHTML = '<p>İçerik yüklenemedi</p>';
        }
    }
    
    // =============================================
    // MEMORY MANAGEMENT
    // =============================================
    
    cleanup() {
        // Clear all timers
        this.debounceTimers.forEach(timer => clearTimeout(timer));
        this.throttleTimers.forEach(timer => clearTimeout(timer));
        this.debounceTimers.clear();
        this.throttleTimers.clear();
        
        // Disconnect observers
        if (this.intersectionObserver) {
            this.intersectionObserver.disconnect();
        }
        
        // Clear lazy elements
        this.lazyElements.clear();
        
        console.log('📱 Performance Manager cleaned up');
    }
    
    // =============================================
    // PERFORMANCE MONITORING
    // =============================================
    
    initPerformanceMonitoring() {
        // Monitor memory usage
        if ('memory' in performance) {
            setInterval(() => {
                this.logMemoryUsage();
            }, 30000); // Every 30 seconds
        }
        
        // Monitor long tasks
        if ('PerformanceObserver' in window) {
            try {
                const observer = new PerformanceObserver((list) => {
                    list.getEntries().forEach(entry => {
                        if (entry.duration > 50) { // Tasks longer than 50ms
                            console.warn('Long task detected:', entry.duration + 'ms');
                        }
                    });
                });
                observer.observe({ entryTypes: ['longtask'] });
            } catch (error) {
                console.warn('Long task monitoring not supported');
            }
        }
    }
    
    logMemoryUsage() {
        if ('memory' in performance) {
            const memory = performance.memory;
            const used = Math.round(memory.usedJSHeapSize / 1048576);
            const total = Math.round(memory.totalJSHeapSize / 1048576);
            const limit = Math.round(memory.jsHeapSizeLimit / 1048576);
            
            console.log(`📱 Memory: ${used}MB / ${total}MB (limit: ${limit}MB)`);
            
            // Warn if memory usage is high
            if (used / limit > 0.8) {
                console.warn('📱 High memory usage detected!');
                this.triggerGarbageCollection();
            }
        }
    }
    
    triggerGarbageCollection() {
        // Force garbage collection if available
        if (window.gc) {
            window.gc();
        }
        
        // Clear caches
        if (window.offlineManager) {
            window.offlineManager.cache.clear();
        }
    }
    
    // =============================================
    // UTILITY METHODS
    // =============================================
    
    // Optimize images
    optimizeImage(img, maxWidth = 800, quality = 0.8) {
        return new Promise((resolve) => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
            const ratio = Math.min(maxWidth / img.width, maxWidth / img.height);
            canvas.width = img.width * ratio;
            canvas.height = img.height * ratio;
            
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            
            canvas.toBlob(resolve, 'image/jpeg', quality);
        });
    }
    
    // Preload critical resources
    preloadResource(url, type = 'image') {
        const link = document.createElement('link');
        link.rel = 'preload';
        link.href = url;
        link.as = type;
        document.head.appendChild(link);
    }
    
    // Batch DOM updates
    batchDOMUpdates(updates) {
        requestAnimationFrame(() => {
            updates.forEach(update => update());
        });
    }
    
    // Get performance metrics
    getMetrics() {
        const navigation = performance.getEntriesByType('navigation')[0];
        const paint = performance.getEntriesByType('paint');
        
        return {
            loadTime: navigation ? navigation.loadEventEnd - navigation.loadEventStart : 0,
            domContentLoaded: navigation ? navigation.domContentLoadedEventEnd - navigation.domContentLoadedEventStart : 0,
            firstPaint: paint.find(p => p.name === 'first-paint')?.startTime || 0,
            firstContentfulPaint: paint.find(p => p.name === 'first-contentful-paint')?.startTime || 0,
            memory: performance.memory ? {
                used: Math.round(performance.memory.usedJSHeapSize / 1048576),
                total: Math.round(performance.memory.totalJSHeapSize / 1048576),
                limit: Math.round(performance.memory.jsHeapSizeLimit / 1048576)
            } : null
        };
    }
}

// Initialize performance manager
window.performanceManager = new PerformanceManager();

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (window.performanceManager) {
        window.performanceManager.cleanup();
    }
});

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PerformanceManager;
}
