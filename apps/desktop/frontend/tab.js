document.addEventListener('DOMContentLoaded', () => {
    // DOM Elementleri
    const tabsContainer = document.getElementById('tabs-container');
    const contentContainer = document.getElementById('content-container');
    const addTabButton = document.getElementById('add-tab-button');
    const defaultScreen = document.getElementById('default-screen');

    // Global Durum ve Kayıtlar
    let tabCounter = 0;
    const activePlugins = {};
    const pluginMetadata = {};

    // Sürükleme Değişkenleri
    let draggedTab = null;
    let placeholderTab = null;
    let isDragging = false;
    let initialMouseX = 0;
    const DRAG_THRESHOLD = 10;

    // --- C# İletişim Köprüsü (Çift Yönlü) ---

    // 1. JS -> C# Çağrısı için
    window.callCSharp = (tabId, action, data) => {
        const metadata = pluginMetadata[tabId];
        if (!metadata) {
            console.error(`C# çağrısı yapılamadı: Metadata bulunamadı '${tabId}'`);
            return;
        }
        if (window.bridge && window.bridge.handlePluginAction) {
            const { uid, pluginType } = metadata;
            window.bridge.handlePluginAction(tabId, uid, pluginType, action, data || "");
        } else {
            console.error("C# köprüsü (window.bridge) bulunamadı.");
        }
    };

    // 2. C# -> JS Cevabı için (EKSİK OLAN KISIM BUYDU)
    window.handleCSharpResponse = (tabId, functionName, payload) => {
        const targetContent = document.getElementById(tabId);
        if (targetContent) {
            // Eklentinin dinlediği özel bir event oluştur ve gönder.
            const event = new CustomEvent('csharp-response', {
                detail: {
                    func: functionName,
                    payload: payload
                }
            });
            targetContent.dispatchEvent(event);
        } else {
            console.warn(`C#'tan cevap geldi ama ilgili sekme bulunamadı: ${tabId}`);
        }
    };

    // --- Ana Sekme Fonksiyonları ---
    window.addTab = (...args) => {
        let options;
        if (args.length === 1 && typeof args[0] === 'string') {
            try { options = JSON.parse(args[0]); } catch (e) { console.error("JSON parse hatası", e); return; }
        } else if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null) {
            options = args[0];
        } else {
            options = { Title: args[0], Html: args[1], TabId: args[2], Uid: null, PluginType: null };
        }
        if (!options.Title) { console.error("Sekme başlığı eksik."); return; }
        let tabId = options.TabId || `tab-${Date.now()}-${++tabCounter}`;
        if (document.getElementById(`btn-${tabId}`)) { switchTab(tabId); return tabId; }

        pluginMetadata[tabId] = { uid: options.Uid, pluginType: options.PluginType };

        const tab = document.createElement('div');
        tab.className = 'tab';
        tab.id = `btn-${tabId}`;
        tab.dataset.tabId = tabId;
        tab.innerHTML = `<span class="tab-text">${options.Title}</span><button class="close-button" title="Kapat">&times;</button>`;
        
        const tabContent = document.createElement('div');
        tabContent.className = 'tab-content';
        tabContent.id = tabId;
        tabContent.innerHTML = options.Html;

        tabsContainer.appendChild(tab);
        contentContainer.appendChild(tabContent);

        if (options.PluginType === 'exp' && typeof FileExplorer === 'function') {
            activePlugins[tabId] = new FileExplorer(tabContent, tabId, options.Uid);
        } else if (options.PluginType === 'desk' && typeof RemoteDesktop === 'function') {
            activePlugins[tabId] = new RemoteDesktop(tabContent, tabId, options.Uid);
        } else if (options.PluginType === 'term') {
            const out = tabContent.querySelector('.ha-term-out');
            const inp = tabContent.querySelector('.ha-term-in');
            const btn = tabContent.querySelector('.ha-term-send');
            const ctrlCBtn = tabContent.querySelector('.ha-term-ctrlc');
            const clearBtn = tabContent.querySelector('.ha-term-clear');
            const sendLine = () => {
                if (!inp) return;
                const val = inp.value;
                inp.value = '';
                window.callCSharp(tabId, 'terminalInput', val + '\n');
            };
            if (btn) btn.onclick = sendLine;
            if (ctrlCBtn) ctrlCBtn.onclick = () => window.callCSharp(tabId, 'terminalInput', '\x03');
            if (clearBtn) clearBtn.onclick = () => { if (out) out.textContent = ''; };
            if (inp) {
                inp.onkeydown = (e) => {
                    if (e.key === 'Enter') sendLine();
                    else if (e.ctrlKey && e.key.toLowerCase() === 'c') {
                        e.preventDefault();
                        window.callCSharp(tabId, 'terminalInput', '\x03');
                    }
                };
                setTimeout(() => inp.focus(), 50);
            }
            const onResp = (e) => {
                if (e.detail && e.detail.func === 'terminalOutput' && out) {
                    out.textContent += e.detail.payload || '';
                    out.scrollTop = out.scrollHeight;
                }
            };
            tabContent.addEventListener('csharp-response', onResp);
            activePlugins[tabId] = {
                destroy: () => {
                    tabContent.removeEventListener('csharp-response', onResp);
                    window.callCSharp(tabId, 'terminalClose', '');
                }
            };
        }

        tab.addEventListener('click', () => !isDragging && switchTab(tabId));
        tab.querySelector('.close-button').addEventListener('click', (e) => { e.stopPropagation(); closeTab(tabId); });
        tab.addEventListener('mousedown', handleMouseDown);

        switchTab(tabId);
        return tabId;
    };
    
    const closeTab = (tabId) => {
        const tabBtn = document.getElementById(`btn-${tabId}`);
        const tabContent = document.getElementById(tabId);
        if (!tabBtn) return;
        
        if (activePlugins[tabId]?.destroy) activePlugins[tabId].destroy();
        delete activePlugins[tabId];
        delete pluginMetadata[tabId];

        tabBtn.remove();
        tabContent?.remove();

        if (tabBtn.classList.contains('active')) {
            const remaining = tabsContainer.querySelectorAll('.tab');
            if (remaining.length > 0) {
                switchTab(remaining[remaining.length - 1].dataset.tabId);
            } else { showDefaultScreen(); }
        }
    };

    const switchTab = (tabId) => {
        document.querySelectorAll('.tab, .tab-content').forEach(el => el.classList.remove('active'));
        const activeBtn = document.getElementById(`btn-${tabId}`);
        const activeContent = document.getElementById(tabId);
        if (activeBtn && activeContent) {
            activeBtn.classList.add('active');
            activeContent.classList.add('active');
            defaultScreen.classList.remove('active');
        } else { showDefaultScreen(); }
    };
    
    const showDefaultScreen = () => {
        document.querySelectorAll('.tab, .tab-content').forEach(el => el.classList.remove('active'));
        defaultScreen.classList.add('active');
    };
    
    addTabButton.addEventListener('click', () => {
        window.addTab(`Yeni Sekme ${++tabCounter}`, `<h3>Boş Sekme</h3>`);
    });

    // --- Sürükleme Fonksiyonları ---
    function handleMouseDown(e) {
        if (e.button !== 0 || e.target.closest('.close-button')) return;
        draggedTab = e.currentTarget;
        isDragging = false;
        initialMouseX = e.clientX;
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp, { once: true });
    }

    function handleMouseMove(e) {
        if (!draggedTab) return;
        if (!isDragging && Math.abs(e.clientX - initialMouseX) > DRAG_THRESHOLD) {
            isDragging = true;
            startDragging();
        }
        if (isDragging) {
            e.preventDefault();
            const rect = draggedTab.getBoundingClientRect();
            draggedTab.style.left = `${e.clientX - rect.width / 2}px`;
            draggedTab.style.top = `${rect.top}px`;

            const nextTab = [...tabsContainer.querySelectorAll('.tab:not(.dragging)')].find(tab =>
                e.clientX < tab.getBoundingClientRect().left + tab.getBoundingClientRect().width / 2
            );
            tabsContainer.insertBefore(placeholderTab, nextTab);
        }
    }

    function handleMouseUp() {
        if (isDragging) stopDragging();
        window.removeEventListener('mousemove', handleMouseMove);
        draggedTab = null;
        isDragging = false;
    }

    function startDragging() {
        const rect = draggedTab.getBoundingClientRect();
        placeholderTab = document.createElement('div');
        placeholderTab.className = 'tab-placeholder';
        placeholderTab.style.width = `${rect.width}px`;
        placeholderTab.style.height = `${rect.height}px`;
        tabsContainer.insertBefore(placeholderTab, draggedTab);
        draggedTab.classList.add('dragging');
        Object.assign(draggedTab.style, { width: `${rect.width}px`, height: `${rect.height}px` });
    }

    function stopDragging() {
        if (!draggedTab || !placeholderTab) return;
        tabsContainer.insertBefore(draggedTab, placeholderTab);
        draggedTab.classList.remove('dragging');
        draggedTab.style.cssText = '';
        placeholderTab.remove();
        placeholderTab = null;
    }

    showDefaultScreen();
});