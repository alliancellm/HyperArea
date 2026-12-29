"use strict";

class RemoteDesktop {
    constructor(container, tabId) {
        this.container = container;
        this.tabId = tabId;
        this.peerConnection = null;
        this.pendingCandidates = [];
        this.iceServers = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
        
        this.initDOMElements();
        this.setupEventListeners();
        this.initializeApp();
    }

    // --- C# İLE İLETİŞİM ---
    callCSharp(action, data) {
        // C# tarafına çağrı yapmak için global bir fonksiyon olduğunu varsayıyoruz.
        if (window.callCSharp) {
            window.callCSharp(this.tabId, action, data);
        } else {
            console.error("callCSharp function is not defined on the window object.");
        }
    }

    handleCSharpResponse(e) {
        const { func, payload } = e.detail;
        switch (func) {
            case 'RemoteDesktopAccepted': this.startRtcConnection(false); break;
            case 'RtcSignalRelay': this.handleSignalingData(typeof payload === 'string' ? JSON.parse(payload) : payload); break;
            case 'showError':
                this.statusText.textContent = `Hata: ${payload.message}`;
                this.statusOverlay.style.display = 'flex';
                console.error("C# Hatası:", payload);
                break;
        }
    }
    
    // --- İLK KURULUM ---
    initDOMElements() {
        this.videoElement = this.container.querySelector('#remoteVideo');
        this.statusOverlay = this.container.querySelector('#status-overlay');
        this.statusText = this.container.querySelector('#status-text');
    }

    setupEventListeners() {
        // C# 'tan gelen yanıtları dinlemek için event listener
        this.container.addEventListener('csharp-response', this.handleCSharpResponse.bind(this));
    }

    initializeApp() {
        this.statusText.textContent = "Bağlantı İsteği Gönderiliyor...";
        this.callCSharp('requestConnection', null);
    }
    
    destroy() {
        this.callCSharp('closeConnection', '');
        if (this.peerConnection) {
            this.peerConnection.close();
            this.peerConnection = null;
        }
        this.cleanupControlListeners();
        this.container.removeEventListener('csharp-response', this.handleCSharpResponse.bind(this));
    }

    // --- WebRTC ve Sinyalleşme ---
    async startRtcConnection(isOfferer) {
        if (this.peerConnection) return;
        const PeerConn = window.RTCPeerConnection || window.webkitRTCPeerConnection;
        if (typeof PeerConn === 'undefined') {
            this.statusText.textContent = "Bu WebKitGTK sürümünde WebRTC (RTCPeerConnection) etkin değil.";
            this.statusOverlay.style.display = 'flex';
            return;
        }
        this.statusText.textContent = "Bağlantı Kuruluyor...";
        this.peerConnection = new PeerConn(this.iceServers);

        this.peerConnection.onicecandidate = event => {
            if (event.candidate) {
                const c = event.candidate;
                const signal = {
                    type: 'candidate',
                    candidate: {
                        candidate: c.candidate,
                        sdpMid: c.sdpMid,
                        sdpMLineIndex: c.sdpMLineIndex
                    }
                };
                this.callCSharp('relaySignal', JSON.stringify(signal));
            }
        };

        this.peerConnection.ontrack = event => {
            if (event.streams && event.streams[0]) {
                this.videoElement.srcObject = event.streams[0];
                this.videoElement.play().catch(e => console.error("Video oynatma hatası:", e));
            }
        };
        
        this.peerConnection.onconnectionstatechange = () => {
            const state = this.peerConnection.connectionState;
            if (state === 'connected') {
                this.statusOverlay.style.display = 'none';
                this.initializeControlListeners();
            } else if (state === 'failed' || state === 'disconnected' || state === 'closed') {
                this.statusText.textContent = "Bağlantı Koptu";
                this.statusOverlay.style.display = 'flex';
                this.cleanupControlListeners();
            }
        };

        if (isOfferer) {
            try {
                const offer = await this.peerConnection.createOffer();
                await this.peerConnection.setLocalDescription(offer);
                const signal = { type: 'offer', sdp: offer.sdp };
                this.callCSharp('relaySignal', JSON.stringify(signal));
            } catch (error) {
                console.error("Offer oluşturma hatası:", error);
            }
        }
    }

    async handleSignalingData(signal) {
        try {
            if (!this.peerConnection) {
                await this.startRtcConnection(false); // We are the receiver
            }

            if (signal.sdp) {
                await this.peerConnection.setRemoteDescription(new RTCSessionDescription({ type: signal.type, sdp: signal.sdp }));
                while (this.pendingCandidates.length > 0) {
                    const cand = this.pendingCandidates.shift();
                    try { await this.peerConnection.addIceCandidate(new RTCIceCandidate(cand)); } catch (_) {}
                }
                if (signal.type === 'offer') {
                    const answer = await this.peerConnection.createAnswer();
                    await this.peerConnection.setLocalDescription(answer);
                    const answerSignal = { type: 'answer', sdp: answer.sdp };
                    this.callCSharp('relaySignal', JSON.stringify(answerSignal));
                }
            } else if (signal.candidate) {
                if (!this.peerConnection.remoteDescription) {
                    this.pendingCandidates.push(signal.candidate);
                } else {
                    await this.peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
                }
            }
        } catch (error) {
            console.error("Sinyal işlenirken hata:", error);
        }
    }

    // --- Girdi (Input) Kontrol Fonksiyonları ---
    handleMouseEvent(event) {
        if (this.peerConnection?.connectionState !== 'connected') return;
        const type = event.type;
        const rect = this.videoElement.getBoundingClientRect();
        
        // videoWidth veya videoHeight sıfırsa, göndermeyi engelle
        if (this.videoElement.videoWidth === 0 || this.videoElement.videoHeight === 0) return;

        const payload = {
            x: Math.round((event.clientX - rect.left) / rect.width * this.videoElement.videoWidth),
            y: Math.round((event.clientY - rect.top) / rect.height * this.videoElement.videoHeight),
            button: event.button,
            delta: event.deltaY || 0
        };
        this.callCSharp('sendInput', JSON.stringify({ type, payload }));
    }

    handleKeyEvent(event) {
        if (this.peerConnection?.connectionState !== 'connected') return;
        event.preventDefault();
        const type = event.type;
        const payload = { code: event.code, key: event.key };
        this.callCSharp('sendInput', JSON.stringify({ type, payload }));
    }

    initializeControlListeners() {
        this.boundHandleMouseEvent = this.handleMouseEvent.bind(this);
        this.boundHandleKeyEvent = this.handleKeyEvent.bind(this);
        
        this.videoElement.addEventListener('mousemove', this.boundHandleMouseEvent);
        this.videoElement.addEventListener('mousedown', this.boundHandleMouseEvent);
        this.videoElement.addEventListener('mouseup', this.boundHandleMouseEvent);
        this.videoElement.addEventListener('wheel', this.boundHandleMouseEvent, { passive: false });
        this.videoElement.addEventListener('contextmenu', (e) => e.preventDefault());
        window.addEventListener('keydown', this.boundHandleKeyEvent);
        window.addEventListener('keyup', this.boundHandleKeyEvent);
    }

    cleanupControlListeners() {
        if (!this.boundHandleMouseEvent) return;
        this.videoElement.removeEventListener('mousemove', this.boundHandleMouseEvent);
        this.videoElement.removeEventListener('mousedown', this.boundHandleMouseEvent);
        this.videoElement.removeEventListener('mouseup', this.boundHandleMouseEvent);
        this.videoElement.removeEventListener('wheel', this.boundHandleMouseEvent);
        window.removeEventListener('keydown', this.boundHandleKeyEvent);
        window.removeEventListener('keyup', this.boundHandleKeyEvent);
    }
}