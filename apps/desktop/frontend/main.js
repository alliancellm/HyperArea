"use strict";

document.addEventListener('DOMContentLoaded', () => {
    // CefSharp köprüsü hazır olduğunda uygulamayı başlat.
    CefSharp.BindObjectAsync("bridge").then(() => {

        // --- Bağlamsal (Contextual) Logger'lar ---
        const appLogger = Logger.create('App');
        const uiLogger = Logger.create('UI');
        const bridgeLogger = Logger.create('Bridge');
        const storageLogger = Logger.create('LocalStorage');
        const fileLogger = Logger.create('FileTransfer');
        const mediaLogger = Logger.create('MediaDevices');

        // --- DOM Elemanları ---
        const getElem = (id) => document.getElementById(id);
        const query = (selector) => document.querySelector(selector);
        const queryAll = (selector) => document.querySelectorAll(selector);

        // Ana Panel Elemanları
        const chatPanel = getElem('chat_panel');
        const chatPanelPlaceholder = getElem('chat-panel-placeholder');
        const userListContainer = getElem('user-list');
        const searchInput = getElem('search-input');
        const chatBox = getElem('chat-box');
        const messageInput = getElem('message_input');
        const chatInputArea = getElem('chat-input-area');
        const chatHeader = getElem('chat-header');
        const chatHeaderUserInfo = getElem('chat-header-user-info');
        const currentUserTxt = getElem('currentUser_txt');
        const searchBar = getElem('search-bar');
        const chatSearchInput = getElem('chat-search-input');
        const searchResultsCount = getElem('search-results-count');
        const searchPrevBtn = getElem('search-prev-btn');
        const searchNextBtn = getElem('search-next-btn');
        const closeSearchBtn = getElem('close-search-btn');
        const deleteAllHistoryBtn = getElem('deleteAllHistory');
        const loader = document.getElementById('loader');

        // Butonlar ve Menüler
        const sendBtn = getElem('sendBtn');
        const attachBtn = getElem('attach-btn');
        const newChatBtn = getElem('new-chat-btn');
        const settingsBtn = getElem('settings-btn');
        const devToolsBtn = getElem('devToolsBtn');
        const remoteDesktopBtn = getElem('remote-desktop-btn');
        const optionsMenu = query('.options-menu');
        const optionsBtn = getElem('options-btn');
        const searchChatBtn = getElem('search-chat-btn');
        const clearChatBtn = getElem('clear-chat-btn');
        const remote_expBtn = getElem('remote-explorer-btn');
        const remote_termBtn = getElem('remote-terminal-btn');
        const sendCallBtn = getElem('voice-call-btn');

        // Modallar ve Paneller (Overlay)
        const newChatModal = getElem('new-chat-modal');
        const allUsersListContainer = getElem('all-users-list');
        const closeNewChatBtn = getElem('close-new-chat-btn');
        const settingsOverlay = getElem('settings-overlay');
        const closeSettingsBtn = getElem('close-settings-btn');
        const userProfileOverlay = getElem('user-profile-overlay');
        const closeProfilePanelBtn = getElem('close-profile-panel-btn');
        const dragDropOverlay = getElem('drag-drop-overlay');

        // Ayarlar Paneli Elemanları
        const settingsNavItems = queryAll('.settings-nav .nav-item');
        const settingsSections = queryAll('.settings-main-content .settings-section');
        const themeToggle = getElem('theme-toggle');
        const networkSelect = getElem('network-adapter-select');
        const cameraSelect = getElem('camera-select');
        const micSelect = getElem('mic-select');
        const audioOutputSelect = getElem('audio-output-select');
        const networkForm = getElem('network-form');
        const toastContainer = getElem('toast-container');
        const mediaTabsContainer = getElem('media-tabs');
        const mediaContentContainer = getElem('media-content-container');

        // Dosya Önizleme Paneli Elemanları
        const filePreviewOverlay = getElem('file-preview-overlay');
        const filePreviewPanel = filePreviewOverlay.querySelector('.file-preview-panel');
        const filePreviewTitle = getElem('file-preview-title');
        const closeFilePreviewBtn = getElem('close-file-preview-btn');
        const filePreviewArea = getElem('file-preview-area');
        const filePreviewName = getElem('file-preview-name');
        const filePreviewDetails = getElem('file-preview-details');
        const fileCaptionInput = getElem('file-caption-input');
        const sendFileBtn = getElem('send-file-btn');
        const encryptFileCheckbox = getElem('encrypt-file-checkbox');

        // Şablonlar ve Diğer Elemanlar
        const messageTemplate = getElem('message-template');
        const usernameTxt = getElem('username');
        const aboutmeTxt = getElem('profile-bio');

        // --- Durum Değişkenleri (State) ---
        window.peerConnections = {};
        let currentUserUID = "";
        let allDevices = [];
        let userData = {};

        // Lazy Load ve DOM Temizleme için sabitler
        const MESSAGES_PER_PAGE = 30; // Her seferinde yüklenecek mesaj sayısı
        const MAX_MESSAGES_IN_DOM = 100; // DOM'da tutulacak maksimum mesaj sayısı
        let messagePagination = {}; // Her sohbet için sayfa bilgisini tutar
        let isLoadingMore = false; // Aynı anda birden fazla yükleme yapılmasını engeller

        let searchResults = [];
        let currentSearchIndex = -1;
        let filesToSend = [];
        const activeTransfers = {};
        let dropTargetUID = null;
        let activeUploads = {};
        let potentialContacts = [];
        let myUserName = "";
        let myUID = "";
        let myAboutme = "";
        const KNOWN_USERS_KEY = 'known_users';

        // --- Yardımcı Fonksiyonlar (Utilities) ---
        const debounce = (func, delay) => {
            let timeout;
            return (...args) => {
                clearTimeout(timeout);
                timeout = setTimeout(() => func.apply(this, args), delay);
            };
        };

        const sanitize = (str) => {
            const temp = document.createElement('div');
            temp.textContent = str;
            return temp.innerHTML;
        };

        const truncateString = (name, len) => {
            if (typeof name !== 'string') return '';
            return name.length > len ? name.substring(0, len) + '…' : name;
        };

        const formatTime = (isoString) => {
            if (!isoString) return '';
            try {
                const date = new Date(isoString);
                return isNaN(date) ? '' : date.toLocaleTimeString('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit'
                });
            } catch (e) {
                return '';
            }
        };

        const formatBytes = (bytes, decimals = 2) => {
            if (bytes === 0) return '0 Bytes';
            const k = 1024;
            const dm = decimals < 0 ? 0 : decimals;
            const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
            const i = Math.floor(Math.log(bytes) / Math.log(k));
            return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
        };

        const getChatKey = (uid) => `chat_with_${uid}`;

        // --- localStorage Yardımcıları ---
        function getKnownUsers() {
            try {
                return JSON.parse(localStorage.getItem(KNOWN_USERS_KEY)) || {};
            } catch (e) {
                storageLogger.error("Bilinen kullanıcılar listesi okunamadı.", e);
                return {};
            }
        }

        function saveKnownUsers(users) {
            localStorage.setItem(KNOWN_USERS_KEY, JSON.stringify(users));
        }

    function addOrUpdateKnownUser(user) {
    if (!user || !user.UID || !user.UserName) return;
    const users = getKnownUsers();
    const currentUserData = users[user.UID] || {};
    
    const hasChanged = currentUserData.UserName !== user.UserName || currentUserData.About !== user.About;

    if (hasChanged) {
        users[user.UID] = {
            UserName: user.UserName,
            UID: user.UID,
            About: user.About // Hakkımda bilgisini de ekle
        };
        saveKnownUsers(users);
    }
}
        function getHistory(user) {
            try {
                const history = JSON.parse(localStorage.getItem(getChatKey(user))) ?? [];
                return history;
            } catch (error) {
                storageLogger.error(`'${user}' için sohbet geçmişi okunamadı. Veri temizleniyor.`, error);
                localStorage.removeItem(getChatKey(user));
                return [];
            }
        }

        function saveHistory(user, history) {
            localStorage.setItem(getChatKey(user), JSON.stringify(history));
        }

        function saveMessage(user, msg) {
            storageLogger.info(`'${user}' için yeni mesaj kaydediliyor.`, {
                id: msg.id,
                type: msg.type
            });
            const history = getHistory(user);
            history.push(msg);
            saveHistory(user, history);
        }

        function getLastMessage(user) {
            const history = getHistory(user);
            return history.length > 0 ? history[history.length - 1] : null;
        }

        function updateMessageStatusInStorage(user, id, newStatus) {
            storageLogger.info(`'${user}' sohbetindeki mesaj durumu güncelleniyor.`, {
                id: id,
                status: newStatus
            });
            const history = getHistory(user);
            const msgIndex = history.findIndex(m => m.id === id);
            if (msgIndex > -1) {
                history[msgIndex].status = newStatus;
                saveHistory(user, history);
                return history[msgIndex];
            }
            storageLogger.warn(`Durumu güncellenecek mesaj bulunamadı.`, {
                user,
                id
            });
            return null;
        }

        function removeMessageFromStorage(user, messageId) {
            storageLogger.info(`'${user}' sohbetinden mesaj siliniyor.`, {
                id: messageId
            });
            let history = getHistory(user);
            history = history.filter(m => m.id !== messageId);
            saveHistory(user, history);
        }

        // --- C# -> JS Bridge Fonksiyonları ---
        window.finalizeRequest = (messageId, finalData) => {};

        window.hideLoader = () => {
            loader.style.opacity = '0';
            loader.addEventListener('transitionend', () => {
                loader.style.display = 'none';
            }, {
                once: true
            });
            appLogger.info("C# tarafından gelen sinyal ile loader gizlendi ve arayüz tamamen hazır.");
        };

       window.onDeviceListReceived = (deviceList) => {

    bridgeLogger.info(`Cihaz listesi alındı.`, { count: deviceList.length });

    allDevices = deviceList;
    allDevices.forEach(addOrUpdateKnownUser);
    const knownUsers = getKnownUsers();

    for (const uid in knownUsers) {
        const user = knownUsers[uid];
        const deviceData = deviceList.find(d => d.UID === uid);

        // TEK VE KESİN DEĞİŞİKLİK: 'online' -> 'IsOnline'
        const isNowOnline = deviceData ? deviceData.IsOnline : false;

        if (!userData[user.UserName]) {
            userData[user.UserName] = {
                uid: user.UID,
                unread: 0,
                isOnline: !isNowOnline
            };
        }

        if (userData[user.UserName].isOnline !== isNowOnline) {
            uiLogger.info(`Kullanıcı durumu değişti: '${user.UserName}' -> ${isNowOnline ? 'Çevrimiçi' : 'Çevrimdışı'}`);
        }

        userData[user.UserName].isOnline = isNowOnline;

        if (isNowOnline && deviceData) {
            Object.assign(userData[user.UserName], {
                ip: deviceData.IpAddress,
                publicKey: deviceData.PublicKey
            });
        }
    }

    updateChatListUI();

    if (newChatModal.classList.contains('visible')) {
        populateNewChatModal();
    }

    hideLoader();
};

        window.onMessageReceived = (fromUID, message) => {
            try {
                const msg = message;
                msg.sender = 'other';

                const sender = allDevices.find(d => d.UID === fromUID) || (getKnownUsers())[fromUID];
                const senderName = sender ? sender.UserName : "Bilinmeyen Kullanıcı";

                if (sender) {
                    addOrUpdateKnownUser(sender);
                }

                saveMessage(fromUID, msg);
                window.bridge.processCommand('notify', msg.content, senderName, '');

                if (fromUID === currentUserUID) {
                    appendMessageToChatBox(msg);
                } else {
                    userData[senderName] = userData[senderName] || {
                        uid: fromUID,
                        unread: 0
                    };
                    userData[senderName].unread = (userData[senderName].unread || 0) + 1;
                }

                updateChatListUI();
                sortUserListByLastMessage();

            } catch (error) {
                console.error("onMessageReceived hatası:", error);
            }
        };

        window.updateFileTransferProgress = (messageId, progressData) => {
            try {
                const msgEl = chatBox.querySelector(`.message[data-id="${messageId}"]`);
                if (!msgEl) return;

                const data = JSON.parse(progressData);

                const now = Date.now();
                if (!activeTransfers[messageId]) activeTransfers[messageId] = {
                    lastTime: now,
                    lastSize: 0,
                    speed: 0
                };
                const transfer = activeTransfers[messageId];
                const timeDiff = (now - transfer.lastTime) / 1000;
                const sizeDiff = data.transferredSize - transfer.lastSize;
                if (timeDiff > 0.5) {
                    transfer.speed = sizeDiff / timeDiff;
                    transfer.lastTime = now;
                    transfer.lastSize = data.transferredSize;
                }
                const speed = transfer.speed > 0 ? `${formatBytes(transfer.speed)}/s` : '-- MB/s';

                const bar = msgEl.querySelector('.progress-bar-fill');
                const sizeText = msgEl.querySelector('.transferred-size');
                const speedText = msgEl.querySelector('.transfer-speed');

                if (bar) bar.style.width = `${data.overallProgress}%`;
                if (sizeText) sizeText.textContent = `${formatBytes(data.transferredSize)} / ${formatBytes(data.totalSize)}`;
                if (speedText) speedText.textContent = speed;

            } catch (error) {
                console.error("updateFileTransferProgress hatası:", error);
            }
        };

        window.updateFileTransferStatus = (messageId, success, finalMessageData) => {
            delete activeTransfers[messageId];
            const msgEl = chatBox.querySelector(`.message[data-id="${messageId}"]`);
            if (!msgEl) return;

            let finalData = {};
            try {
                if (finalMessageData) finalData = JSON.parse(finalMessageData);
            } catch (e) {
                console.error("finalMessageData parse hatası", e);
            }

            const newStatus = success ? 'sent' : 'failed';
            const history = getHistory(currentUserUID);
            const msgIndex = history.findIndex(m => m.id === messageId);

            if (msgIndex > -1) {
                Object.assign(history[msgIndex], {
                    status: newStatus,
                    ...finalData
                });
                saveHistory(currentUserUID, history);
                msgEl.replaceWith(createMessageElement(history[msgIndex]));

                const currentUser = allDevices.find(d => d.UID === currentUserUID) || (getKnownUsers())[currentUserUID];
                if (currentUser) {
                    updateUserCardUI(currentUser.UserName);
                }
            }
        };

        window.onSendMessageStatus = (success, messageId) => {
            bridgeLogger.info(`Mesaj gönderme durumu alındı: ${success ? 'Başarılı' : 'Başarısız'}`, {
                id: messageId
            });
            const newStatus = success ? 'sent' : 'failed';
            updateMessageStatusInStorage(currentUserUID, messageId, newStatus);

            const msgEl = chatBox.querySelector(`.message.you[data-id="${messageId}"]`);
            if (!msgEl) return;

            const infoEl = msgEl.querySelector('.message-info');
            if (infoEl) {
                const timeEl = infoEl.querySelector('.message-time');
                const timeHTML = timeEl ? timeEl.outerHTML : '';
                let statusHTML = '';
                if (newStatus === 'sent') {
                    statusHTML = `<span>✓</span>`;
                } else if (newStatus === 'failed') {
                    statusHTML = `<button class="retry-btn" title="Tekrar Dene">Tekrar Dene</button>`;
                }
                infoEl.innerHTML = timeHTML + statusHTML;
            }
        };

        window.updateRequestProgress = (messageId, progressData) => {
            try {
                const data = JSON.parse(progressData);
                const msgEl = chatBox.querySelector(`.message[data-id="${messageId}"]`);
                if (!msgEl) return;

                if (msgEl.querySelector('.file-meta')?.textContent.includes('Yanıt bekleniyor')) {
                    const history = getHistory(currentUserUID);
                    const msgIndex = history.findIndex(m => m.id === messageId);
                    if (msgIndex > -1) {
                        history[msgIndex].status = 'uploading';
                        saveHistory(currentUserUID, history);
                        msgEl.replaceWith(createMessageElement(history[msgIndex]));
                    }
                }

                const overallBar = msgEl.querySelector('.progress-bar-fill');
                const transferredSizeText = msgEl.querySelector('.transferred-size');

                if (overallBar) overallBar.style.width = `${data.overallProgress}%`;
                if (transferredSizeText) transferredSizeText.textContent = `${formatBytes(data.transferredSize)} / ${formatBytes(data.totalSize)}`;

            } catch (error) {
                fileLogger.error("updateRequestProgress işlenirken hata oluştu:", error);
            }
        };

        window.updateFileUploadSpeed = (messageId, speedText) => {
            const msgEl = getElem('chat-box').querySelector(`.message[data-id="${messageId}"]`);
            const speedLabel = msgEl?.querySelector('.upload-speed-label');
            if (speedLabel) speedLabel.textContent = speedText;
        };

        window.fileUploadComplete = (messageId, success, finalMessageData) => {
            fileLogger.info(`Dosya yükleme tamamlandı: ${success ? 'Başarılı' : 'Başarısız'}`, {
                id: messageId
            });

            const msgEl = chatBox.querySelector(`.message[data-id="${messageId}"]`);
            if (!msgEl) return;

            let finalData = {};
            try {
                if (finalMessageData) finalData = JSON.parse(finalMessageData);
            } catch (e) {
                fileLogger.error("fileUploadComplete: finalMessageData parse hatası", e);
            }

            const newStatus = success ? 'sent' : 'failed';
            let history = getHistory(currentUserUID);
            const msgIndex = history.findIndex(m => m.id === messageId);

            if (msgIndex > -1) {
                Object.assign(history[msgIndex], {
                    status: newStatus,
                    ...finalData
                });
                saveHistory(currentUserUID, history);
                msgEl.replaceWith(createMessageElement(history[msgIndex]));

                const currentUser = allDevices.find(d => d.UID === currentUserUID) || (getKnownUsers())[currentUserUID];
                if (currentUser) {
                    updateUserCardUI(currentUser.UserName);
                }
                sortUserListByLastMessage();
            }
        };

        window.cancelUpload = (messageId) => {
            fileLogger.warn(`Dosya yüklemesi iptal ediliyor.`, {
                id: messageId
            });
            bridgeLogger.info(`'cancelUpload' komutu gönderiliyor.`, {
                id: messageId
            });
            window.bridge?.processCommand('cancelUpload', messageId, '', '');
            if (activeUploads[messageId]) {
                delete activeUploads[messageId];
            }
            const msgEl = getElem('chat-box').querySelector(`.message[data-id="${messageId}"]`);
            if (msgEl) msgEl.remove();

            const currentUser = allDevices.find(d => d.UID === currentUserUID) || (getKnownUsers())[currentUserUID];
            if (currentUser) {
                removeMessageFromStorage(currentUserUID, messageId);
                updateUserCardUI(currentUser.UserName);
            }
        };

        window.loadNetworkInterface = (interfaceObject) => {
            bridgeLogger.info('Ağ arayüzü bilgisi C# tan alındı.', interfaceObject);
            populateNetworkInterfaceSelector(interfaceObject, "Ağ Arayüzü");
            if (interfaceObject && interfaceObject.IsSelected && networkSelect) {
                networkSelect.value = interfaceObject.IpAddress;
            }
        };

        window.loadPersonalInfo = (username, about, UID) => {
            bridgeLogger.info(`Kişisel bilgiler Yükleniyor.`);
            bridgeLogger.info(`Kişisel bilgiler C# tan alındı.  ${username} - ${about} - ${UID}`);
            usernameTxt.value = username;
            aboutmeTxt.value = about;
            myUserName = username;
            myAboutme = about;
            myUID = UID;
        };

        function showToast(message, type = 'info') {
            const toast = document.createElement('div');
            toast.className = `toast ${type}`;
            toast.textContent = message;
            toastContainer.appendChild(toast);
            setTimeout(() => toast.remove(), 5000);
        }
        window.showToast = showToast;

        function showConnectionRequest(requesterUID, requesterName) {
            const existing = document.getElementById('ha-desk-req-banner');
            if (existing) existing.remove();
            const banner = document.createElement('div');
            banner.id = 'ha-desk-req-banner';
            banner.style.cssText = 'position:fixed;top:48px;right:18px;z-index:99999;background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:12px;padding:14px 16px;box-shadow:0 12px 32px rgba(0,0,0,.45);max-width:340px;font-family:inherit;';
            banner.innerHTML = `
                <div style="font-weight:600;font-size:14px;margin-bottom:6px;">Uzak Masaüstü İsteği</div>
                <div style="font-size:12.5px;color:#cbd5e1;margin-bottom:12px;"><strong>${requesterName}</strong> ekranınızı görüntülemek istiyor.</div>
                <div style="display:flex;gap:8px;justify-content:flex-end;">
                    <button id="ha-desk-reject" style="padding:7px 12px;border-radius:8px;border:1px solid #475569;background:transparent;color:#e2e8f0;cursor:pointer;font-size:12.5px;">Reddet</button>
                    <button id="ha-desk-accept" style="padding:7px 14px;border-radius:8px;border:0;background:#22c55e;color:#fff;font-weight:600;cursor:pointer;font-size:12.5px;">Ekranı Paylaş</button>
                </div>
            `;
            document.body.appendChild(banner);

            document.getElementById('ha-desk-reject').onclick = () => {
                banner.remove();
                window.bridge.processCommand('rejectDeskConnection', requesterUID, '', '');
            };

            document.getElementById('ha-desk-accept').onclick = () => {
                // WebKitGTK user-gesture kuralı: getDisplayMedia() doğrudan click handler'ın ilk satırında çağrılmalı
                if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
                    banner.remove();
                    showToast("Bu WebKitGTK oturumunda getDisplayMedia desteklenmiyor.", "error");
                    window.bridge.processCommand('rejectDeskConnection', requesterUID, '', '');
                    return;
                }
                const gdmPromise = navigator.mediaDevices.getDisplayMedia({
                    video: { cursor: "always" },
                    audio: false
                });
                banner.remove();
                gdmPromise
                    .then(stream => {
                        window.bridge.processCommand('acceptDeskConnection', requesterUID, '', '');
                        window.startScreenShare(requesterUID, stream);
                    })
                    .catch(err => {
                        console.error("[Desk:getDisplayMedia] FAILED:", err?.name, err?.message);
                        appLogger.error("Ekran paylaşımı başlatılamadı.", err);
                        showToast(`Ekran paylaşımı başarısız: ${err?.name || ''} ${err?.message || err}`, 'error');
                        window.bridge.processCommand('rejectDeskConnection', requesterUID, '', '');
                    });
            };
        }
        window.showConnectionRequest = showConnectionRequest;

        const activePeerConnections = {};

        function openFileDialogSend() {
            const targetUser = allDevices.find(d => d.UID === currentUserUID);
            if (targetUser) {
                bridgeLogger.info(`'openFiledialogSend' komutu gönderiliyor.`, {
                    to: targetUser.UID
                });
                window.bridge?.processCommand('openFileDialogSend', targetUser.UID);
            } else {
                uiLogger.error(`openFileDialogSend gönderilemedi: Aktif kullanıcı bulunamadı.`);
            }
        }

        function setCodecPreference(sdp, mimeType, profile) {
            const sdpLines = sdp.split('\r\n');
            const mLineIndex = sdpLines.findIndex(line => line.startsWith('m=video'));
            if (mLineIndex === -1) return sdp;
            const mLine = sdpLines[mLineIndex];
            const payloadTypes = mLine.match(/(\d+)/g);
            let preferredPayloadType = null;
            for (const pt of payloadTypes) {
                const rtpmapLine = sdpLines.find(line => line.includes(`a=rtpmap:${pt} ${mimeType.split('/')[1]}`));
                if (rtpmapLine) {
                    if (profile) {
                        const fmtpLine = sdpLines.find(line => line.includes(`a=fmtp:${pt}`) && line.includes(`profile-level-id=${profile}`));
                        if (fmtpLine) {
                            preferredPayloadType = pt;
                            break;
                        }
                    } else {
                        preferredPayloadType = pt;
                        break;
                    }
                }
            }
            if (preferredPayloadType) {
                const otherPayloadTypes = payloadTypes.filter(pt => pt !== preferredPayloadType);
                const newMLine = mLine.split(' ').slice(0, 3).join(' ') + ` ${preferredPayloadType} ` + otherPayloadTypes.join(' ');
                sdpLines[mLineIndex] = newMLine;
            }
            return sdpLines.join('\r\n');
        }

        window.startScreenShare = async function(targetUID, preCapturedStream = null) {
            appLogger.info(`Ekran paylaşım isteği alındı. Hedef: ${targetUID}`);
            if (typeof RTCPeerConnection === 'undefined') {
                appLogger.error("RTCPeerConnection bu WebKitGTK oturumunda etkin değil.");
                showToast("Ekran paylaşımı için WebKitGTK'da WebRTC (RTCPeerConnection) etkin değil.", "error");
                return;
            }

            let stream = preCapturedStream;
            if (!stream) {
                // User gesture yoksa kullanıcıdan tek tıkla ekran paylaşımı iste
                showConnectionRequest(targetUID, targetUID);
                return;
            }

            const pc = new RTCPeerConnection({
                iceServers: [],
                iceTransportPolicy: "all",
                sdpSemantics: 'unified-plan'
            });
            window.peerConnections[targetUID] = pc;

            pc.onicecandidate = event => {
                if (event.candidate) {
                    const c = event.candidate;
                    const signal = {
                        targetUID,
                        type: 'candidate',
                        candidate: {
                            candidate: c.candidate,
                            sdpMid: c.sdpMid,
                            sdpMLineIndex: c.sdpMLineIndex
                        }
                    };
                    bridge.processCommand('sendRtcData', JSON.stringify(signal), targetUID, '');
                }
            };

            pc.onconnectionstatechange = () => {
                appLogger.info(`'${targetUID}' ile bağlantı durumu: ${pc.connectionState}`);
                if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
                    pc.close();
                    delete window.peerConnections[targetUID];
                    window.bridge?.processCommand('stopDeskHostSession', targetUID, '', '');
                }
            };

            try {
                const videoTrack = stream.getVideoTracks()[0];
                if (!videoTrack) throw new Error("Video track bulunamadı!");

                try {
                    await videoTrack.applyConstraints({ advanced: [{ latencyMode: "realtime" }] });
                } catch (_) {}

                const sender = pc.addTrack(videoTrack, stream);

                try {
                    const params = sender.getParameters();
                    if (!params.encodings || !params.encodings.length) params.encodings = [{}];
                    params.encodings[0].maxBitrate = 20_000_000;
                    params.encodings[0].maxFramerate = 60;
                    await sender.setParameters(params);
                } catch (_) {}

                const offer = await pc.createOffer({
                    offerToReceiveVideo: false,
                    offerToReceiveAudio: false
                });

                let sdp = offer.sdp;
                sdp = setCodecPreference(sdp, "H264", "4d001f");
                sdp = setCodecPreference(sdp, "H264", "42e01f");
                await pc.setLocalDescription({
                    type: offer.type,
                    sdp: sdp
                });

                const offerSignal = {
                    targetUID,
                    type: 'offer',
                    sdp: sdp
                };
                bridge.processCommand('sendRtcData', JSON.stringify(offerSignal), targetUID, '');
                showToast("Ekran paylaşımı başlatıldı.", "success");

            } catch (err) {
                console.error("[Desk:startScreenShare] FAILED:", err?.name, err?.message);
                appLogger.error("Ekran paylaşımı başlatılamadı.", err);
                showToast(`Ekran paylaşımı başarısız: ${err?.message || err}`, 'error');
                stream.getTracks().forEach(t => t.stop());
                delete window.peerConnections[targetUID];
            }
        };

        window.receiveSignal = async function(payloadString) {
            try {
                const signal = JSON.parse(payloadString);
                const fromUID = signal.from;
                if (!fromUID) {
                    return appLogger.error("[JS-Host] Gelen sinyalde 'from' alanı yok!", signal);
                }

                const pc = window.peerConnections[fromUID];
                if (!pc) {
                    return appLogger.warn(`[JS-Host] '${fromUID}' için aktif bir PeerConnection bulunamadı.`);
                }
                appLogger.info(`[JS-Host] '${fromUID}' kullanıcısından sinyal alındı:`, signal.type);

                if (signal.type === "answer") {
                    await pc.setRemoteDescription(new RTCSessionDescription(signal));
                } else if (signal.type === "candidate" && signal.candidate) {
                    await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
                }
            } catch (e) {
                appLogger.error("[JS-Host] Gelen sinyal işlenirken kritik hata:", e, "Gelen Veri:", payloadString);
            }
        }

        window.handleRtcSignal = window.receiveSignal;

        function createPeerConnectionForDesk(remoteUserUID) {
            const pc = new RTCPeerConnection({
                iceServers: [{
                    urls: "stun:stun.l.google.com:19302"
                }]
            });

            pc.onicecandidate = (event) => {
                if (event.candidate) {
                    sendDeskSignal(remoteUserUID, {
                        type: 'candidate',
                        candidate: event.candidate
                    });
                }
            };

            pc.onconnectionstatechange = () => {
                console.log(`'${remoteUserUID}' ile bağlantı durumu: ${pc.connectionState}`);
                if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
                    pc.close();
                    delete activePeerConnections[remoteUserUID];
                }
            };

            activePeerConnections[remoteUserUID] = pc;
            return pc;
        }
        window.createPeerConnectionForDesk = createPeerConnectionForDesk;

        function sendDeskSignal(targetUID, data) {
            const message = {
                targetUID: targetUID,
                ...data
            };
            window.bridge.processCommand('sendRtcData', JSON.stringify(message), null, null);
        }

        window.handleFileDrop = (files, targetUID) => {
            fileLogger.info(`${files.length} adet dosya sürüklenip bırakıldı.`, {
                target: targetUID
            });
            filesToSend = Array.from(files);
            dropTargetUID = targetUID;

            const targetUser = allDevices.find(d => d.UID === targetUID);
            const targetUserName = targetUser ? targetUser.UserName : "Bilinmeyen Kullanıcı";
            filePreviewTitle.textContent = `'${targetUserName}' kullanıcısına gönder`;

            if (filesToSend.length > 1) {
                const totalSize = filesToSend.reduce((acc, file) => acc + file.size, 0);
                filePreviewName.textContent = `${filesToSend.length} adet dosya seçildi`;
                filePreviewDetails.textContent = `Toplam Boyut: ${formatBytes(totalSize)}`;
                filePreviewArea.innerHTML = `<span class="file-icon-preview">📂</span>`;
            } else {
                const file = filesToSend[0];
                filePreviewName.textContent = file.name;
                filePreviewDetails.textContent = `${formatBytes(file.size)} • ${file.type}`;
                if (file.type && file.type.startsWith('image/')) {
                    if (file.previewDataUrl) {
                        const img = document.createElement('img');
                        img.src = file.previewDataUrl;
                        filePreviewArea.innerHTML = '';
                        filePreviewArea.appendChild(img);
                    } else if (file instanceof Blob) {
                        const reader = new FileReader();
                        reader.onload = (e) => {
                            const img = document.createElement('img');
                            img.src = e.target.result;
                            filePreviewArea.innerHTML = '';
                            filePreviewArea.appendChild(img);
                        };
                        reader.readAsDataURL(file);
                    } else {
                        filePreviewArea.innerHTML = `<span class="file-icon-preview">🖼️</span>`;
                    }
                } else {
                    filePreviewArea.innerHTML = `<span class="file-icon-preview">📄</span>`;
                }
            }
            filePreviewOverlay.classList.add('visible');
        }

        window.finalizeTransfer = (messageId, success, finalData) => {
            fileLogger.info(`Transfer sonlandırılıyor: ${success ? 'Başarılı' : 'Başarısız'}`, {
                id: messageId
            });
            const msgEl = chatBox.querySelector(`.message[data-id="${messageId}"]`);
            if (!msgEl) return;

            const newStatus = success ? 'sent' : 'failed';
            const history = getHistory(currentUserUID);
            const msgIndex = history.findIndex(m => m.id === messageId);

            if (msgIndex > -1) {
                Object.assign(history[msgIndex], {
                    status: newStatus,
                    ...finalData
                });
                saveHistory(currentUserUID, history);
                const newCard = createMessageElement(history[msgIndex]);
                msgEl.replaceWith(newCard);

                const currentUser = allDevices.find(d => d.UID === currentUserUID) || (getKnownUsers())[currentUserUID];
                if (currentUser) {
                    updateUserCardUI(currentUser.UserName);
                    sortUserListByLastMessage();
                }
            }
        };

        window.onFileTransferResponse = (messageId, accepted) => {
            fileLogger.info(`Alıcıdan yanıt alındı: ${accepted ? 'Kabul' : 'Red'}`, {
                id: messageId
            });
            const msgEl = chatBox.querySelector(`.message[data-id="${messageId}"]`);
            if (!msgEl) return;

            const history = getHistory(currentUserUID);
            const msgIndex = history.findIndex(m => m.id === messageId);
            if (msgIndex === -1) return;

            if (accepted) {
                history[msgIndex].status = 'uploading';
            } else {
                history[msgIndex].status = 'failed';
                history[msgIndex].failReason = "İstek reddedildi.";
            }

            saveHistory(currentUserUID, history);
            const newCard = createMessageElement(history[msgIndex]);
            msgEl.replaceWith(newCard);
        };


        // --- Arayüz Fonksiyonları ---

        function handleUserCardClick(event) {
            const card = event.target.closest('.user-card');
            if (card?.dataset.uid) {
                selectUser(card.dataset.uid);
            }
        }

        function populateNewChatModal() {
            uiLogger.info('Yeni sohbet modalı için çevrimiçi kullanıcılar listeleniyor.');
            allUsersListContainer.innerHTML = '';

            // Sadece çevrimiçi ve kendimiz olmayan kullanıcıları filtrele
            const onlineUsers = allDevices.filter(user => user.UID);
            console.log(onlineUsers);
            if (onlineUsers.length > 0) {
                const fragment = document.createDocumentFragment();
                onlineUsers.forEach(user => {
                    const card = createUserCardElement(user.UserName);
                    if (card) {
                        //card.querySelector('.user-meta').innerHTML = '';
                       // card.querySelector('.last-message').textContent = 'Çevrimiçi';
                        fragment.appendChild(card);
                    }
                });
                allUsersListContainer.appendChild(fragment);
            } else {
                allUsersListContainer.innerHTML = '<div class="empty-list-info">Ağda çevrimiçi kullanıcı bulunamadı.</div>';
            }
        }


        function updateChatListUI() {
            const knownUsers = getKnownUsers();
            if (Object.keys(knownUsers).length === 0 && userListContainer.children.length === 0) return;

            const fragment = document.createDocumentFragment();
            const uidsInUI = new Set(Array.from(userListContainer.querySelectorAll('.user-card[data-uid]')).map(card => card.dataset.uid));

            for (const uid in knownUsers) {
                const user = knownUsers[uid];
                const userName = user.UserName;

                if (!userData[userName]) {
                    userData[userName] = {
                        uid: uid,
                        isOnline: false,
                        unread: 0
                    };
                }

                const existingCard = userListContainer.querySelector(`.user-card[data-uid="${uid}"]`);
                if (existingCard) {
                    updateUserCardUI(userName, existingCard);
                    uidsInUI.delete(uid);
                } else {
                    const newCard = createUserCardElement(userName);
                    if (newCard) {
                        fragment.appendChild(newCard);
                    }
                }
            }

            uidsInUI.forEach(uid => {
                const cardToRemove = userListContainer.querySelector(`.user-card[data-uid="${uid}"]`);
                if (cardToRemove) {
                    cardToRemove.remove();
                }
            });

            if (fragment.children.length > 0) {
                userListContainer.appendChild(fragment);
            }

            sortUserListByLastMessage();
        }

        function sortUserListByLastMessage() {
            const cards = Array.from(userListContainer.querySelectorAll('.user-card'));
            cards.sort((a, b) => {
                const timeA = getLastMessage(a.dataset.uid)?.time ?? 0;
                const timeB = getLastMessage(b.dataset.uid)?.time ?? 0;
                return new Date(timeB).getTime() - new Date(timeA).getTime();
            });
            cards.forEach(card => {
                if (card) {
                    userListContainer.appendChild(card);
                }
            });
        }

        function updateUserCardUI(machineName, cardElement) {
            const user = (allDevices.find(d => d.UserName === machineName)) || (Object.values(getKnownUsers()).find(u => u.UserName === machineName));
            if (!user) return;

            const card = cardElement || query(`.user-card[data-uid="${user.UID}"]`);
            if (!card) return;
                card.querySelector('.user-name').textContent = sanitize(truncateString(machineName, 12));

            const data = userData[machineName] ?? {
                isOnline: false,
                unread: 0
            };

            const statusIndicator = card.querySelector('.status-indicator');
            if (statusIndicator) {
                statusIndicator.classList.toggle('online', data.isOnline);
                statusIndicator.classList.toggle('offline', !data.isOnline);
            }

            const lastMsg = getLastMessage(user.UID);
            let lastMessageText = 'Sohbeti başlatmak için tıkla';
            if (lastMsg) {
                switch (lastMsg.type) {
                    case 'image':
                        lastMessageText = '📷 Fotoğraf';
                        break;
                    case 'file':
                    case 'request':
                        lastMessageText = '📄 Dosya';
                        break;
                    default:
                        lastMessageText = truncateString(lastMsg.content, 20);
                }
            }
            card.querySelector('.last-message').innerHTML = sanitize(lastMessageText);
            card.querySelector('.message-time').textContent = lastMsg ? formatTime(lastMsg.time) : '';

            const unreadEl = card.querySelector('.unread-count');
            if (data.unread > 0) {
                if (unreadEl) {
                    unreadEl.textContent = data.unread;
                } else {
                    card.querySelector('.user-meta').insertAdjacentHTML('beforeend', `<div class="unread-count">${data.unread}</div>`);
                }
            } else {
                if (unreadEl) unreadEl.remove();
            }
        }

        function sendMessage() {
            const content = messageInput.value.trim();
            if (!content || !currentUserUID) return;

            const message = {
                id: `msg_${Date.now()}`,
                content: content,
                time: new Date().toISOString(),
                sender: 'you',
                status: 'sending',
                type: 'text'
            };

            saveMessage(currentUserUID, message);

            const currentUser = allDevices.find(d => d.UID === currentUserUID) || (getKnownUsers())[currentUserUID];
            if (currentUser) {
                updateUserCardUI(currentUser.UserName);
            }

            appendMessageToChatBox(message);
            sortUserListByLastMessage();

            messageInput.value = '';
            messageInput.dispatchEvent(new Event('input'));

            if (currentUserUID) {
                bridgeLogger.info(`'sendMsg' komutu gönderiliyor.`, {
                    to: currentUserUID
                });
                window.bridge?.processCommand('sendMsg', currentUserUID, JSON.stringify(message), message.id);
            } else {
                updateMessageStatusInStorage(currentUserUID, message.id, 'failed');
            }
        }

        function sendCall() {
            if (currentUserUID) {
                window.bridge.processCommand("requestCall", currentUserUID);
                showToast("Arama isteği gönderildi.", "info");
            } else {
                showToast("Lütfen aramak için bir kullanıcı seçin.", "error");
            }
        }

        function selectUser(userUID) {
            if (!userUID || (currentUserUID === userUID && chatPanel.style.display === 'flex')) {
                if (currentUserUID === userUID && messageInput) messageInput.focus();
                return;
            }

            const user = allDevices.find(d => d.UID === userUID) || (getKnownUsers())[userUID];
            if (!user) {
                uiLogger.error(`Seçilen kullanıcı bulunamadı! UID: ${userUID}`);
                return;
            }
            const userName = user.UserName;

            uiLogger.info(`Kullanıcı seçildi: ${userName} (UID: ${userUID})`);

            if (currentUserUID) {
                const oldCard = userListContainer.querySelector(`.user-card[data-uid="${currentUserUID}"]`);
                if (oldCard) oldCard.classList.remove('active');
            }

            currentUserUID = userUID;

            if (!userData[userName]) {
                userData[userName] = {
                    unread: 0,
                    isOnline: !!allDevices.find(d => d.UID === userUID),
                    uid: user.UID,
                    ip: user.IpAddress,
                    publicKey: user.PublicKey
                };
            }

            userData[userName].unread = 0;
            updateChatListUI();

            const newCard = userListContainer.querySelector(`.user-card[data-uid="${userUID}"]`);
            if (newCard) newCard.classList.add('active');

            chatPanel.style.display = 'flex';
            chatPanelPlaceholder.style.display = 'none';
            currentUserTxt.innerText = truncateString(userName, 15);
            getElem('currentUser_img').src = "img/account.png";

            loadInitialMessages(userUID);

            if (newChatModal.classList.contains('visible')) newChatModal.classList.remove('visible');
            if (messageInput) messageInput.focus();
        }

        // --- LAZY LOAD ve DOM TEMİZLEME SİSTEMİ ---

        function loadInitialMessages(userUID) {
            uiLogger.info(`'${userUID}' için ilk mesajlar yükleniyor.`);
            if (!chatBox) return;

            chatBox.innerHTML = '';
            messagePagination[userUID] = {
                currentPage: 0,
                allLoaded: false
            };
            loadMessages(userUID, 0, true);
        }

        const loadMoreMessages = debounce(() => {
            if (isLoadingMore || !currentUserUID) return;

            const pagination = messagePagination[currentUserUID];
            if (!pagination || pagination.allLoaded) return;

            uiLogger.info(`Daha fazla mesaj yükleniyor: ${currentUserUID}, Sayfa: ${pagination.currentPage + 1}`);
            loadMessages(currentUserUID, pagination.currentPage + 1, false);
        }, 200);

        function loadMessages(userUID, page, isInitialLoad = false) {
            isLoadingMore = true;

            const allMessages = getHistory(userUID);
            const pagination = messagePagination[userUID];

            if (allMessages.length === 0) {
                chatBox.innerHTML = `<div class="chat-info-text">Henüz mesaj yok. İlk mesajı gönderin!</div>`;
                pagination.allLoaded = true;
                isLoadingMore = false;
                return;
            }

            const endIndex = allMessages.length - (page * MESSAGES_PER_PAGE);
            const startIndex = Math.max(0, endIndex - MESSAGES_PER_PAGE);
            const messagesToRender = allMessages.slice(startIndex, endIndex);

            if (messagesToRender.length === 0) {
                pagination.allLoaded = true;
                isLoadingMore = false;
                return;
            }

            if (startIndex === 0) {
                pagination.allLoaded = true;
            }

            const fragment = document.createDocumentFragment();
            messagesToRender.forEach(msg => fragment.appendChild(createMessageElement(msg)));

            const oldScrollHeight = chatBox.scrollHeight;
            const oldScrollTop = chatBox.scrollTop;

            chatBox.prepend(fragment);

            if (isInitialLoad) {
                chatBox.scrollTop = chatBox.scrollHeight;
            } else {
                chatBox.scrollTop = chatBox.scrollHeight - oldScrollHeight + oldScrollTop;
            }

            pagination.currentPage = page;
            isLoadingMore = false;
        }

        function pruneChatBoxDOM() {
            while (chatBox.children.length > MAX_MESSAGES_IN_DOM) {
                chatBox.removeChild(chatBox.firstChild);
            }
        }

        function appendMessageToChatBox(msg, shouldScroll = true) {
            const infoText = chatBox.querySelector('.chat-info-text');
            if (infoText) infoText.remove();

            chatBox.appendChild(createMessageElement(msg));

            if (shouldScroll) {
                chatBox.scrollTop = chatBox.scrollHeight;
            }

            // Yeni mesaj eklendikten sonra DOM'u temizle
            pruneChatBoxDOM();
        }

        // --- Diğer Arayüz Fonksiyonları ---

        function createMessageInfoHTML(msg) {
            if (msg.type === 'file' && msg.sender === 'you' && msg.status === 'sent') {
                return '';
            }

            const timeHTML = `<span class="message-time">${formatTime(msg.time)}</span>`;
            let statusHTML = '';

            if (msg.sender === 'you') {
                switch (msg.status) {
                    case 'sent':
                        statusHTML = `<span>✓</span>`;
                        break;
                    case 'failed':
                        statusHTML = `<button class="retry-btn" title="Tekrar Gönder">Tekrar Gönder</button>`;
                        break;
                }
            }
            return timeHTML + statusHTML;
        }

        function retryFailedMessage(msg) {
            uiLogger.info('Başarısız mesaj yeniden deneniyor.', {
                id: msg.id,
                type: msg.type
            });

            const msgEl = chatBox.querySelector(`.message[data-id="${msg.id}"]`);
            if (msgEl) msgEl.remove();

            removeMessageFromStorage(currentUserUID, msg.id);

            if (msg.type === 'text' || !msg.type) {
                messageInput.value = msg.content;
                messageInput.focus();
                sendMessage();
            } else {
                window.bridge?.processCommand(
                    'retrySendFile',
                    JSON.stringify({ oldMessageId: msg.id, targetUserUID: currentUserUID }),
                    '',
                    ''
                );
            }
        }

        function clearChat(userUID) {
            const user = allDevices.find(d => d.UID === userUID) || (getKnownUsers())[userUID];
            const userName = user ? user.UserName : userUID;

            uiLogger.warn(`'${userName}' ile olan sohbet geçmişi temizleniyor.`);
            localStorage.removeItem(getChatKey(userUID));
            chatBox.innerHTML = '';
            chatPanel.style.display = 'none';
            chatPanelPlaceholder.style.display = 'flex';
            currentUserUID = "";

            if (user) {
                delete userData[user.UserName];
                const knownUsers = getKnownUsers();
                delete knownUsers[userUID];
                saveKnownUsers(knownUsers);
            }
            updateChatListUI();
        }

        function toggleSearch(show) {
            uiLogger.info(`Sohbet içi arama paneli ${show ? 'açılıyor' : 'kapatılıyor'}.`);
            chatHeader.style.opacity = show ? '0' : '1';
            chatHeader.style.pointerEvents = show ? 'none' : 'auto';
            searchBar.classList.toggle('visible', show);
            if (show) {
                optionsMenu.classList.remove('open');
                setTimeout(() => chatSearchInput.focus(), 300);
            } else {
                chatSearchInput.value = '';
                clearHighlights();
                searchResults = [];
                currentSearchIndex = -1;
                searchResultsCount.textContent = '0/0';
            }
        }

        function clearHighlights() {
            const messages = chatBox.querySelectorAll('.message-content');
            messages.forEach(msgEl => {
                if (msgEl.innerHTML.includes('highlight')) {
                    msgEl.innerHTML = sanitize(msgEl.textContent);
                }
            });

            const currentActive = chatBox.querySelector('.message.current-highlight');
            if (currentActive) {
                currentActive.classList.remove('current-highlight');
            }
        }

        function navigateSearchResults(direction) {
            if (searchResults.length === 0) return;
            currentSearchIndex += direction;

            if (currentSearchIndex >= searchResults.length) {
                currentSearchIndex = 0;
            } else if (currentSearchIndex < 0) {
                currentSearchIndex = searchResults.length - 1;
            }

            updateSearchNav();
        }

        function updateSearchNav() {
            const total = searchResults.length;
            const oldHighlight = chatBox.querySelector('.message.current-highlight');
            if (oldHighlight) oldHighlight.classList.remove('current-highlight');

            if (total > 0 && currentSearchIndex > -1) {
                searchResultsCount.textContent = `${currentSearchIndex + 1}/${total}`;
                const currentResult = searchResults[currentSearchIndex];
                currentResult.classList.add('current-highlight');
                currentResult.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center'
                });
            } else {
                searchResultsCount.textContent = '0/0';
            }

            searchPrevBtn.disabled = total <= 1;
            searchNextBtn.disabled = total <= 1;
        }

        function performSearch(term) {
            clearHighlights();
            searchResults = [];
            if (!term) {
                searchResultsCount.textContent = '0/0';
                return;
            }

            const messages = chatBox.querySelectorAll('.message-content');
            const regex = new RegExp(term.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'), 'gi');

            messages.forEach(msgEl => {
                const originalText = msgEl.textContent;
                if (originalText.toLowerCase().includes(term.toLowerCase())) {
                    msgEl.innerHTML = sanitize(originalText).replace(regex, match => `<span class="highlight">${match}</span>`);
                    searchResults.push(msgEl.closest('.message'));
                }
            });

            searchResults.reverse();
            currentSearchIndex = searchResults.length > 0 ? 0 : -1;
            updateSearchNav();
        }

        function createUserCardElement(machineName) {
            const user = allDevices.find(d => d.UserName === machineName) || (Object.values(getKnownUsers()).find(u => u.UserName === machineName));
            if (!user) return null;

            const el = document.createElement('li');
            el.className = 'user-card';
            if (user.UID === currentUserUID) el.classList.add('active');
            el.dataset.uid = user.UID;
            el.dataset.machinename = machineName;

            const data = userData[machineName] ?? {
                isOnline: false,
                unread: 0
            };
            const lastMsg = getLastMessage(user.UID);
            const unreadCountHTML = data.unread > 0 ? `<div class="unread-count">${data.unread}</div>` : '';
            let lastMessageText = 'Sohbeti başlatmak için tıkla';
            if (lastMsg) {
                if (lastMsg.type === 'image') lastMessageText = '📷 Fotoğraf';
                else if (lastMsg.type === 'file' || lastMsg.type === 'request') lastMessageText = '📄 Dosya';
                else lastMessageText = truncateString(lastMsg.content, 20);
            }

            el.innerHTML = `
                <div class="user-avatar">
                    <img src="img/account.png" alt="${machineName}"/>
                    <span class="status-indicator ${data.isOnline ? 'online' : 'offline'}"></span>
                </div>
                <div class="user-info-area">
                    <div class="user-name">${sanitize(truncateString(machineName, 12))}</div>
                    <div class="last-message">${sanitize(lastMessageText)}</div>
                </div>
                <div class="user-meta">
                    <div class="message-time">${lastMsg ? formatTime(lastMsg.time) : ''}</div>
                    ${unreadCountHTML}
                </div>`;
            return el;
        }

        function startRemoteExpConnection() {
            if (currentUserUID) {
                bridgeLogger.info(`'startRemoteExpConnection' komutu gönderiliyor.`, {
                    to: currentUserUID
                });
                window.bridge?.processCommand('startRemoteExpConnection', currentUserUID);
                showToast("Uzak dosya gezgini başlatılıyor...", "success");
            } else {
                uiLogger.error("Uzak bağlantı başlatılamadı: Hedef kullanıcı bulunamadı.");
            }
        }

        function startRemoteTermConnection() {
            if (currentUserUID) {
                bridgeLogger.info(`'startRemoteTermConnection' komutu gönderiliyor.`, {
                    to: currentUserUID
                });
                window.bridge?.processCommand('startRemoteTermConnection', currentUserUID);
                showToast("Uzak terminal başlatılıyor...", "success");
            } else {
                uiLogger.error("Uzak bağlantı başlatılamadı: Hedef kullanıcı bulunamadı.");
            }
        }

        function filterUserList(term) {
            const lowerCaseTerm = term.toLowerCase();
            userListContainer.querySelectorAll('.user-card').forEach(card => {
                card.style.display = card.dataset.machinename.toLowerCase().includes(lowerCaseTerm) ? 'flex' : 'none';
            });
        }

     // BU FONKSİYONU GÜNCELLE (Bu son versiyon)
function setPersonalInfo() {
    appLogger.info('Kişisel bilgiler güncelleniyor...');
    const newUsername = usernameTxt.value.trim();
    const newAbout = aboutmeTxt.value;

    if (myUserName === newUsername && myAboutme === newAbout) {
        return; // Değişiklik yoksa çık
    }

    // Yerel JS değişkenlerini anında güncelle
    myUserName = newUsername;
    myAboutme = newAbout;

    // Kendi güncel bilgilerini içeren bir user nesnesi oluştur
    const myUpdatedInfo = {
        UID: myUID,
        UserName: myUserName,
        About: myAboutme
    };

    // 1. Kendi bilgilerini localStorage'daki bilinen kullanıcılar listesinde güncelle.
    // Güncellediğimiz addOrUpdateKnownUser fonksiyonu hem adı hem de hakkımda'yı işleyecek.
    addOrUpdateKnownUser(myUpdatedInfo);

    // 2. Arayüzü anında güncellemek için UI fonksiyonlarını tetikle.
    // Kendi kartını bul
    const myCardInUI = userListContainer.querySelector(`.user-card[data-uid="${myUID}"]`);
    if (myCardInUI) {
        // Kartı en güncel bilgilerle (yeni isim vs.) yeniden çiz.
        updateUserCardUI(myUserName, myCardInUI);
    }

    // 3. Eğer o an açık olan sohbet kendinle olan sohbet ise, üstteki başlığı da anında güncelle.
    if (currentUserUID === myUID) {
        currentUserTxt.innerText = truncateString(myUserName, 15);
    }
    
    // 4. Bilgileri ağa yayınlaması için C# tarafına gönder.
    bridgeLogger.info(`'setPersonalInfo' komutu C#'a gönderiliyor.`);
    window.bridge.processCommand('setPersonalInfo', myUserName, myAboutme, '');
    
}
        function initiateFileTransfer(targetUID, files) {
            if (!files || files.length === 0 || !targetUID) return;

            const messageId = `msg_${Date.now()}`;
            const fileCount = files.length;
            const totalSize = files.reduce((acc, file) => acc + file.size, 0);

            const message = {
                id: messageId,
                type: 'file',
                status: 'pending',
                sender: 'you',
                time: new Date().toISOString(),
                fileCount: fileCount,
                fileName: fileCount > 1 ? `${fileCount} Dosya` : files[0].name,
                fileSize: totalSize,
            };

            selectUser(targetUID);
            appendMessageToChatBox(message);
            saveMessage(targetUID, message);

            const targetDeviceInfo = allDevices.find(d => d.UID === targetUID);
            if (targetDeviceInfo) {
                const payload = {
                    messageId,
                    targetUserUID: targetUID,
                    isEncrypted: document.getElementById('encrypt-file-checkbox').checked
                };
                window.bridge.processCommand('initiateSendFile', JSON.stringify(payload), '', '');
            } else {
                updateFileTransferStatus(messageId, false, JSON.stringify({
                    content: "Hedef kullanıcı bulunamadı."
                }));
            }
            document.getElementById('file-preview-overlay').classList.remove('visible');
        }

        function handleDeviceChange(event, deviceType) {
            const selectedOption = event.target.options[event.target.selectedIndex];
            const deviceId = selectedOption.value;
            const deviceName = selectedOption.textContent;
            mediaLogger.info(`${deviceType} değiştirildi:`, {
                name: deviceName,
                id: deviceId
            });

            const commandMap = {
                network: 'selectNetwork',
                camera: 'selectCamera',
                microphone: 'selectMicrophone',
                speaker: 'selectSpeaker'
            };

            if (commandMap[deviceType]) {
                window.bridge.processCommand(commandMap[deviceType], deviceId, '', '');
            }
        }
async function getConnectedDevices() {
    mediaLogger.info('Medya cihazları taranıyor...');
    try {
        if (!navigator.mediaDevices?.enumerateDevices) {
            throw new Error("enumerateDevices() desteklenmiyor.");
        }

        let stream;
        try {
            // Önce hem ses hem video istemeyi dene
            stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: true
            });
        } catch (err) {
            // Eğer başarısız olursa (örneğin video timeout verirse), sadece ses istemeyi dene
            mediaLogger.warn("Video ve ses birlikte alınamadı, sadece sese erişim deneniyor.", err.name);
            if (err.name === "AbortError" || err.name === "NotFoundError" || err.name === "NotReadableError") {
                 stream = await navigator.mediaDevices.getUserMedia({
                    audio: true,
                    video: false
                });
            } else {
                // İzin reddi gibi başka bir hataysa tekrar deneme, hatayı fırlat
                throw err;
            }
        }
        
        // Stream'i aldıktan sonra izleri kapat
        if (stream) {
           stream.getTracks().forEach(track => track.stop());
        }

        const devices = await navigator.mediaDevices.enumerateDevices();
        mediaLogger.info('Medya cihazları başarıyla bulundu.', {
            count: devices.length
        });

        populateDeviceSelector(cameraSelect, devices.filter(d => d.kind === 'videoinput'), 'Kamera');
        populateDeviceSelector(micSelect, devices.filter(d => d.kind === 'audioinput'), 'Mikrofon');
        populateDeviceSelector(audioOutputSelect, devices.filter(d => d.kind === 'audiooutput'), 'Hoparlör');

    } catch (err) {
        mediaLogger.error("Medya cihazlarına erişilemedi veya izin reddedildi.", err);
        showToast("Kamera ve/veya mikrofon izni alınamadı.", "error");
        populateDeviceSelector(cameraSelect, [], 'Kamera');
        populateDeviceSelector(micSelect, [], 'Mikrofon');
        populateDeviceSelector(audioOutputSelect, [], 'Hoparlör');
    }
}

        function populateDeviceSelector(selectElement, devices, type) {
            mediaLogger.info(`'${type}' için seçim listesi dolduruluyor.`, {
                count: devices?.length || 0
            });
            selectElement.innerHTML = '';
            if (devices && devices.length > 0) {
                devices.forEach(device => {
                    const option = document.createElement('option');
                    option.value = device.deviceId;
                    option.textContent = device.label || `${type} ${selectElement.options.length + 1}`;
                    selectElement.appendChild(option);
                });
            } else {
                selectElement.innerHTML = `<option value="">Cihaz bulunamadı</option>`;
            }
        }

        function openUserProfile() {
            if (!currentUserUID) return;
            const user = allDevices.find(d => d.UID === currentUserUID);
            if (!user) return;

            getElem('profile-panel-username').textContent = user.UserName;
            getElem('profile-panel-avatar').src = "img/account.png";
            getElem('profile-panel-status').textContent = userData[user.UserName]?.isOnline ? "Çevrimiçi" : "Çevrimdışı";
            getElem('profile-panel-uid').textContent = truncateString(user.UID, 15) || 'Bilinmiyor';
            getElem('profile-panel-ip').textContent = truncateString(user.IpAddress, 15) || 'Bilinmiyor';
getElem('profile-panel-publickey').textContent =
    user.PublicKey ? truncateString(user.PublicKey.substring(25, 50), 15) : 'Bilinmiyor';

            getElem('profile-panel-about').textContent = truncateString(user.About, 60) || 'Bilinmiyor';

            userProfileOverlay.classList.add('visible');
        }

        function handleNetworkSave(event) {
            event.preventDefault();
        }

        function handleMediaTabClick(event) {}

        function populateNetworkInterfaceSelector(device, type) {
            const option = document.createElement('option');
            option.value = device.IpAddress;
            option.textContent = device.DisplayText || `${type} ${networkSelect.options.length + 1}`;
            networkSelect.appendChild(option);
        }

        function createMessageElement(msg) {
            const messageDiv = document.createElement('div');
            const typeClass = (msg.type === 'file' || msg.type === 'request') ? 'file' : 'text';
            messageDiv.className = `message ${msg.sender === 'you' ? 'you' : 'other'} ${typeClass}`;
            if (msg.type === 'request') messageDiv.classList.add('request');
            messageDiv.dataset.id = msg.id || msg.time;

            let contentHTML = '';
            if (msg.type === 'request') {
                contentHTML = createRequestContentHTML(msg.id, msg.requestDetails);
            } else if (msg.type === 'file') {
                contentHTML = createFileContentHTML(msg);
            } else {
                contentHTML = `<div class="message-content">${sanitize(msg.content)}</div>`;
            }

            if (msg.type === 'file' || msg.type === 'request') {
                messageDiv.innerHTML = `<div class="file-card-container">${contentHTML}</div>`;
            } else {
                messageDiv.innerHTML = contentHTML;
            }

            if (msg.type !== 'request') {
                const isProcessing = msg.status === 'pending' || msg.status === 'uploading' || msg.status === 'downloading';
                if (!isProcessing) {
                    const messageInfoDiv = document.createElement('div');
                    messageInfoDiv.className = 'message-info';
                    messageInfoDiv.innerHTML = createMessageInfoHTML(msg);
                    if (msg.type === 'file') {
                        messageDiv.appendChild(messageInfoDiv);
                    } else {
                        messageDiv.querySelector('.message-content').appendChild(messageInfoDiv);
                    }
                }
            }

            const openFileBtn = messageDiv.querySelector('.open-file-btn');
            if (openFileBtn) {
                openFileBtn.addEventListener('click', () => handleFileAction('openFile', msg.id, msg.localPath));
            }
            const openFolderBtn = messageDiv.querySelector('.open-folder-btn');
            if (openFolderBtn) {
                openFolderBtn.addEventListener('click', () => handleFileAction('openFolder', msg.id, msg.localPath));
            }
            const saveAsBtn = messageDiv.querySelector('.save-as-btn');
            if (saveAsBtn) {
                saveAsBtn.addEventListener('click', () => handleFileAction('saveFileAs', msg.id, msg.localPath));
            }

            return messageDiv;
        }

        function createFileContentHTML(msg) {
            const isMultiFile = msg.fileCount > 1;
            const title = isMultiFile ? `${msg.fileCount} Dosya` : sanitize(truncateString(msg.fileName, 25));
            const totalSizeFormatted = formatBytes(msg.fileSize || 0);
            const iconSVG = `<svg viewBox="0 0 24 24"><path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zM16 18H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>`;
            let contentHTML = '';


            switch (msg.status) {
                case 'pending':
                    contentHTML = `
                        <div class="file-icon">${iconSVG}</div>
                        <div class="file-details">
                            <span class="file-name">${title}</span>
                            <span class="file-meta">Yanıt bekleniyor...</span>
                        </div>`;
                    break;
                case 'uploading':
                case 'downloading':
                    const statusText = msg.status === 'uploading' ? 'Yükleniyor...' : 'İndiriliyor...';
                    contentHTML = `
                        <div class="file-icon">${iconSVG}</div>
                        <div class="file-details">
                            <span class="file-name">${title}</span>
                            <div class="file-progress-details">
                                <div class="progress-bar-overall"><div class="progress-bar-fill"></div></div>
                                <div class="progress-info-text">
                                    <span class="transfer-speed">${statusText}</span>
                                    <span class="transferred-size">0 / ${totalSizeFormatted}</span>
                                </div>
                            </div>
                        </div>`;
                    break;
                case 'failed':
                    const reason = msg.failReason || "Transfer Başarısız";
                    contentHTML = `
                        <div class="file-icon">${iconSVG}</div>
                        <div class="file-details">
                            <span class="file-name">${title}</span>
                            <span class="file-meta error">${sanitize(reason)}</span>
                        </div>
                        <div class="file-actions">
                            <button class="retry-icon-btn retry-btn" data-id="${msg.id}" title="Tekrar Gönder"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 12h7V5l-2.35 1.35z"/></svg></button>
                        </div>`;
                    break;
                case 'sent':
                default:
                    if (msg.sender === 'you') {
                        contentHTML = `
                            <div class="file-icon">${iconSVG}</div>
                            <div class="file-details">
                                <span class="file-name">${title}</span>
                                <span class="file-meta success">Başarıyla gönderildi</span>
                            </div>
                            <div class="message-info-internal">
                                <span class="message-time">${formatTime(msg.time)}</span>
                                <span class="message-status-tick">✓</span>
                            </div>`;
                    } else {
                        let actionsHTML = "";
                        if (!isMultiFile) {
                            actionsHTML = `
                                <div class="file-action-btn-group">
                                    <button class="file-action-btn open-file-btn" data-id="${msg.id}" data-path="${msg.localPath || ''}">Dosyayı Aç</button>
                                    <button class="file-action-btn save-as-btn" data-id="${msg.id}" data-path="${msg.localPath || ''}">Farklı Kaydet</button>
                                </div>`;
                        } else {
                            actionsHTML = `
                                <div class="file-action-btn-group">
                                    <button class="file-action-btn open-folder-btn" data-id="${msg.id}" data-path="${msg.localPath || ''}">Klasörü Aç</button>
                                </div>`;
                        }

                        contentHTML = `
                            <div class="file-icon"><svg viewBox="0 0 24 24"><path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z"/></svg></div>
                            <div class="file-details">
                                <span class="file-name">${title}</span>
                                <span class="file-meta">Dosya alındı</span>
                                ${actionsHTML}
                            </div>`;
                    }
                    break;
            }
            return contentHTML;
        }

        function createRequestContentHTML(id, details) {
            const iconSVG = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z"/></svg>`;
            return `
                <div class="file-icon">${iconSVG}</div>
                <div class="file-details">
                    <span class="file-name">${sanitize(truncateString(details.fileName, 25))}</span>
                    <span class="file-meta">${details.fileCount} dosya (${formatBytes(details.totalSize)})</span>
                </div>
                <div class="request-actions">
                    <button class="btn-request-icon accept" data-action="accept" data-message-id="${id}" title="Kabul Et"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg></button>
                    <button class="btn-request-icon decline" data-action="decline" data-message-id="${id}" title="Reddet"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button>
                </div>`;
        }

        function handleFileAction(action, messageId, filePath) {
            uiLogger.info(`Dosya eylemi tetiklendi: ${action}`, {
                messageId,
                filePath
            });
            window.bridge.processCommand(action, messageId, filePath, '');
        }

        // --- Olay Dinleyicileri (Event Listeners) ---
        function setupEventListeners() {
            uiLogger.info('Olay dinleyicileri kuruluyor...');

            chatBox.addEventListener('scroll', () => {
                if (chatBox.scrollTop === 0) {
                    loadMoreMessages();
                }
            });

            sendCallBtn.addEventListener('click', sendCall);
            searchInput.addEventListener('input', debounce(() => filterUserList(searchInput.value), 300));
            settingsBtn.addEventListener('click', () => {
                uiLogger.info('Ayarlar paneli açıldı.');
                settingsOverlay.classList.add('visible');
            });
            closeSettingsBtn.addEventListener('click', () => {
                uiLogger.info('Ayarlar paneli kapatıldı.');
                setPersonalInfo();
                settingsOverlay.classList.remove('visible');
            });
            newChatBtn.addEventListener('click', () => {
                uiLogger.info('Yeni sohbet paneli açıldı.');
                populateNewChatModal();
                newChatModal.classList.add('visible');
            });

            chatBox.addEventListener('click', (e) => {
                const retryButton = e.target.closest('.retry-btn');
                if (retryButton) {
                    e.stopPropagation();
                    const messageEl = retryButton.closest('.message');
                    const messageId = messageEl.dataset.id;
                    const history = getHistory(currentUserUID);
                    const messageToRetry = history.find(m => m.id === messageId);
                    if (messageToRetry) {
                        retryFailedMessage(messageToRetry);
                    }
                    return;
                }

                const requestButton = e.target.closest('.btn-request-icon');
                if (requestButton) {
                    e.stopPropagation();
                    const action = requestButton.dataset.action;
                    const messageId = requestButton.dataset.messageId;
                    if (!messageId) return;

                    const history = getHistory(currentUserUID);
                    const msgIndex = history.findIndex(m => m.id === messageId);
                    if (msgIndex === -1) return;

                    const originalMessage = history[msgIndex];
                    const oldCard = e.target.closest('.message');

                    if (action === 'accept') {
                        originalMessage.status = 'downloading';
                        originalMessage.fileName = originalMessage.requestDetails.fileName;
                        originalMessage.fileSize = originalMessage.requestDetails.totalSize;
                        originalMessage.fileCount = originalMessage.requestDetails.fileCount;
                        originalMessage.type = 'file';
                        delete originalMessage.requestDetails;
                        if (oldCard) {
                            const newCard = createMessageElement(originalMessage);
                            oldCard.replaceWith(newCard);
                        }
                    } else {
                        if (oldCard) oldCard.remove();
                        history.splice(msgIndex, 1);
                    }

                    saveHistory(currentUserUID, history);
                    const currentUser = allDevices.find(d => d.UID === currentUserUID) || (getKnownUsers())[currentUserUID];
                    if (currentUser) updateUserCardUI(currentUser.UserName);

                    const payload = {
                        messageId: messageId,
                        response: action
                    };
                    bridgeLogger.info(`'handleRequestResponse' komutu C#'a gönderiliyor.`, payload);
                    window.bridge.processCommand('handleRequestResponse', JSON.stringify(payload), '', '');
                    return;
                }
            });

            remote_expBtn.addEventListener('click', startRemoteExpConnection);
            remote_termBtn.addEventListener('click', startRemoteTermConnection);
            closeNewChatBtn.addEventListener('click', () => newChatModal.classList.remove('visible'));
            devToolsBtn.addEventListener('click', () => {
                bridgeLogger.info(`'showDevTools' komutu gönderiliyor.`);
                window.bridge?.processCommand('showDevTools', '', '', '');
            });
            remoteDesktopBtn.addEventListener('click', () => {
                if (currentUserUID) {
                    bridgeLogger.info(`'startRemoteDesktop' komutu gönderiliyor.`, {
                        to: currentUserUID
                    });
                    window.bridge?.processCommand('startRemoteDesktop', currentUserUID, '', '');
                    showToast("Uzak bağlantı başlatılıyor...", "success");
                } else {
                    uiLogger.error("Uzak bağlantı başlatılamadı: Hedef kullanıcı bulunamadı.");
                }
            });
            optionsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                optionsMenu.classList.toggle('open');
            });
            clearChatBtn.addEventListener('click', () => {
                if (currentUserUID) {
                    const user = allDevices.find(d => d.UID === currentUserUID) || (getKnownUsers())[currentUserUID];
                    const userName = user ? user.UserName : "bu sohbeti";
                    if (confirm(`'${userName}' ile olan sohbeti silmek istediğinize emin misiniz?`)) {
                        clearChat(currentUserUID);
                    }
                }
            });
            sendBtn.addEventListener('click', sendMessage);
            attachBtn.addEventListener('click', openFileDialogSend);
            messageInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                }
            });
            messageInput.addEventListener('input', () => chatInputArea.classList.toggle('has-text', messageInput.value.trim().length > 0));
            userListContainer.addEventListener('click', handleUserCardClick);
            allUsersListContainer.addEventListener('click', handleUserCardClick);
            window.addEventListener('click', () => {
                if (optionsMenu.classList.contains('open')) optionsMenu.classList.remove('open');
            });

            settingsNavItems.forEach(item => {
                item.addEventListener('click', e => {
                    e.preventDefault();
                    settingsNavItems.forEach(i => i.classList.remove('active-nav'));
                    item.classList.add('active-nav');
                    const targetId = item.dataset.section;
                    settingsSections.forEach(s => s.style.display = s.id === targetId ? 'block' : 'none');
                });
            });

            themeToggle.addEventListener('change', () => {
                const isDark = document.documentElement.classList.toggle('dark-theme');
                uiLogger.info(`Tema değiştirildi: ${isDark ? 'Karanlık' : 'Aydınlık'}`);
                localStorage.setItem('theme', isDark ? 'dark' : 'light');
            });

            chatHeaderUserInfo.addEventListener('click', openUserProfile);
            closeProfilePanelBtn.addEventListener('click', () => userProfileOverlay.classList.remove('visible'));
            searchChatBtn.addEventListener('click', () => toggleSearch(true));
            closeSearchBtn.addEventListener('click', () => toggleSearch(false));
            chatSearchInput.addEventListener('input', debounce(() => performSearch(chatSearchInput.value), 300));
            searchNextBtn.addEventListener('click', () => navigateSearchResults(1));
            searchPrevBtn.addEventListener('click', () => navigateSearchResults(-1));

            cameraSelect.addEventListener('change', (e) => handleDeviceChange(e, 'camera'));
            networkSelect.addEventListener('change', (e) => handleDeviceChange(e, 'network'));
            micSelect.addEventListener('change', (e) => handleDeviceChange(e, 'microphone'));
            audioOutputSelect.addEventListener('change', (e) => handleDeviceChange(e, 'speaker'));
            networkForm.addEventListener('submit', handleNetworkSave);
            mediaTabsContainer.addEventListener('click', handleMediaTabClick);

            document.querySelectorAll('.custom-select-wrapper select').forEach(select => {
                const wrapper = select.parentElement;
                select.addEventListener('focus', () => wrapper.classList.add('focused'));
                select.addEventListener('blur', () => wrapper.classList.remove('focused'));
            });

            let dragCounter = 0;
            const appBody = document.body;
            appBody.addEventListener('dragenter', (e) => {
                e.preventDefault();
                dragCounter++;
                const items = e.dataTransfer.items;
                if (items && items.length > 0 && Array.from(items).some(item => item.kind === 'file')) {
                    if (chatPanel.style.display === 'flex' && !e.target.closest('.chat-panel')) {
                        appBody.classList.add('is-dragging-on-list');
                    } else {
                        dragDropOverlay.classList.add('visible');
                    }
                }
            });
            appBody.addEventListener('dragleave', (e) => {
                e.preventDefault();
                dragCounter--;
                if (dragCounter === 0) {
                    dragDropOverlay.classList.remove('visible');
                    appBody.classList.remove('is-dragging-on-list');
                    queryAll('.user-card.drag-over').forEach(c => c.classList.remove('drag-over'));
                }
            });
            appBody.addEventListener('dragover', (e) => e.preventDefault());
            appBody.addEventListener('drop', (e) => {
                e.preventDefault();
                dragCounter = 0;
                dragDropOverlay.classList.remove('visible');
                appBody.classList.remove('is-dragging-on-list');
                const droppedFiles = e.dataTransfer.files;
                if (!droppedFiles || droppedFiles.length === 0) return;

                const targetCard = e.target.closest('.user-card');
                const targetUID = targetCard ? targetCard.dataset.uid : currentUserUID;
                if (targetUID) {
                    handleFileDrop(droppedFiles, targetUID);
                }
            });
            userListContainer.addEventListener('dragover', (e) => {
                const card = e.target.closest('.user-card');
                if (card) {
                    queryAll('.user-card.drag-over').forEach(c => c.classList.remove('drag-over'));
                    card.classList.add('drag-over');
                }
            });
            userListContainer.addEventListener('dragleave', (e) => {
                const card = e.target.closest('.user-card');
                if (card) card.classList.remove('drag-over');
            });

            closeFilePreviewBtn.addEventListener('click', () => {
                fileLogger.info('Dosya önizleme paneli kapatıldı.');
                filePreviewOverlay.classList.remove('visible');
            });
            sendFileBtn.addEventListener('click', () => initiateFileTransfer(dropTargetUID, filesToSend));
        }

        // --- Başlangıç Fonksiyonu ---
        async function initializeApp() {
            appLogger.info("Uygulama arayüzü başlatılıyor...");
             setupEventListeners();
              
            if (localStorage.getItem('theme') === 'dark') {
                appLogger.info('Karanlık tema yükleniyor.');
                getElem('theme-toggle').checked = true;
                document.documentElement.classList.add('dark-theme');
            }

            const knownUsers = getKnownUsers();
            appLogger.info(`${Object.keys(knownUsers).length} bilinen kullanıcı sohbeti bulundu ve yükleniyor.`);

            for (const uid in knownUsers) {
                const user = knownUsers[uid];
                userData[user.UserName] = {
                    uid: user.UID,
                    isOnline: false,
                    unread: 0,
                };
            }

            updateChatListUI();
           
             bridgeLogger.info(`'cefIsReady' komutu C#'a gönderiliyor.`);
             window.bridge?.processCommand('cefIsReady', '', '', '');

            
             await getConnectedDevices();

            appLogger.info("Uygulama arayüzü başarıyla başlatıldı.");
        }


        initializeApp();

    });
});