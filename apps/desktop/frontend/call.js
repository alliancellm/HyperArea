'use strict';

// ===================================================================================
// 1. GLOBAL SCOPE: C# tarafından anında erişilmesi gereken fonksiyonlar ve nesneler.
// ===================================================================================

/**
 * Tema ikonunu güncelleyen fonksiyon.
 * @param {boolean} isDark - Koyu tema aktif mi?
 */
window.updateThemeIcon = function(isDark) {
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    if (themeToggleBtn) {
        const icon = isDark 
            ? `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.95-4.243-1.591 1.591M5.25 12H3m4.243-4.95L6.343 5.657M12 6.75a5.25 5.25 0 1 0 0 10.5 5.25 5.25 0 0 0 0-10.5Z" /></svg>`
            : `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" /></svg>`;
        themeToggleBtn.innerHTML = icon;
    }
};

/**
 * Kayıtlı temayı uygular (IIFE).
 */
(function applySavedTheme() {
    const theme = localStorage.getItem('theme') || 'light';
    if (theme === 'dark') {
        document.documentElement.classList.add('dark-theme');
    }
    window.updateThemeIcon(theme === 'dark');
})();

/**
 * Temayı değiştirir ve kaydeder.
 */
window.toggleTheme = function() {
    const isDark = document.documentElement.classList.toggle('dark-theme');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    window.updateThemeIcon(isDark);
};

// Uygulamanın ana mantığını ve durumunu tutacak olan global nesne.
const App = {
    isReady: false,
    initialCallData: null,
    signalQueue: [],
    main: null,
};

/**
 * C# tarafından çağrılan İLK fonksiyondur. Arayüzü başlatır.
 */
window.initializeUI = function(isIncoming, rUser, lUserName, camID, micID, spkID) {
    if (typeof Logger === 'undefined') {
        console.error("Logger is not available. Deferring UI initialization.");
        setTimeout(() => window.initializeUI(isIncoming, rUser, lUserName, camID, micID, spkID), 100);
        return;
    }
    Logger.info(`[C# -> JS] initializeUI çağrıldı. Gelen Arama: ${isIncoming}`);
    App.initialCallData = { isIncoming, rUser, lUserName, camID, micID, spkID };
    if (App.isReady) {
        App.main.start(App.initialCallData);
    }
};

/**
 * C# tarafından WebRTC sinyallerini iletmek için çağrılır.
 */
window.receiveSignal = function(jsonMessage) {
    if (typeof Logger === 'undefined') {
        console.error("Logger is not available. Queuing signal.", jsonMessage);
        App.signalQueue.push(jsonMessage);
        return;
    }
    Logger.debug("[C# -> JS] receiveSignal ham veri:", jsonMessage);
    if (typeof jsonMessage !== 'string' || jsonMessage.trim() === '') {
        Logger.error("[C# -> JS] receiveSignal boş veya geçersiz bir mesaj aldı.");
        return;
    }

    if (App.isReady && App.main) {
        App.main.handleSignal(jsonMessage);
    } else {
        Logger.warn('[C# -> JS] Uygulama hazır değil, sinyal kuyruğa ekleniyor.', jsonMessage);
        App.signalQueue.push(jsonMessage);
    }
};


// ===================================================================================
// 2. UYGULAMA MANTIĞI: DOM ve CefSharp Bridge hazır olduğunda çalışır.
// ===================================================================================

document.addEventListener('DOMContentLoaded', () => {
    CefSharp.BindObjectAsync("bridge").then(() => {

        class CallApp {
            constructor() {
                this.rtcLogger = Logger.create('WebRTC');
                this.uiLogger = Logger.create('UI');
                this.mediaLogger = Logger.create('MediaDevices');

                this.ICONS = {
  micOn: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M19 10v1a7 7 0 01-14 0v-1"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 17v4"/><path stroke-linecap="round" stroke-linejoin="round" d="M8 21h8"/></svg>`,

  micOff: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2 2l20 20"/></svg>`,

  camOn: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="10" rx="2" ry="2"/><polygon points="16,7 21,4 21,20 16,17"/></svg>`,

  camOff: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="10" rx="2" ry="2"/><polygon points="16,7 21,4 21,20 16,17"/><line x1="3" y1="3" x2="21" y2="21"/></svg>`,

  screenShare: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2" ry="2"/><polygon points="8,12 12,8 16,12 12,16"/></svg>`,

  phoneEnd: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><line x1="15" y1="5.25" x2="15" y2="18.75"/><line x1="8.25" y1="5.25" x2="8.25" y2="18.75"/><line x1="3" y1="3" x2="21" y2="3"/><line x1="3" y1="21" x2="21" y2="21"/></svg>`,

  acceptCall: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25Z"/></svg>`,

  fullscreen: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"/></svg>`,

  retry: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M16 9h5M3 20v-5m0 0h5m-5 0l3-3a8 8 0 0111.31 0l3 3m-11.31 0l3 3a8 8 0 01-11.31 0l3-3"/></svg>`,

  sendMessage: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 12l18-9-9 18-3-9"/></svg>`,

  networkGood: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 15a5 5 0 017 0M5 12c4-4 10-4 14 0M12 18l-1 1-1-1"/></svg>`,

  networkPoor: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 15a5 5 0 017 0M2 9c6-6 16-6 22 0M12 18l-1 1-1-1"/></svg>`,

  networkBad: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 15a5 5 0 017 0M2 9c6-6 16-6 22 0M12 18l-1 1-1-1"/><line x1="3" y1="3" x2="21" y2="21"/></svg>`,

  send: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 12L3.27 3.12A59.77 59.77 0 0121.48 12 59.77 59.77 0 013.27 20.88L6 12h7.5"/></svg>`
};

                
                this.STUN_SERVER = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
                
                const getElem = (id) => document.getElementById(id);
                this.UI = {
                    themeToggleBtn: getElem('theme-toggle-btn'), usersContainer: getElem('users-container'), toastContainer: getElem('toast-container'), statusContainer: getElem('status-container'),
                    callStatusInfo: getElem('call-status-info'), callerNameText: getElem('caller-name-txt'), callerStateText: getElem('caller-state-txt'),
                    callActionsContainer: getElem('call-actions-container'), retryCallBtn: getElem('retry-call-btn'), openChatBtn: getElem('open-chat-btn'),
                    closeWindowBtn: getElem('close-window-btn'), callFooter: getElem('call-footer-main'), callTimer: getElem('call-timer'),
                    micControl: getElem('mic-control'), micBtn: getElem('mic-toggle'), micOptionsBtn: getElem('mic-options'),
                    cameraControl: getElem('camera-control'), camBtn: getElem('camera-toggle'), camOptionsBtn: getElem('camera-options'),
                    screenShareBtn: getElem('screen-share-toggle'), acceptCallBtn: getElem('accept-call-btn'), rejectCallBtn: getElem('reject-call-btn'),
                    localPreviewContainer: getElem('local-preview-container'), localPreviewVideo: getElem('local-preview-video'),
                    localFullscreenBtn: getElem('local-fullscreen-btn'), dragHandle: getElem('drag-handle'), devicePopup: getElem('device-popup'),
                    deviceList: getElem('device-list'), micMeter: getElem('mic-meter'), micMeterFill: getElem('mic-meter-fill'),
                    connectionStatus: getElem('connection-status'), connectionPing: getElem('connection-ping'),
                    connectionText: getElem('connection-text'), connectionIcon: getElem('connection-icon'),
                    chatContainer: getElem('chat-container'), chatMessages: getElem('chat-messages'), chatInput: getElem('chat-input'), chatSendBtn: getElem('chat-send-btn'),
                    muteToast: getElem('mute-toast')
                };
                
                this.state = {
                    localStream: null, screenStream: null, screenSender: null, peerConnection: null, dataChannel: null, remoteUser: null,
                    myUserName: 'localUser', remoteCameraStream: null, remoteScreenStream: null, callState: 'IDLE',
                    pendingOffer: null, pendingCandidates: [], isAcceptingOffer: false, isMicOn: true, isCamOn: true, isRemoteMicOn: true, isRemoteCamOn: true, callTimerInterval: null, networkStatsInterval: null,
                    lastStatsReport: null,
                    selectedDevices: { camera: null, mic: null, speaker: null },
                    availableDevices: { cameras: [], mics: [], speakers: [] },
                    isNegotiating: false, 
                    localMicMeter: { id: null, context: null, source: null, analyser: null },
                    remoteMicMeter: { id: null, context: null, source: null, analyser: null },
                    localMutedWarningTimeout: null
                };
            }
            
            async start(initialData) {
                this.uiLogger.info("Uygulama başlatılıyor...", initialData);
                try {
                    this.state.remoteUser = JSON.parse(initialData.rUser);
                    this.state.myUserName = initialData.lUserName;
                    this.state.selectedDevices = { camera: initialData.camID || null, mic: initialData.micID || null, speaker: initialData.spkID || null };
                    
                    // GÜNCELLENDİ: Başlangıçta medya akışını oluştur, sonra UI'ı ayarla
                    await this.setupLocalMedia();
                    this.initializeEventListeners();
                    
                    this.updateUiForState(initialData.isIncoming ? 'INCOMING' : 'OUTGOING');
                    if (!initialData.isIncoming) {
                        await this.startOutgoingCall();
                    }
                } catch (error) { 
                    this.uiLogger.error("Uygulama başlatılırken kritik bir hata oluştu.", error);
                    this.showToast("Arama penceresi başlatılamadı.", "error"); 
                }
            }

            async flushPendingCandidates() {
                if (!this.state.peerConnection || !this.state.peerConnection.remoteDescription) return;
                while (this.state.pendingCandidates.length > 0) {
                    const cand = this.state.pendingCandidates.shift();
                    try {
                        await this.state.peerConnection.addIceCandidate(new RTCIceCandidate(cand));
                    } catch (err) {
                        this.rtcLogger.warn("Bekleyen ICE adayı eklenemedi", err);
                    }
                }
            }

            serializeSdp(desc) {
                if (!desc) return null;
                return { type: desc.type, sdp: desc.sdp };
            }

            serializeCandidate(cand) {
                if (!cand) return null;
                return {
                    candidate: cand.candidate,
                    sdpMid: cand.sdpMid,
                    sdpMLineIndex: cand.sdpMLineIndex,
                };
            }

            async acceptCall() {
                this.uiLogger.info("Kullanıcı 'Aramayı Kabul Et' butonuna tıkladı.");
                if (!this.state.pendingOffer) {
                    this.rtcLogger.info("Offer henüz ulaşmadı; gelir gelmez otomatik kabul edilecek.");
                    this.state.autoAcceptOnOffer = true;
                    this.updateUiForState('CONNECTING');
                    return;
                }
                this.state.autoAcceptOnOffer = false;
                this.updateUiForState('CONNECTING');
                this.state.isAcceptingOffer = true;
                try {
                    this.rtcLogger.info("Gelen 'offer' kabul ediliyor...");
                    await this.createPeerConnection(true);
                    if (!this.state.peerConnection) {
                        throw new Error("RTCPeerConnection oluşturulamadı (WebKitGTK WebRTC kapalı).");
                    }
                    await this.state.peerConnection.setRemoteDescription(new RTCSessionDescription(this.state.pendingOffer.offer));
                    await this.flushPendingCandidates();
                    const answer = await this.state.peerConnection.createAnswer();
                    await this.state.peerConnection.setLocalDescription(answer);
                    this.sendSignal({ type: 'answer', answer: this.serializeSdp(answer) });
                    this.rtcLogger.info("'Answer' oluşturuldu ve gönderildi.");
                    this.state.pendingOffer = null;
                } catch (error) { 
                    console.error("[Call:acceptCall] FAILED:", error?.name || "Error", error?.message || String(error), error?.stack || "");
                    this.rtcLogger.error("Arama kabul etme sürecinde hata oluştu", error);
                    this.showToast("Arama kabul edilirken hata oluştu.", "error");
                    this.hangUp(true); 
                } finally {
                    this.state.isAcceptingOffer = false;
                }
            }

            async handleIncomingOffer(signal, isRenegotiation = false) {
                this.rtcLogger.debug(`handleIncomingOffer çağrıldı. Yeniden anlaşma: ${isRenegotiation}`);
                try {
                    if (isRenegotiation) {
                        if (!this.state.peerConnection || this.state.peerConnection.signalingState !== 'stable') {
                            this.rtcLogger.warn("Signaling state 'stable' olmadığı için yeniden anlaşma 'offer'ı yoksayıldı.");
                            return;
                        }
                        await this.state.peerConnection.setRemoteDescription(new RTCSessionDescription(signal.offer));
                        const answer = await this.state.peerConnection.createAnswer();
                        await this.state.peerConnection.setLocalDescription(answer);
                        this.sendSignal({ type: 'answer', answer: this.serializeSdp(answer) });
                    } else {
                        this.state.pendingOffer = signal;
                        this.rtcLogger.info("Gelen 'offer' `pendingOffer` olarak başarıyla kaydedildi.");
                        if (this.state.autoAcceptOnOffer) {
                            this.state.autoAcceptOnOffer = false;
                            await this.acceptCall();
                        }
                    }
                } catch (e) { this.rtcLogger.error("'Offer' işlenemedi", e); }
            }

            initializeEventListeners() {
                this.uiLogger.debug("Olay dinleyicileri (event listeners) ayarlanıyor.");
                const setupListener = (element, event, handler) => element && element.addEventListener(event, handler);
                setupListener(this.UI.themeToggleBtn, 'click', window.toggleTheme);
                setupListener(this.UI.localFullscreenBtn, 'click', () => this.toggleFullscreen(this.UI.localPreviewContainer));
                setupListener(this.UI.micBtn, 'click', () => this.toggleMic());
                setupListener(this.UI.camBtn, 'click', () => this.toggleCamera());
                setupListener(this.UI.screenShareBtn, 'click', () => this.toggleScreenShare());
                setupListener(this.UI.acceptCallBtn, 'click', () => this.acceptCall());
                setupListener(this.UI.rejectCallBtn, 'click', () => this.hangUp(true));
                setupListener(this.UI.retryCallBtn, 'click', () => {
                    this.uiLogger.info("Kullanıcı 'Tekrar Ara' butonuna tıkladı.");
                    window.bridge.processCommand('retryCall', this.state.remoteUser.UID, '', '');
                });
                setupListener(this.UI.openChatBtn, 'click', () => {
                    this.uiLogger.info("Kullanıcı 'Sohbet' butonuna tıkladı.");
                    this.UI.chatContainer.classList.toggle('visible');
                    if(this.UI.chatContainer.classList.contains('visible')) this.UI.chatInput.focus();
                });
                setupListener(this.UI.closeWindowBtn, 'click', () => {
                    this.uiLogger.info("Kullanıcı 'Kapat' butonuna tıkladı.");
                    window.bridge.processCommand('hangUp', '', '', '');
                });
                
                const sendChatMessage = () => {
                    const message = this.UI.chatInput.value.trim();
                    if (message && this.state.dataChannel?.readyState === 'open') {
                        this.appendChatMessage(this.state.myUserName, message, true);
                        this.state.dataChannel.send(JSON.stringify({type: 'chat', content: message}));
                        this.UI.chatInput.value = '';
                    } else if(this.state.dataChannel?.readyState !== 'open') {
                        this.showToast("Mesaj gönderilemedi, bağlantı hazır değil.", "warning");
                    }
                };
                setupListener(this.UI.chatSendBtn, 'click', sendChatMessage);
                setupListener(this.UI.chatInput, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendChatMessage(); } });

                const setupPopup = (btn, type) => btn && btn.addEventListener('click', e => { 
                    e.stopPropagation(); 
                    this.uiLogger.debug(`${type} seçenekleri menüsü açılıyor/kapanıyor.`);
                    this.UI.devicePopup.classList.contains('visible') && btn.parentElement.classList.contains('open') ? this.hideDevicePopup() : this.updateAndShowDevicePopup(type, btn.parentElement); 
                });
                setupPopup(this.UI.micOptionsBtn, 'mic');
                setupPopup(this.UI.camOptionsBtn, 'cam');
                setupListener(document.body, 'click', () => this.hideDevicePopup());
                setupListener(this.UI.devicePopup, 'click', e => e.stopPropagation());
                setupListener(this.UI.deviceList, 'click', async (e) => {
                    const li = e.target.closest('li');
                    if (!li) return;
                    const { id, type } = li.dataset;
                    this.mediaLogger.info(`Kullanıcı yeni bir cihaz seçti. Tip: ${type}, ID: ${id}`);
                    if (this.state.selectedDevices[type] === id) { this.hideDevicePopup(); return; }
                    this.state.selectedDevices[type] = id;
                    this.hideDevicePopup();
                    const typeName = { camera: 'Kamera', mic: 'Mikrofon', speaker: 'Hoparlör'}[type];
                    this.showToast(`${typeName} başarıyla değiştirildi.`, 'success');
                    if (type === 'speaker') {
                        await this.attachSinkIdToAllMedia();
                        return;
                    }
                    if (type === 'mic') {
                        if(this.state.isMicOn) await this.toggleMic(); // Kapat
                        await this.toggleMic(); // Yeni cihazla aç
                    }
                     if (type === 'camera') {
                        if(this.state.isCamOn) await this.toggleCamera(); // Kapat
                        await this.toggleCamera(); // Yeni cihazla aç
                    }
                });
                this.makeDraggable(this.UI.localPreviewContainer, this.UI.dragHandle);
                this.UI.localPreviewContainer.style.right = '20px';
                this.UI.localPreviewContainer.style.bottom = '100px';
                const phoneEndRed = this.ICONS.phoneEnd.replace('currentColor', '#ef4444');
                const setupButton = (element, icon) => element && (element.innerHTML = icon);
                setupButton(this.UI.micBtn, this.ICONS.micOn);
                setupButton(this.UI.camBtn, this.ICONS.camOn);
                setupButton(this.UI.screenShareBtn, this.ICONS.screenShare);
                setupButton(this.UI.acceptCallBtn, this.ICONS.acceptCall);
                setupButton(this.UI.rejectCallBtn, phoneEndRed);
                setupButton(this.UI.retryCallBtn, this.ICONS.retry);
                setupButton(this.UI.openChatBtn, this.ICONS.sendMessage);
                setupButton(this.UI.closeWindowBtn, phoneEndRed);
                setupButton(this.UI.localFullscreenBtn, this.ICONS.fullscreen);
                setupButton(this.UI.chatSendBtn, this.ICONS.send);
            }

            sendSignal(data) {
                this.rtcLogger.info(`>>> sendSignal fonksiyonu çağrıldı. Gönderilen veri tipi: ${data.type}`);
                if (!this.state.remoteUser?.UID) {
                    this.rtcLogger.warn("Sinyal gönderilemedi: `remoteUser` ayarlanmamış.");
                    return;
                }
                const rtcJsonData = JSON.stringify(data);
                const targetUID = this.state.remoteUser.UID;
                this.rtcLogger.debug(`[JS -> C#] Sinyal gönderiliyor: Hedef=${targetUID}`, data);
                window.bridge.processCommand('sendRtcData', rtcJsonData, targetUID, '');
            }

            async handleSignal(jsonMessage) {
                try {
                    const signal = JSON.parse(jsonMessage);
                    this.rtcLogger.debug(`[C# -> JS] Sinyal alındı:`, signal);
                    if (signal.type === 'call-reject' || signal.type === 'call-end') {
                        this.rtcLogger.info(`'${signal.type}' sinyali alındı. Arama sonlandırılıyor.`);
                        this.hangUp(false, signal.type);
                        return;
                    }
                    if (!this.state.peerConnection && signal.type === 'offer') { 
                        this.rtcLogger.info("Bağlantı henüz yokken bir 'offer' alındı, beklemeye alınıyor.");
                        await this.handleIncomingOffer(signal); 
                        return; 
                    }
                    if (signal.type === 'candidate') {
                        if (signal.candidate) {
                            if (!this.state.peerConnection || !this.state.peerConnection.remoteDescription) {
                                this.state.pendingCandidates.push(signal.candidate);
                            } else {
                                await this.state.peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
                            }
                        }
                        return;
                    }
                    if (!this.state.peerConnection) {
                        this.rtcLogger.warn("Bağlantı yokken sinyal alındı, yoksayılıyor.", signal);
                        return;
                    }
                    switch (signal.type) {
                        case "offer": 
                            this.rtcLogger.info("Mevcut bağlantı için yeniden anlaşma (re-negotiation) 'offer'ı alındı.");
                            await this.handleIncomingOffer(signal, true); 
                            await this.flushPendingCandidates();
                            break;
                        case "answer": 
                            this.rtcLogger.info("'Answer' alındı, uzak bağlantı açıklaması ayarlanıyor.");
                            if(this.state.peerConnection.signalingState === 'have-local-offer') {
                                await this.state.peerConnection.setRemoteDescription(new RTCSessionDescription(signal.answer)); 
                                await this.flushPendingCandidates();
                            }
                            break;
                        case "media-state-update":
                            this.rtcLogger.info("Uzak kullanıcıdan medya durum güncellemesi alındı.", signal.state);
                            this.state.isRemoteMicOn = signal.state.isMicOn;
                            this.state.isRemoteCamOn = signal.state.isCamOn;
                            this.updateRemoteUserUI();
                            break;
                        case "call-reject": 
                        case "call-end": 
                            this.rtcLogger.info(`'${signal.type}' sinyali alındı. Arama sonlandırılıyor.`);
                            this.hangUp(false, signal.type); 
                            break;
                    }
                } catch (error) {
                    console.error("[Call:handleSignal] FAILED:", error?.name || "Error", error?.message || String(error), error?.stack || "");
                    this.rtcLogger.error("Sinyal işlenirken hata.", error);
                }
            }

            async createPeerConnection(isAnswering = false) {
                if (this.state.peerConnection) {
                    this.rtcLogger.warn("Mevcut bir `peerConnection` varken yenisi oluşturulmaya çalışıldı.");
                    return;
                }
                const PeerConn = window.RTCPeerConnection || window.webkitRTCPeerConnection;
                if (typeof PeerConn === 'undefined') {
                    this.rtcLogger.error("RTCPeerConnection bu WebKitGTK oturumunda etkin değil.");
                    if (this.showToast) this.showToast("WebRTC (RTCPeerConnection) bu WebKitGTK sürümünde etkin değil.", "error");
                    return;
                }
                this.rtcLogger.info("Yeni RTCPeerConnection oluşturuluyor.");
                this.state.peerConnection = new PeerConn(this.STUN_SERVER);
                
                this.setupDataChannel(isAnswering);

                this.state.peerConnection.onicecandidate = e => {
                    if (e.candidate) {
                        this.rtcLogger.debug("Yeni ICE adayı oluşturuldu, gönderiliyor.");
                        this.sendSignal({ type: 'candidate', candidate: this.serializeCandidate(e.candidate) });
                    }
                };
                this.state.peerConnection.ontrack = e => {
                    const stream = e.streams[0];
                    this.rtcLogger.info("Uzak taraftan yeni bir 'track' alındı.", stream);
                    
                    if(e.track.kind === 'audio') {
                        this.startMicMeter(stream, 'remote');
                    }
                    
                    const isScreen = stream.getVideoTracks().length > 0 && (!this.state.remoteCameraStream || this.state.remoteCameraStream.id !== stream.id);
                    if (isScreen) {
                        this.rtcLogger.info("Gelen 'track' bir ekran paylaşımı olarak tanımlandı.");
                        this.state.remoteScreenStream = stream;
                        this.createVideoCard(stream, `${this.state.remoteUser.UserName}'ın Ekranı`, true);
                        e.track.onended = () => { 
                            this.uiLogger.info("Ekran paylaşımı sonlandırıldı.");
                            document.getElementById(`video-card-${stream.id}`)?.remove(); 
                            this.state.remoteScreenStream = null; 
                            this.updateRemoteUserUI();
                        };
                    } else if (!isScreen) {
                        this.rtcLogger.info("Gelen 'track' bir kamera olarak tanımlandı.");
                        this.state.remoteCameraStream = stream;
                        this.createVideoCard(stream, this.state.remoteUser.UserName, false);
                    }
                    this.attachSinkIdToAllMedia();
                    this.updateRemoteUserUI();
                };
                this.state.peerConnection.onnegotiationneeded = async () => {
                    this.rtcLogger.info("`onnegotiationneeded` tetiklendi.");
                    if (this.state.isAcceptingOffer || this.state.isNegotiating || this.state.peerConnection.signalingState !== 'stable') {
                        this.rtcLogger.warn("Yeniden anlaşma (re-negotiation) talebi, mevcut durum nedeniyle yoksayıldı.", {isNegotiating: this.state.isNegotiating, signalingState: this.state.peerConnection.signalingState});
                        return;
                    }
                    try {
                        this.state.isNegotiating = true;
                        this.rtcLogger.info("Yeni 'offer' oluşturuluyor...");
                        const offer = await this.state.peerConnection.createOffer();
                        await this.state.peerConnection.setLocalDescription(offer);
                        this.sendSignal({ type: 'offer', offer: this.serializeSdp(offer) });
                    } catch (err) { 
                        this.rtcLogger.error("Yeniden anlaşma başarısız oldu", err); 
                    } finally { 
                        this.state.isNegotiating = false; 
                    }
                };

                this.state.peerConnection.onconnectionstatechange = () => {
                    const state = this.state.peerConnection.connectionState;
                    this.rtcLogger.info(`Bağlantı durumu değişti: ${state}`);
                    switch (state) {
                        case "connected":
                            if(this.state.callState !== 'ACTIVE') this.updateUiForState('ACTIVE');
                            this.showToast("Bağlantı kuruldu.", "success");
                            break;
                        case "disconnected":
                            this.showToast("Bağlantı geçici olarak koptu, yeniden bağlanmaya çalışılıyor...", "warning");
                            break;
                        case "failed":
                            this.showToast("Bağlantı kurulamadı.", "error");
                            this.hangUp(true);
                            break;
                        case "closed":
                            this.rtcLogger.info("Bağlantı kapatıldı.");
                            break;
                    }
                };

                if (this.state.localStream) { 
                    this.state.localStream.getTracks().forEach(track => this.state.peerConnection.addTrack(track, this.state.localStream)); 
                    this.rtcLogger.debug("Yerel 'track'ler `peerConnection`'a eklendi.");
                }
            }
            
            setupDataChannel(isAnswering = false) {
                this.state.peerConnection.ondatachannel = (event) => {
                    this.rtcLogger.info("Uzak taraftan bir data channel alındı.");
                    this.state.dataChannel = event.channel;
                    this.configureDataChannel();
                };
                if (!isAnswering && this.state.callState === 'OUTGOING' && !this.state.dataChannel) {
                     this.rtcLogger.info("Data channel oluşturuluyor.");
                    this.state.dataChannel = this.state.peerConnection.createDataChannel('chat');
                    this.configureDataChannel();
                }
            }

            configureDataChannel() {
                if (!this.state.dataChannel) return;
                this.state.dataChannel.onopen = () => {
                    this.rtcLogger.info("Data channel açıldı.");
                    this.UI.chatInput.disabled = false;
                    this.UI.chatSendBtn.disabled = false;
                };
                this.state.dataChannel.onclose = () => {
                    this.rtcLogger.info("Data channel kapandı.");
                     this.UI.chatInput.disabled = true;
                    this.UI.chatSendBtn.disabled = true;
                };
                this.state.dataChannel.onmessage = (event) => {
                    const data = JSON.parse(event.data);
                    this.rtcLogger.debug("Data channel üzerinden mesaj alındı:", data);
                    if (data.type === 'chat') {
                        this.appendChatMessage(this.state.remoteUser.UserName, data.content, false);
                    }
                };
            }

            appendChatMessage(sender, message, isLocal) {
                const msgElement = document.createElement('div');
                msgElement.classList.add('chat-message', isLocal ? 'local' : 'remote');
                msgElement.innerHTML = `<strong>${isLocal ? 'Siz' : sender}:</strong><p>${message}</p>`;
                this.UI.chatMessages.appendChild(msgElement);
                this.UI.chatMessages.scrollTop = this.UI.chatMessages.scrollHeight;
            }

            async startOutgoingCall() {
                this.rtcLogger.info("Giden arama başlatılıyor.");
                try {
                    await this.createPeerConnection();
                } catch (error) { 
                    this.rtcLogger.error("Giden arama başlatılamadı.", error);
                    this.showToast("Arama başlatılamadı. İzinleri kontrol edin.", "error"); 
                    this.hangUp(true); 
                }
            }

            hangUp(isInitiator = false, reason = 'call-end') {
                this.rtcLogger.info(`Arama sonlandırılıyor. Başlatan: ${isInitiator ? 'Bu Kullanıcı' : 'Uzak Kullanıcı'}, Sebep: ${reason}`);
                const currentState = this.state.callState;
                if (currentState.includes('ENDED') || currentState.includes('REJECTED')) {
                    this.rtcLogger.warn("Arama zaten sonlanmış durumda, tekrar sonlandırma işlemi yoksayıldı.");
                    return;
                }
                if (isInitiator && this.state.callState !== 'IDLE') {
                    const signalType = (currentState === 'INCOMING' || currentState === 'OUTGOING' || currentState === 'CONNECTING') ? 'call-reject' : 'call-end';
                    this.sendSignal({ type: signalType });
                    this.updateUiForState('ENDED');
                    setTimeout(() => {
                        this.uiLogger.info("Pencereyi kapatmak için C#'a komut gönderiliyor.");
                        window.bridge.processCommand('hangUp', '', '', '');
                    }, 500);
                } else {
                    this.updateUiForState(reason === 'call-reject' ? 'REJECTED_BY_REMOTE' : 'ENDED_BY_REMOTE');
                }
                this.rtcLogger.info("Tüm medya akışları ve bağlantı temizleniyor.");
                [this.state.localStream, this.state.screenStream].forEach(s => s?.getTracks().forEach(t => t.stop()));
                this.state.dataChannel?.close();
                this.state.peerConnection?.close();
                this.state.peerConnection = null;
                this.state.dataChannel = null;
                if (this.state.callTimerInterval) clearInterval(this.state.callTimerInterval);
                if (this.state.networkStatsInterval) clearInterval(this.state.networkStatsInterval);
                this.state.callTimerInterval = null;
                this.state.networkStatsInterval = null;
                this.stopMicMeter('local');
                this.stopMicMeter('remote');
            }

            async setupLocalMedia() {
                this.mediaLogger.info("Yerel medya akışı için hazırlık yapılıyor.");
                // Mevcut stream'i temizle, eğer varsa
                if (this.state.localStream) {
                    this.state.localStream.getTracks().forEach(t => t.stop());
                }
                this.state.localStream = new MediaStream();

                // Başlangıçta varsayılan olarak kapalıymış gibi davran, sonra durumu toggle ile düzelt
                const initialMicState = this.state.isMicOn;
                const initialCamState = this.state.isCamOn;
                this.state.isMicOn = false;
                this.state.isCamOn = false;

                if(initialMicState) await this.toggleMic();
                if(initialCamState) await this.toggleCamera();
            }
            
            sendMediaStateUpdate() {
                this.sendSignal({
                    type: 'media-state-update',
                    state: {
                        isMicOn: this.state.isMicOn,
                        isCamOn: this.state.isCamOn
                    }
                });
            }

            async toggleMic() {
                const isTurningOn = !this.state.isMicOn;
                this.mediaLogger.info(`Mikrofon ${isTurningOn ? 'açılıyor' : 'kapatılıyor'}...`);
                
                const sender = this.state.peerConnection?.getSenders().find(s => s.track?.kind === 'audio');
                
                if (isTurningOn) {
                    try {
                        const audioConstraints = this.state.selectedDevices.mic ? { deviceId: { exact: this.state.selectedDevices.mic } } : true;
                        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
                        const newTrack = stream.getAudioTracks()[0];
                        
                        const oldTrack = this.state.localStream?.getAudioTracks()[0];
                        if (oldTrack) {
                            oldTrack.stop();
                            this.state.localStream.removeTrack(oldTrack);
                        }
                        
                        this.state.localStream.addTrack(newTrack);
                        if (sender) await sender.replaceTrack(newTrack);
                        this.startMicMeter(this.state.localStream, 'local');
                        this.state.isMicOn = true;
                    } catch (err) {
                        this.mediaLogger.error("Mikrofon açılamadı", err);
                        this.showToast("Mikrofon açılamadı", "error");
                    }
                } else {
                    const track = this.state.localStream?.getAudioTracks()[0];
                    if (track) {
                        track.stop();
                        this.state.localStream.removeTrack(track);
                        if (sender) await sender.replaceTrack(null);
                    }
                    this.stopMicMeter('local');
                    this.state.isMicOn = false;
                }
                
                this.UI.micControl.classList.toggle('muted', !this.state.isMicOn);
                this.UI.micBtn.innerHTML = this.state.isMicOn ? this.ICONS.micOn : this.ICONS.micOff;
                this.UI.micBtn.setAttribute('aria-pressed', this.state.isMicOn);
                if(this.state.peerConnection) this.sendMediaStateUpdate();
            }

            async toggleCamera() {
                const isTurningOn = !this.state.isCamOn;
                this.mediaLogger.info(`Kamera ${isTurningOn ? 'açılıyor' : 'kapatılıyor'}...`);

                const sender = this.state.peerConnection?.getSenders().find(s => s.track?.kind === 'video');

                if (isTurningOn) {
                    try {
                        const videoConstraints = this.state.selectedDevices.camera ? { deviceId: { exact: this.state.selectedDevices.camera } } : true;
                        const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints });
                        const newTrack = stream.getVideoTracks()[0];
                        
                        const oldTrack = this.state.localStream?.getVideoTracks()[0];
                        if (oldTrack) {
                            oldTrack.stop();
                            this.state.localStream.removeTrack(oldTrack);
                        }

                        this.state.localStream.addTrack(newTrack);
                        if (sender) await sender.replaceTrack(newTrack);
                        this.state.isCamOn = true;
                    } catch (err) {
                        this.mediaLogger.error("Kamera açılamadı", err);
                        this.showToast("Kamera açılamadı", "error");
                    }
                } else {
                    const track = this.state.localStream?.getVideoTracks()[0];
                    if (track) {
                        track.stop();
                        this.state.localStream.removeTrack(track);
                        if (sender) await sender.replaceTrack(null);
                    }
                    this.state.isCamOn = false;
                }
                
                this.updateLocalPreview(this.state.isCamOn);
                this.UI.cameraControl.classList.toggle('off', !this.state.isCamOn);
                this.UI.camBtn.innerHTML = this.state.isCamOn ? this.ICONS.camOn : this.ICONS.camOff;
                this.UI.camBtn.setAttribute('aria-pressed', this.state.isCamOn);
                if(this.state.peerConnection) this.sendMediaStateUpdate();
            }

            async toggleScreenShare() {
                const isSharing = !!this.state.screenStream;
                this.mediaLogger.info(`Ekran paylaşımı değiştiriliyor. Mevcut durum: ${isSharing ? 'Paylaşılıyor' : 'Paylaşılmıyor'}`);
                if (isSharing) {
                    this.state.screenStream.getTracks().forEach(track => track.stop());
                    return;
                }
                try {
                    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { cursor: "always" }, audio: false });
                    this.state.screenStream = stream;
                    const videoTrack = stream.getVideoTracks()[0];
                    if(videoTrack){
                        if (this.state.screenSender) {
                            this.state.screenSender.replaceTrack(videoTrack);
                        } else {
                            this.state.screenSender = this.state.peerConnection.addTrack(videoTrack, stream);
                        }
                        this.UI.screenShareBtn.classList.add('active');
                        this.UI.screenShareBtn.setAttribute('aria-pressed', true);
                        videoTrack.onended = () => {
                            this.mediaLogger.info("Ekran paylaşımı kullanıcı tarafından sonlandırıldı.");
                            if(this.state.screenSender) {
                                this.state.peerConnection?.removeTrack(this.state.screenSender);
                            }
                            this.state.screenSender = null; 
                            this.state.screenStream = null;
                            this.UI.screenShareBtn.classList.remove('active');
                            this.UI.screenShareBtn.setAttribute('aria-pressed', false);
                        };
                    }
                } catch (err) { 
                    console.error("[Call:toggleScreenShare] FAILED:", err?.name, err?.message);
                    this.mediaLogger.error("Ekran paylaşımı başlatılamadı.", err); 
                    this.showToast(`Ekran paylaşımı başlatılamadı: ${err?.name || ''} ${err?.message || err}`, "error");
                    this.UI.screenShareBtn.classList.remove('active');
                    this.UI.screenShareBtn.setAttribute('aria-pressed', false);
                }
            }

            updateUiForState(newState) {
                if (this.state.callState === newState) return; 
                this.state.callState = newState;
                this.uiLogger.info(`UI durumu güncellendi: ${newState}`);
                
                document.body.className = '';
                document.body.classList.add(`state-${newState.toLowerCase()}`);

                const allElements = {
                    status: this.UI.statusContainer, users: this.UI.usersContainer, footer: this.UI.callFooter,
                    localPreview: this.UI.localPreviewContainer, postCallActions: this.UI.callActionsContainer,
                    acceptBtn: this.UI.acceptCallBtn, timer: this.UI.callTimer, connection: this.UI.connectionStatus,
                    screenShare: this.UI.screenShareBtn, chat: this.UI.chatContainer
                };
                const visibilityConfig = {
                    'IDLE': [], 'INCOMING': ['status', 'footer', 'acceptBtn'], 'CONNECTING': ['status', 'footer', 'localPreview'],
                    'OUTGOING': ['status', 'footer', 'localPreview'], 'ACTIVE': ['users', 'footer', 'localPreview', 'timer', 'connection', 'screenShare'],
                    'ENDED_BASE': ['status']
                };
                visibilityConfig.ENDED = visibilityConfig.ENDED_BASE;
                visibilityConfig.REJECTED_BY_REMOTE = visibilityConfig.ENDED_BASE;
                visibilityConfig.ENDED_BY_REMOTE = visibilityConfig.ENDED_BASE;
                
                Object.values(allElements).forEach(el => el && (el.style.display = 'none'));
                this.UI.chatContainer.classList.remove('visible');

                const toShow = visibilityConfig[newState] || [];
                toShow.forEach(key => {
                    const el = allElements[key];
                    if (el) { el.style.display = 'flex'; }
                });

                switch (newState) {
                    case 'INCOMING':
                        this.UI.callerNameText.textContent = this.state.remoteUser?.UserName || "Bilinmeyen Arayan";
                        this.UI.callerStateText.textContent = "Gelen Arama...";
                        break;
                    case 'CONNECTING':
                    case 'OUTGOING':
                        this.UI.callerNameText.textContent = this.state.remoteUser?.UserName || "Bilinmeyen";
                        this.UI.callerStateText.textContent = newState === 'CONNECTING' ? "Bağlanılıyor..." : "Aranıyor...";
                        break;
                    case 'ACTIVE':
                        if (this.state.callTimerInterval === null) this.startCallTimer();
                        if (this.state.networkStatsInterval === null) this.monitorConnectionStats();
                        this.updateRemoteUserUI();
                        break;
                    case 'ENDED':
                    case 'REJECTED_BY_REMOTE':
                    case 'ENDED_BY_REMOTE':
                        if (this.UI.callActionsContainer) this.UI.callActionsContainer.style.display = 'flex';
                        this.UI.localPreviewContainer.style.display = 'none';
                        this.UI.callerNameText.textContent = this.state.remoteUser?.UserName;
                        this.UI.callerStateText.textContent = newState.includes('REJECTED') ? "Arama reddedildi" : "Arama sonlandı";
                        if (this.state.callTimerInterval) clearInterval(this.state.callTimerInterval);
                        if (this.state.networkStatsInterval) clearInterval(this.state.networkStatsInterval);
                        break;
                }
            }
            
            toggleFullscreen(element) {
                this.uiLogger.info(`Tam ekran modu değiştiriliyor: ${document.fullscreenElement ? 'Çıkılıyor' : 'Giriliyor'}`);
                if (!document.fullscreenElement) {
                    element.requestFullscreen().catch(err => this.uiLogger.error("Tam ekran yapılamadı:", err));
                } else { document.exitFullscreen(); }
            }

            createVideoCard(stream, name, isScreen = false) {
                this.uiLogger.debug(`Video kartı oluşturuluyor: ${name}`);
                const cardId = `video-card-${stream.id}`;
                if (document.getElementById(cardId)) return;
                const card = document.createElement('div');
                card.className = `video-card ${isScreen ? 'screen-share-card' : ''}`;
                card.id = cardId;
                card.ondblclick = () => this.toggleFullscreen(card);
                const video = document.createElement('video');
                video.srcObject = stream;
                video.autoplay = true;
                video.playsInline = true;

                const cardHTML = `
                    <div class="video-status-overlay">
                        <div class="status-icon mic-status" data-status="on" title="Mikrofon Açık">${this.ICONS.micOn}</div>
                        <div class="status-icon cam-status" data-status="on" title="Kamera Açık">${this.ICONS.camOn}</div>
                    </div>
                    <div class="video-overlay">
                        <div class="video-name-tag">${name}</div>
                        <button class="call-action-button fullscreen-btn" title="Tam Ekran">${this.ICONS.fullscreen}</button>
                    </div>
                `;
                card.innerHTML = cardHTML;
                card.insertBefore(video, card.firstChild);
                card.querySelector('.fullscreen-btn').onclick = () => this.toggleFullscreen(card);
                
                const container = this.UI.usersContainer;
                if(isScreen && container.firstChild) {
                    container.insertBefore(card, container.firstChild);
                } else {
                    container.appendChild(card);
                }

                video.play().catch(e => this.uiLogger.warn("Video auto-play engellendi:", e.message));
                return card;
            }
            
            updateRemoteUserUI() {
                this.UI.usersContainer.innerHTML = ''; 

                if (this.state.isRemoteCamOn && this.state.remoteCameraStream) {
                    this.createVideoCard(this.state.remoteCameraStream, this.state.remoteUser.UserName, false);
                } else {
                    this.UI.usersContainer.innerHTML += this.createProfileCardHTML(this.state.remoteUser?.UserName || 'Uzak Kullanıcı', this.state.isRemoteMicOn);
                }
                
                if (this.state.remoteScreenStream) {
                    this.createVideoCard(this.state.remoteScreenStream, `${this.state.remoteUser.UserName}'ın Ekranı`, true);
                }
                
                document.querySelectorAll('.video-card').forEach(card => {
                    const micStatus = card.querySelector('.mic-status');
                    const camStatus = card.querySelector('.cam-status');
                    if (micStatus) {
                        micStatus.innerHTML = this.state.isRemoteMicOn ? this.ICONS.micOn : this.ICONS.micOff;
                        micStatus.setAttribute('data-status', this.state.isRemoteMicOn ? 'on' : 'off');
                        micStatus.title = this.state.isRemoteMicOn ? "Mikrofon Açık" : "Mikrofon Kapalı";
                    }
                    if (camStatus) {
                        camStatus.innerHTML = this.state.isRemoteCamOn ? this.ICONS.camOn : this.ICONS.camOff;
                        camStatus.setAttribute('data-status', this.state.isRemoteCamOn ? 'on' : 'off');
                        camStatus.title = this.state.isRemoteCamOn ? "Kamera Açık" : "Kamera Kapalı";
                    }
                });
            }

            createProfileCardHTML(name, isMicOn) {
                const micIcon = isMicOn ? this.ICONS.micOn : this.ICONS.micOff;
                const micText = isMicOn ? "" : "<p>Mikrofonu kapalı</p>";
                return `<div class="user-default-card"><div class="gradient-icon"></div><h3>${name}</h3><p>Kamera kapalı</p><div class="remote-mic-status">${micIcon} ${micText}</div></div>`;
            }

            updateLocalPreview(isAvailable) {
                this.uiLogger.debug(`Yerel önizleme güncelleniyor. Kamera mevcut: ${isAvailable}`);
                if (isAvailable && this.state.localStream?.getVideoTracks().length > 0) {
                    this.UI.localPreviewVideo.srcObject = this.state.localStream;
                    this.UI.localPreviewContainer.classList.remove('camera-off');
                } else {
                    this.UI.localPreviewVideo.srcObject = null;
                    this.UI.localPreviewContainer.classList.add('camera-off');
                }
            }

            startCallTimer() {
                this.uiLogger.info("Arama sayacı başlatıldı.");
                let s = 0;
                this.UI.callTimer.textContent = '00:00';
                this.state.callTimerInterval = setInterval(() => {
                    s++;
                    const m = String(Math.floor(s / 60)).padStart(2, '0');
                    const sec = String(s % 60).padStart(2, '0');
                    this.UI.callTimer.textContent = `${m}:${sec}`;
                }, 1000);
            }

            monitorConnectionStats() {
                this.rtcLogger.info("Bağlantı kalitesi takibi başlatıldı.");
                this.state.networkStatsInterval = setInterval(async () => {
                    if (!this.state.peerConnection || this.state.callState !== 'ACTIVE') {
                        clearInterval(this.state.networkStatsInterval);
                        this.state.networkStatsInterval = null;
                        return;
                    }
                    try {
                        const stats = await this.state.peerConnection.getStats(null);
                        let selectedPair;
                        let packetsLost = 0;
                        
                        stats.forEach(report => {
                            if (report.type === 'transport' && report.selectedCandidatePairId) {
                                selectedPair = stats.get(report.selectedCandidatePairId);
                            }
                            if (report.type === 'inbound-rtp' && report.kind === 'video') {
                                const nowPacketsLost = report.packetsLost || 0;
                                packetsLost = nowPacketsLost - (this.state.lastStatsReport?.packetsLost || 0);
                                this.state.lastStatsReport = { packetsLost: nowPacketsLost };
                            }
                        });
                        
                        if (selectedPair && selectedPair.currentRoundTripTime !== undefined) {
                            const ping = Math.round(selectedPair.currentRoundTripTime * 1000);
                            let quality = { level: 'good', text: 'İyi' };
                            
                            if (ping > 300 || packetsLost > 5) {
                                quality = { level: 'bad', text: 'Kötü' };
                            } else if (ping > 150 || packetsLost > 2) {
                                quality = { level: 'poor', text: 'Zayıf' };
                            }
                            
                            this.UI.connectionPing.textContent = `${ping} ms`;
                            this.UI.connectionText.textContent = quality.text;
                            this.UI.connectionIcon.innerHTML = this.ICONS[`network${quality.level.charAt(0).toUpperCase() + quality.level.slice(1)}`];
                            this.UI.connectionStatus.className = `connection-status ${quality.level}`;
                            this.UI.connectionStatus.title = `Gecikme: ${ping}ms\n2sn'deki Paket Kaybı: ${packetsLost}`;
                        }
                    } catch(err) {
                        this.rtcLogger.warn("RTC istatistikleri alınamadı.", err);
                    }
                }, 2000);
            }

            showToast(message, type = 'info', duration = 4000) {
                const toast = document.createElement('div');
                toast.className = `toast ${type}`;
                toast.textContent = message;
                this.UI.toastContainer.appendChild(toast);
                setTimeout(() => {
                    toast.style.animation = 'toast-out 0.5s ease forwards';
                    toast.addEventListener('animationend', () => toast.remove());
                }, duration);
            }

            async getMediaDevices() {
                this.mediaLogger.info("Medya cihazları listeleniyor...");
                try {
                    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
                        throw new Error("enumerateDevices() not supported.");
                    }
                    // İzin almak için önce getUserMedia'yı boş bir şekilde çağırmak gerekebilir.
                    const stream = await navigator.mediaDevices.getUserMedia({audio:true, video:true});
                    stream.getTracks().forEach(track => track.stop()); // Aldıktan sonra hemen kapat
                    
                    const devices = await navigator.mediaDevices.enumerateDevices();
                    this.state.availableDevices = { mics: [], cameras: [], speakers: [] };
                    let counters = { audioinput: 0, videoinput: 0, audiooutput: 0 };
                    devices.forEach(d => {
                        if (d.deviceId === 'default' || d.deviceId === 'communications') return;
                        const label = d.label || `${d.kind.replace('input',' Cihazı').replace('output',' Cihazı')} ${++counters[d.kind]}`;
                        const device = { deviceId: d.deviceId, label: label, kind: d.kind };
                        if (d.kind === 'audioinput') this.state.availableDevices.mics.push(device);
                        else if (d.kind === 'videoinput') this.state.availableDevices.cameras.push(device);
                        else if (d.kind === 'audiooutput') this.state.availableDevices.speakers.push(device);
                    });
                    this.mediaLogger.debug("Bulunan cihazlar:", this.state.availableDevices);
                } catch (e) { this.mediaLogger.error("Cihazlar listelenemedi veya izin alınamadı.", e); }
            }
            
            startMicMeter(stream, type = 'local') {
                const meterState = this.state[`${type}MicMeter`];
                if (meterState.id || !stream || stream.getAudioTracks().length === 0) return;
                
                meterState.context = new (window.AudioContext || window.webkitAudioContext)();
                meterState.analyser = meterState.context.createAnalyser();
                meterState.analyser.fftSize = 512;
                meterState.analyser.smoothingTimeConstant = 0.5;
                meterState.source = meterState.context.createMediaStreamSource(stream);
                meterState.source.connect(meterState.analyser);
                const dataArray = new Uint8Array(meterState.analyser.frequencyBinCount);

                const draw = () => {
                    if (!meterState.analyser) return;
                    meterState.analyser.getByteFrequencyData(dataArray);
                    let sum = dataArray.reduce((acc, val) => acc + val * val, 0);
                    const volume = Math.sqrt(sum / dataArray.length);
                    const normalizedVolume = Math.min(100, (volume / 140) * 100);

                    if (type === 'local') {
                        this.UI.micMeterFill.style.width = `${normalizedVolume}%`;
                        if (!this.state.isMicOn && normalizedVolume > 15) {
                            if (!this.state.localMutedWarningTimeout) {
                                this.UI.muteToast.classList.add('visible');
                                this.state.localMutedWarningTimeout = setTimeout(() => {
                                    this.UI.muteToast.classList.remove('visible');
                                    this.state.localMutedWarningTimeout = null;
                                }, 3000);
                            }
                        }
                    } else if (type === 'remote') {
                        const videoCard = document.querySelector(`.video-card:not(.screen-share-card)`);
                        if (videoCard) {
                            videoCard.classList.toggle('is-speaking', normalizedVolume > 10);
                        }
                    }
                    meterState.id = requestAnimationFrame(draw);
                };
                draw();
            }

            stopMicMeter(type = 'local') {
                const meterState = this.state[`${type}MicMeter`];
                if (!meterState.id) return;
                cancelAnimationFrame(meterState.id);
                meterState.id = null;
                meterState.source?.disconnect();
                meterState.analyser?.disconnect();
                meterState.context?.close().catch(()=>{});
                meterState.analyser = null;
                if(type === 'local' && this.UI.micMeterFill) this.UI.micMeterFill.style.width = '0%';
            }

            async updateAndShowDevicePopup(type, targetButton) {
                this.uiLogger.debug(`Cihaz seçim menüsü (${type}) için veriler hazırlanıyor.`);
                await this.getMediaDevices();
                this.UI.deviceList.innerHTML = '';
                const createLi = (d, dt) => `<li role="menuitemradio" aria-checked="${d.deviceId === this.state.selectedDevices[dt]}" data-id="${d.deviceId}" data-type="${dt}" class="${d.deviceId === this.state.selectedDevices[dt] ? 'selected' : ''}">${d.label}</li>`;
                let content = '';
                if (type === 'cam') {
                    content = this.state.availableDevices.cameras.map(d => createLi(d, 'camera')).join('');
                    this.UI.micMeter.style.display = 'none';
                } else if (type === 'mic') {
                    content += '<h3>Mikrofon</h3>' + this.state.availableDevices.mics.map(d => createLi(d, 'mic')).join('');
                    if (this.state.availableDevices.mics.length && this.state.availableDevices.speakers.length) content += '<hr>';
                    content += '<h3>Hoparlör</h3>' + this.state.availableDevices.speakers.map(d => createLi(d, 'speaker')).join('');
                    this.UI.micMeter.style.display = 'block';
                    if(this.state.isMicOn) this.startMicMeter(this.state.localStream, 'local');
                }
                this.UI.deviceList.innerHTML = content;
                const rect = targetButton.getBoundingClientRect();
                this.UI.devicePopup.style.bottom = `${window.innerHeight - rect.top + 10}px`;
                this.UI.devicePopup.style.left = `${rect.left + rect.width / 2 - this.UI.devicePopup.offsetWidth / 2}px`;
                this.UI.devicePopup.classList.add('visible');
                targetButton.parentElement.classList.add('open');
            }

            hideDevicePopup() {
                if(this.UI.devicePopup.classList.contains('visible')) {
                    this.uiLogger.debug("Cihaz seçim menüsü kapatılıyor.");
                    this.stopMicMeter('local');
                    this.UI.devicePopup.classList.remove('visible');
                    this.UI.micControl.classList.remove('open');
                    this.UI.cameraControl.classList.remove('open');
                }
            }

            async attachSinkIdToAllMedia() {
                this.mediaLogger.info(`Ses çıkış cihazı ayarlanıyor: ${this.state.selectedDevices.speaker}`);
                if (typeof HTMLMediaElement.prototype.setSinkId !== 'function' || !this.state.selectedDevices.speaker) {
                    this.mediaLogger.warn("`setSinkId` desteklenmiyor veya hoparlör seçilmemiş.");
                    return;
                }
                try {
                    const videoElements = document.querySelectorAll('.users-container video');
                    for (const video of videoElements) {
                        if (video.sinkId !== this.state.selectedDevices.speaker) {
                            await video.setSinkId(this.state.selectedDevices.speaker);
                        }
                    }
                } catch (error) { this.mediaLogger.error("Ses çıkışı ayarlanamadı:", error); }
            }

            makeDraggable(container, handle) {
                let dragState = {};
                const onMouseDown = (e) => {
                    e.preventDefault();
                    container.classList.remove('is-snapping');
                    dragState = { isDragging: true, initialX: e.clientX, initialY: e.clientY, offsetX: container.offsetLeft, offsetY: container.offsetTop };
                    document.body.classList.add('is-dragging');
                };
                const onMouseMove = (e) => {
                    if (!dragState.isDragging) return;
                    const dx = e.clientX - dragState.initialX;
                    const dy = e.clientY - dragState.initialY;
                    let newLeft = dragState.offsetX + dx;
                    let newTop = dragState.offsetY + dy;
                    newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - container.offsetWidth));
                    newTop = Math.max(0, Math.min(newTop, window.innerHeight - container.offsetHeight));
                    container.style.left = `${newLeft}px`;
                    container.style.top = `${newTop}px`;
                    container.style.right = 'auto';
                    container.style.bottom = 'auto';
                };
                const onMouseUp = () => {
                    if (!dragState.isDragging) return;
                    dragState.isDragging = false;
                    document.body.classList.remove('is-dragging');
                    container.classList.add('is-snapping');
                    setTimeout(() => container.classList.remove('is-snapping'), 400);
                    const rect = container.getBoundingClientRect();
                    const snapMargin = 20;
                    const footerHeight = this.UI.callFooter.offsetHeight + 30;
                    container.style.top = (rect.top + rect.height / 2 < window.innerHeight / 2) ? `${snapMargin}px` : 'auto';
                    container.style.bottom = (container.style.top === 'auto') ? `${footerHeight}px` : 'auto';
                    container.style.left = (rect.left + rect.width / 2 < window.innerWidth / 2) ? `${snapMargin}px` : 'auto';
                    container.style.right = (container.style.left === 'auto') ? `${snapMargin}px` : 'auto';
                };
                handle.addEventListener('mousedown', onMouseDown);
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
            }
        }
        
        App.main = new CallApp();
        App.isReady = true;

        if (App.initialCallData) {
            App.main.start(App.initialCallData);
        }

        if(App.signalQueue.length > 0) {
            App.main.rtcLogger.info(`Kuyrukta bekleyen ${App.signalQueue.length} sinyal işleniyor.`);
            App.signalQueue.forEach(signal => App.main.handleSignal(signal));
            App.signalQueue = [];
        }
        
        App.main.uiLogger.info("Uygulama ve C# köprüsü başarıyla yüklendi.");
    });
});