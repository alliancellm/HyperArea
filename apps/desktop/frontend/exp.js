class FileExplorer {
    constructor(container, tabId, uid) {
        this.container = container;
        this.tabId = tabId;
        this.uid = uid;

        this.initProperties();
        this.initDOMElements();
        this.setupEventListeners();
        this.initializeApp();
    }

    // --- C# İletişim Metotları ---
    callCSharp(action, data) {
        window.callCSharp(this.tabId, action, data);
    }

    handleCSharpResponse(e) {
        const { func, payload } = e.detail;
        const handler = this.csharpHandlers[func];
        if (handler) {
            handler(payload);
        } else {
            console.warn(`Bilinmeyen C# eylemi: ${func}`);
        }
    }

    // --- Kurulum Metotları ---
    initProperties() {
        this.state = { currentPath: "", historyStack: [], forwardStack: [], allItems: [], selectedItems: [], contextTargetItem: null };
        // DEĞİŞİKLİK 1: BUFFER_ITEMS eklendi.
        this.VIRTUAL_SCROLL_SETTINGS = { ITEM_HEIGHT: 110, ITEM_WIDTH: 90, GAP: 20, BUFFER_ITEMS: 5 };
        this.ICON_MAP = { ".doc": "img/word.png",".docx": "img/word.png",".xls": "img/excel.png",".xlsx": "img/excel.png",".ppt": "img/powerpoint.png",".pptx": "img/powerpoint.png",".pdf": "img/pdf.png",".txt": "img/text.png",".jpg": "img/photo.png",".jpeg": "img/photo.png",".png": "img/photo.png",".gif": "img/photo.png",".mp3": "img/mp3.png",".mp4": "img/mp4.png",".zip": "img/rar.png",".rar": "img/rar.png",".exe": "img/exe.png", "folder": "img/file.png", "default": "img/default.png"};
        this.csharpHandlers = {
            loadDrives: (drives) => this.renderDrives(drives),
            loadFolderContents: (contents) => this.renderExplorer(contents),
            loadProfileDetails: (details) => this.updateProfileDetails(details),
            showError: (err) => {
                console.warn("[RemoteExplorer]", err);
                this.renderExplorer({ error: (err && err.message) || String(err || "Erişim hatası") });
            }
        };
    }

    initDOMElements() {
        const query = (selector) => this.container.querySelector(selector);
        this.elements = {
            sidebar: query('#sidebar'), toggleSidebarBtn: query('#toggle-sidebar-btn'), diskList: query(".disk-list"),
            pathInput: query("#pathInput"), backPathButton: query('#backPath'), forwardPathButton: query('#forwardPath'),
            explorerContent: query("#explorerContent"), explorerView: query("#explorerView"), refreshButton: query("#refreshPath"),
            gotoPathButton: query('#gotoPath'), profileIp: query('#profile-ip'), profileUid: query('#profile-uid'),
            profileUsername: query('#profile-username'), contextMenu: query("#contextMenu"),
            propItemBtn: query('#propItemBtn'), downloadBtn: query('#downloadBtn'), secureDownloadBtn: query('#secureDownloadBtn'),
            propertiesOverlay: query('#propertiesOverlay'), modalCloseBtn: query('#modalCloseBtn'),
            modalFileName: query('#modalFileName'), modalFileIconImg: query('#modalFileIconImg'), modalFileDisplayName: query('#modalFileDisplayName'),
            modalFileType: query('#modalFileType'), modalFileSize: query('#modalFileSize'), modalFileLocation: query('#modalFileLocation'),
            modalFileCreationTime: query('#modalFileCreationTime'), modalFileLastWriteTime: query('#modalFileLastWriteTime'),
            emptyFolderMessage: query('#emptyFolderMessage'), accessDeniedMessage: query('#accessDeniedMessage')
        };
    }

    setupEventListeners() {
        this.boundHandleCSharpResponse = this.handleCSharpResponse.bind(this);
        this.container.addEventListener('csharp-response', this.boundHandleCSharpResponse);

        this.resizeObserver = new ResizeObserver(() => this.renderVisibleItems());
        this.resizeObserver.observe(this.elements.explorerView);
        
        this.boundOnScroll = () => { if(this.scrollTimeout) cancelAnimationFrame(this.scrollTimeout); this.scrollTimeout = requestAnimationFrame(() => this.renderVisibleItems()); };
        this.elements.explorerView.addEventListener('scroll', this.boundOnScroll);

        this.boundHandleWindowClick = (e) => { if (this.elements.contextMenu && !this.elements.contextMenu.contains(e.target)) this.hideContextMenu(); };
        window.addEventListener('click', this.boundHandleWindowClick);

        this.elements.explorerView.addEventListener('contextmenu', (e) => this.handleContextMenu(e));
        this.elements.explorerView.addEventListener('click', (e) => this.handleExplorerClick(e));
        
        this.elements.toggleSidebarBtn.addEventListener('click', () => this.elements.sidebar.classList.toggle('collapsed'));
        this.elements.backPathButton.addEventListener('click', () => this.navigateBack());
        this.elements.forwardPathButton.addEventListener('click', () => this.navigateForward());
        this.elements.refreshButton.addEventListener('click', () => this.updatePath(this.state.currentPath, true));
        this.elements.gotoPathButton.addEventListener('click', () => this.updatePath(this.elements.pathInput.value));
        this.elements.pathInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.updatePath(e.target.value); });
        
        this.elements.propItemBtn.addEventListener('click', () => this.showPropertiesModal());
        this.elements.modalCloseBtn.addEventListener('click', () => this.hidePropertiesModal());
        this.elements.propertiesOverlay.addEventListener('click', (e) => { if (e.target === this.elements.propertiesOverlay) this.hidePropertiesModal(); });
        
        this.elements.downloadBtn.addEventListener('click', () => {
            if (this.state.contextTargetItem) {
                this.callCSharp('downloadFile', this.state.contextTargetItem.Path);
                this.hideContextMenu();
            }
        });

        this.elements.secureDownloadBtn.addEventListener('click', () => {
            if (this.state.contextTargetItem) {
                this.callCSharp('secureDownloadFile', this.state.contextTargetItem.Path);
                this.hideContextMenu();
            }
        });
    }

    initializeApp() {
        this.updateNavigationButtons();
        this.callCSharp('getDrives');
    }

    destroy() {
        this.resizeObserver.disconnect();
        window.removeEventListener('click', this.boundHandleWindowClick);
        this.elements.explorerView.removeEventListener('scroll', this.boundOnScroll);
        this.container.removeEventListener('csharp-response', this.boundHandleCSharpResponse);
    }
    
    // --- Olay Yönetimi ve UI Mantığı ---

    handleExplorerClick(e) {
        const itemElement = e.target.closest('.file-item');
        if (!itemElement) {
            if (!e.ctrlKey) this.clearSelection();
            return;
        }

        const itemData = this.state.allItems[parseInt(itemElement.dataset.index, 10)];
        if (!itemData) return;

        if (this.clickTimeout) {
            clearTimeout(this.clickTimeout);
            this.clickTimeout = null;
            // Çift Tıklama
            if (itemData.Type === "folder") {
                this.updatePath(itemData.Path); 
            }
        } else {
            // Tek Tıklama
            this.clickTimeout = setTimeout(() => {
                this.clickTimeout = null;
                if (e.ctrlKey) {
                    this.toggleItemSelection(itemElement);
                } else {
                    this.clearSelection();
                    this.toggleItemSelection(itemElement);
                }
            }, 200);
        }
    }
    
    // --- Diğer Metotlar (renderVisibleItems Dışında Değişiklik Yok) ---
    
    handleContextMenu(e) { const itemElement = e.target.closest('.file-item'); this.hideContextMenu(); if (!itemElement) return; e.preventDefault(); if (!itemElement.classList.contains('selected')) { this.clearSelection(); this.toggleItemSelection(itemElement); } const itemData = this.state.allItems[parseInt(itemElement.dataset.index, 10)]; if (itemData) this.showContextMenu(itemData, e.clientX, e.clientY); }
    truncate(str, len) { return (str && str.length > len) ? str.substring(0, len) + '…' : str; }
    formatSize(bytes) { if (!bytes || bytes <= 0) return "0 B"; const i = Math.floor(Math.log(bytes) / Math.log(1024)); return `${parseFloat((bytes / Math.pow(1024, i)).toFixed(1))} ${["B", "KB", "MB", "GB", "TB"][i]}`; }
    getIcon(item) { return item.Type === "folder" ? this.ICON_MAP.folder : (this.ICON_MAP[item.Extension?.toLowerCase()] || this.ICON_MAP.default); }
    hideContextMenu() { if (this.elements.contextMenu) this.elements.contextMenu.style.display = 'none'; }
    hidePropertiesModal() { if (this.elements.propertiesOverlay) { this.elements.propertiesOverlay.classList.remove('visible'); setTimeout(() => { this.elements.propertiesOverlay.style.display = 'none'; }, 300); } }
    updatePath(newPath, isRefresh = false) { if (!newPath) return; if (!isRefresh && this.state.currentPath === newPath) return; if (!isRefresh && this.state.currentPath) { this.state.historyStack.push(this.state.currentPath); this.state.forwardStack = []; } this.state.currentPath = newPath; this.elements.pathInput.value = newPath; this.callCSharp('getFolderContent', newPath); this.updateNavigationButtons(); }
    navigateBack() { if (this.state.historyStack.length === 0) return; this.state.forwardStack.push(this.state.currentPath); this.updatePath(this.state.historyStack.pop(), true); }
    navigateForward() { if (this.state.forwardStack.length === 0) return; this.state.historyStack.push(this.state.currentPath); this.updatePath(this.state.forwardStack.pop(), true); }
    updateNavigationButtons() { this.elements.backPathButton.disabled = this.state.historyStack.length === 0; this.elements.forwardPathButton.disabled = this.state.forwardStack.length === 0; }
    updateProfileDetails(d) {
        if (!d) return;
        this.elements.profileUsername.textContent = this.truncate(d.username || d.UserName || '', 18);
        this.elements.profileUid.textContent = this.truncate(d.uid || d.UID || '', 22);
        this.elements.profileIp.textContent = d.ip || d.IpAddress || '';
    }
    renderDrives(drives) {
        if (!Array.isArray(drives)) return;
        this.elements.diskList.innerHTML = drives.map(drive => {
            const totalGB = (drive.totalSpace || 0) / (1024**3);
            const usedGB = (drive.usedSpace || 0) / (1024**3);
            const percent = totalGB > 0 ? Math.min(100, (usedGB / totalGB) * 100) : 0;
            const isUnix = typeof drive.letter === 'string' && drive.letter.startsWith('/');
            const drivePath = isUnix ? drive.letter : `${drive.letter}:\\`;
            const driveTag = isUnix ? drive.letter : `${drive.letter}:`;
            const icon = (!isUnix && drive.letter.toUpperCase() === 'C') ? 'img/windows.png' : 'img/hard-drive.png';
            return `<div class="disk-item" data-path="${drivePath}"><img src="${icon}" class="disk-icon" alt="Disk"><div class="disk-details"><div class="disk-name-size"><span>${this.truncate(drive.label, 14) || 'Disk'} (${driveTag})</span><span>${usedGB.toFixed(0)}/${totalGB.toFixed(0)} GB</span></div><div class="disk-progress-bar"><div class="disk-progress" style="width: ${percent}%;"></div></div></div></div>`;
        }).join('');
        this.elements.diskList.onclick = (e) => {
            const diskItem = e.target.closest('.disk-item');
            if (diskItem) this.updatePath(diskItem.dataset.path, true);
        };
        if (!this.state.currentPath && drives.length > 0) {
            const first = drives[0];
            const firstPath = (typeof first.letter === 'string' && first.letter.startsWith('/')) ? first.letter : `${first.letter}:\\`;
            this.updatePath(firstPath, true);
        }
    }
    renderExplorer(contents) {
        this.elements.emptyFolderMessage.style.display = 'none';
        this.elements.accessDeniedMessage.style.display = 'none';
        if ((typeof contents === 'string' && contents.includes("Access to the path")) || (contents && !Array.isArray(contents) && contents.error)) {
            this.state.allItems = [];
            this.elements.accessDeniedMessage.style.display = 'block';
        } else if (Array.isArray(contents) && contents.length === 0) {
            this.state.allItems = [];
            this.elements.emptyFolderMessage.style.display = 'block';
        } else {
            this.state.allItems = Array.isArray(contents) ? contents : [];
        }
        this.clearSelection();
        this.renderVisibleItems();
    }
    
    // DEĞİŞİKLİK 2: Bu metodun tamamı eski "lazy load" mantığıyla güncellendi.
    renderVisibleItems() {
        if (!this.elements.explorerView) return;
        
        const { scrollTop, clientHeight, clientWidth } = this.elements.explorerView;
        const { ITEM_HEIGHT, ITEM_WIDTH, GAP, BUFFER_ITEMS } = this.VIRTUAL_SCROLL_SETTINGS;

        if (clientWidth <= 0) {
            this.elements.explorerContent.innerHTML = '';
            return;
        };

        const itemFullWidth = ITEM_WIDTH + GAP;
        const columns = Math.max(1, Math.floor(clientWidth / itemFullWidth));
        const totalRows = Math.ceil(this.state.allItems.length / columns);
        const itemFullHeight = ITEM_HEIGHT + GAP;
        this.elements.explorerContent.style.height = `${totalRows * itemFullHeight}px`;

        const startRow = Math.floor(scrollTop / itemFullHeight);
        const endRow = Math.ceil((scrollTop + clientHeight) / itemFullHeight);
        
        const bufferRows = Math.ceil(BUFFER_ITEMS / columns);
        const startIndex = Math.max(0, (startRow * columns) - (bufferRows * columns));
        const endIndex = Math.min(this.state.allItems.length, (endRow * columns) + (bufferRows * columns));

        const fragment = document.createDocumentFragment();
        for (let i = startIndex; i < endIndex; i++) {
            const item = this.state.allItems[i];
            const row = Math.floor(i / columns);
            const col = i % columns;
            const div = document.createElement("div");
            div.className = "file-item";
            div.dataset.index = i;
            div.style.cssText = `height: ${ITEM_HEIGHT}px; width: ${ITEM_WIDTH}px; top: ${row * itemFullHeight}px; left: ${col * itemFullWidth}px;`;
            div.innerHTML = `<img src="${this.getIcon(item)}" alt="${item.Type}"><span>${this.truncate(item.Name, 25)}</span>`;
            if (this.state.selectedItems.includes(item)) div.classList.add('selected');
            fragment.appendChild(div);
        }
        this.elements.explorerContent.innerHTML = '';
        this.elements.explorerContent.appendChild(fragment);
    }

    clearSelection() { this.container.querySelectorAll('.file-item.selected').forEach(el => el.classList.remove('selected')); this.state.selectedItems = []; }
    toggleItemSelection(itemElement) { const itemIndex = parseInt(itemElement.dataset.index, 10); const itemData = this.state.allItems[itemIndex]; if (!itemData) return; const isSelected = itemElement.classList.toggle('selected'); if (isSelected) { this.state.selectedItems.push(itemData); } else { const selectedIndex = this.state.selectedItems.findIndex(item => item === itemData); if (selectedIndex > -1) this.state.selectedItems.splice(selectedIndex, 1); } }
    showContextMenu(item, x, y) { this.state.contextTargetItem = item; this.elements.downloadBtn.style.display = item.Type === 'folder' ? 'none' : 'block'; this.elements.secureDownloadBtn.style.display = item.Type === 'folder' ? 'none' : 'block'; this.elements.contextMenu.style.display = 'flex'; const menuRect = this.elements.contextMenu.getBoundingClientRect(); const newX = (x + menuRect.width > window.innerWidth) ? window.innerWidth - menuRect.width - 5 : x; const newY = (y + menuRect.height > window.innerHeight) ? window.innerHeight - menuRect.height - 5 : y; Object.assign(this.elements.contextMenu.style, { top: `${newY}px`, left: `${newX}px` }); }
    showPropertiesModal() { this.hideContextMenu(); if (!this.state.selectedItems?.length) return; const itemCount = this.state.selectedItems.length; if (itemCount > 1) { let totalSize = 0, fileCount = 0, folderCount = 0; this.state.selectedItems.forEach(item => { if (item.Type === 'folder') folderCount++; else { fileCount++; totalSize += item.Size || 0; } }); this.elements.modalFileName.textContent = `${itemCount} öğe seçildi`; this.elements.modalFileIconImg.src = "img/folder.png"; this.elements.modalFileDisplayName.textContent = `${fileCount} dosya, ${folderCount} klasör`; this.elements.modalFileType.textContent = "Çoklu seçim"; this.elements.modalFileSize.textContent = this.formatSize(totalSize); this.elements.modalFileLocation.textContent = this.state.currentPath; this.elements.modalFileCreationTime.textContent = "-"; this.elements.modalFileLastWriteTime.textContent = "-"; } else { const item = this.state.selectedItems[0]; this.elements.modalFileName.textContent = `${item.Name} Özellikleri`; this.elements.modalFileIconImg.src = this.getIcon(item); this.elements.modalFileDisplayName.textContent = item.Name; this.elements.modalFileType.textContent = item.Type === 'folder' ? 'Klasör' : `${item.Extension?.toUpperCase().replace('.','')} Dosyası`; this.elements.modalFileSize.textContent = item.Size ? this.formatSize(item.Size) : "-"; this.elements.modalFileLocation.textContent = this.state.currentPath; this.elements.modalFileCreationTime.textContent = item.CreationTime ? new Date(item.CreationTime).toLocaleString('tr-TR') : "-"; this.elements.modalFileLastWriteTime.textContent = item.LastWriteTime ? new Date(item.LastWriteTime).toLocaleString('tr-TR') : "-"; } this.elements.propertiesOverlay.style.display = 'flex'; setTimeout(() => this.elements.propertiesOverlay.classList.add('visible'), 10); }
}