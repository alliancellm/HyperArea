document.addEventListener('DOMContentLoaded', () => {


    CefSharp.BindObjectAsync("bridge").then(() => {
        'use strict';
   const show = (el) => el.style.display = 'flex';
            const hide = (el) => el.style.display = 'none';
        // --- LOGGERS ---
        const rtcLogger = Logger.create('WebRTC');
        const uiLogger = Logger.create('WebRTC-UI');
        const bridgeLogger = Logger.create('WebRTC-Bridge');
        const mediaLogger = Logger.create('MediaDevices');

        // --- ICONS & CONFIG ---
        const ICONS = {
            micOn: `<svg class="icon icon-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line></svg>`,
            micOff: `<svg class="icon icon-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="1" y1="1" x2="23" y2="23"></line><path d="M9 9v3a3 3 0 0 0 5.12 2.12"></path><path d="M15 9.34V4a3 3 0 0 0-5.94-.6"></path><path d="M17 16.95A7 7 0 0 1 5 12v-2"></path><path d="M19 10v2a7 7 0 0 1-.11 1.23"></path><line x1="12" y1="19" x2="12" y2="23"></line></svg>`,
            camOn: `<svg class="icon icon-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2" ry="2"></rect><polygon points="22 7 16 12 22 17 22 7"></polygon></svg>`,
            camOff: `<svg class="icon icon-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2" ry="2"></rect><polygon points="22 7 16 12 22 17 22 7"></polygon><line x1="1" y1="1" x2="23" y2="23"></line></svg>`,
            screenShare: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><path d="M12 17v4"></path><path d="M8 21h8"></path></svg>`,
            phoneEnd: `<svg class="icon icon-end" viewBox="0 0 28 28" fill="white" stroke="white"><g transform="translate(14 14) rotate(135) scale(0.9) translate(-12 -12)"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67 A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45l2.81.7A2 2 0 0 1 22 16.92z"></path></g></svg>`,
            phoneAccept: `<svg class="icon icon-accept" viewBox="0 0 24 24" fill="white" stroke="white"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67 A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45l2.81.7A2 2 0 0 1 22 16.92z"></path></svg>`,
            userGroup: `<svg class="icon icon-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 20h5v-2a3 3 0 0 0-5.356-1.857"/><path d="M17 20H7"/><path d="M17 20v-2c0-.656-.126-1.283-.356-1.857"/><path d="M7 20H2v-2a3 3 0 0 1 5.356-1.857"/><path d="M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 0 1 9.288 0"/><path d="M15 7a3 3 0 1 1-6 0a3 3 0 0 1 6 0"/><path d="M21 10a2 2 0 1 1-4 0a2 2 0 0 1 4 0"/><path d="M7 10a2 2 0 1 1-4 0a2 2 0 0 1 4 0"/></svg>`,
        };
        const servers = {
            iceServers: [{
                urls: "stun:stun.l.google.com:19302"
            }]
        };

        // --- DOM ELEMENT REFERENCES ---
        const getElem = (id) => document.getElementById(id);
        const UI = {
            usersContainer: getElem('users-container'),
            toastContainer: getElem('toast-container'),
            callStatusInfo: getElem('call-status-info'),
            callerNameText: getElem('caller-name-txt'),
            callerStateText: getElem('caller-state-txt'),
            callTimer: getElem('call-timer'),
            micBtn: getElem('mic-toggle'),
            camBtn: getElem('camera-toggle'),
            screenShareBtn: getElem('screen-share-toggle'),
            acceptCallBtn: getElem('accept-call-btn'),
            rejectCallBtn: getElem('reject-call-btn'),
            userGroupBtn: getElem('user-group-toggle'),
            userGroupCard: getElem('user-group-card'),
            localPreviewContainer: getElem('local-preview-container'),
            localPreviewVideo: getElem('local-preview-video'),
            localPreviewProfile: getElem('local-preview-profile'),
            call_ended_screen : getElem('call-ended-screen'),
            call_footer_main : getElem('call-footer-main')
            
        };

        // --- APPLICATION STATE ---
        let state = {
            localStream: null,
            screenStream: null,
            screenSender: null, // YENİ: Ekran paylaşımını yönetmek için.
            peerConnection: null,
            remoteUser: null,
            myUserName: 'localUser',
            remoteCameraStream: null, // YENİ: Uzak kamera akışını ayrı tutmak için.
            remoteScreenStream: null, // YENİ: Uzak ekran akışını ayrı tutmak için.
            callState: 'IDLE',
            pendingOffer: null,
            isMicOn: true,
            isCamOn: true,
            callTimerInterval: null,
            selectedDevices: { camera: null, mic: null, speaker: null },
        };
        
        // =================================================================
        // C# BRIDGE & SIGNALING
        // =================================================================

        window.initializeUI = function(isIncoming, rUser, lUserName, camID, micID, spkID) {
            uiLogger.info(`Initializing UI. Incoming: ${isIncoming}, Local: ${lUserName}`);
            try {
                state.remoteUser = JSON.parse(rUser);
                state.myUserName = lUserName;
                state.selectedDevices = { camera: camID, mic: micID, speaker: spkID };

                if (isIncoming) {
                    rtcLogger.info("Ready for incoming call offer.");
                } else {
                    updateUiForState('OUTGOING');
                    startOutgoingCall();
                }
            } catch (error) {
                uiLogger.error("Failed to parse initial user data.", error);
                showToast("Error initializing call window.", "error");
            }
        };
        window.receiveSignal = async function(jsonMessage) {
            try {
                const signal = JSON.parse(jsonMessage);
                bridgeLogger.info(`Signal received: ${signal.type}`, signal);

                // Gelen offer için peer connection yoksa oluştur.
                if (!state.peerConnection && signal.type === 'offer') {
                    await handleIncomingOffer(signal);
                    return;
                }

                if (!state.peerConnection) {
                    rtcLogger.warn(`Received signal '${signal.type}' before peer connection was ready. Ignoring.`);
                    return;
                }

                switch (signal.type) {
                    case "offer":
                        await handleIncomingOffer(signal, true); // Re-negotiation offer
                        break;
                    case "answer":
                        await state.peerConnection.setRemoteDescription(new RTCSessionDescription(signal.answer));
                        if (state.callState !== 'ACTIVE') {
                           updateUiForState('ACTIVE');
                        }
                        rtcLogger.info('Answer set successfully.');
                        break;
                    case "candidate":
                        await state.peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
                        break;
                    case "call-reject":
                    case "call-end":
                        uiLogger.info(`'${signal.type}' received. Terminating call.`);
                        showToast(`${signal.from || 'Peer'} has ${signal.type === 'call-reject' ? 'rejected' : 'ended'} the call.`, 'info');
                        hangUp(false,signal.type);
                        break;
                }
            } catch (error) {
                bridgeLogger.error("Error processing signal in receiveSignal.", error);
            }
        };

        function sendSignal(data) {
            if (!state.remoteUser?.UID) {
                rtcLogger.error("Signal could not be sent: Target user is not set.");
                return;
            }
            const message = { from: state.myUserName, ...data };
            const rtcJsonData = JSON.stringify(message);
            bridgeLogger.info(`Sending signal to ${state.remoteUser.UID}: ${message.type}`);
            window.bridge.processCommand('sendRtcData', rtcJsonData, '', '');
        }

        // =================================================================
        // CORE WEBRTC & CALL FLOW LOGIC
        // =================================================================
        
        async function handleIncomingOffer(signal, isRenegotiation = false) {
             if (isRenegotiation) {
                rtcLogger.info("Handling re-negotiation offer.");
                await state.peerConnection.setRemoteDescription(new RTCSessionDescription(signal.offer));
            } else {
                rtcLogger.info("Handling initial offer.");
                state.pendingOffer = { from: signal.from, offer: signal.offer };
                updateUiForState('INCOMING');
                return; // Kullanıcının kabul etmesini bekle
            }

            const answer = await state.peerConnection.createAnswer();
            await state.peerConnection.setLocalDescription(answer);
            sendSignal({ type: 'answer', answer: answer });
        }


        async function createPeerConnection() {
            if (state.peerConnection) return;
            rtcLogger.info('Creating new PeerConnection...');
            state.peerConnection = new RTCPeerConnection(servers);

            state.peerConnection.onicecandidate = (event) => {
                if (event.candidate) {
                    sendSignal({ type: 'candidate', candidate: event.candidate });
                }
            };
            
            // YENİ "AKILLI" ONTRACK YÖNETİCİSİ
            state.peerConnection.ontrack = (event) => {
                const track = event.track;
                const stream = event.streams[0];
                rtcLogger.info(`Track received: ${track.kind}. Stream ID: ${stream.id}`);

                if (track.kind === 'video') {
                    // Eğer remoteCameraStream henüz ayarlanmadıysa, bu gelen ana kamera akışıdır.
                    if (!state.remoteCameraStream) {
                        state.remoteCameraStream = stream;
                        rtcLogger.info("Remote CAMERA stream set.");
                    } else if (!state.remoteScreenStream || state.remoteScreenStream.id !== stream.id) {
                        // Kamera zaten varsa ve gelen stream farklıysa, bu ekran paylaşımıdır.
                        state.remoteScreenStream = stream;
                        rtcLogger.info("Remote SCREEN stream set.");

                        // Ekran paylaşımı bittiğinde UI'dan kaldırmak için.
                        track.onended = () => {
                            rtcLogger.info("Remote screen share track ended.");
                            const screenCard = document.getElementById(`video-card-${state.remoteScreenStream.id}`);
                            if (screenCard) screenCard.remove();
                            state.remoteScreenStream = null;
                        };
                    }
                }
                
                // Arayüzü en son gelen verilerle güncelle.
                if(state.callState === 'ACTIVE') {
                    updateUiForState('ACTIVE');
                }
            };
            
             // YENİ: Yeniden anlaşma (re-negotiation) için olay yöneticisi
            state.peerConnection.onnegotiationneeded = async () => {
                // Sadece arama aktifken ve başlatan taraf biz isek yeniden anlaşma teklifi gönder.
                if (state.callState === 'ACTIVE' && state.peerConnection.signalingState === 'stable') {
                    rtcLogger.info("Negotiation needed, creating new offer...");
                    try {
                        const offer = await state.peerConnection.createOffer();
                        await state.peerConnection.setLocalDescription(offer);
                        sendSignal({ type: "offer", offer: offer });
                    } catch (err) {
                        rtcLogger.error("Re-negotiation offer failed:", err);
                    }
                }
            };

            if (state.localStream) {
                state.localStream.getTracks().forEach(track => {
                    state.peerConnection.addTrack(track, state.localStream);
                });
            }
        }

        async function startOutgoingCall() {
            rtcLogger.info(`Starting outgoing call to -> ${state.remoteUser.UserName}`);
            try {
                await setupLocalMedia();
                await createPeerConnection();

                const offer = await state.peerConnection.createOffer();
                await state.peerConnection.setLocalDescription(offer);
                sendSignal({ type: "offer", offer: offer });
                rtcLogger.info("'offer' created and sent.");
            } catch (error) {
                rtcLogger.error("Error starting outgoing call.", error);
                showToast("Could not start call. Check camera/mic permissions.", "error");
                hangUp();
            }
        }

        async function acceptCall() {
            if (!state.pendingOffer) {
                rtcLogger.error("Cannot accept call, no pending offer exists.");
                return;
            }
            rtcLogger.info("Accepting incoming call.");

            try {
                await setupLocalMedia();
            } catch (mediaError) {
                rtcLogger.warn("Could not get local media. Proceeding without sending a local stream.", mediaError);
            }

            try {
                await createPeerConnection();
                await state.peerConnection.setRemoteDescription(new RTCSessionDescription(state.pendingOffer.offer));
                const answer = await state.peerConnection.createAnswer();
                await state.peerConnection.setLocalDescription(answer);
                sendSignal({ type: 'answer', answer: answer });

                state.pendingOffer = null;
                updateUiForState('ACTIVE');
            } catch (connectionError) {
                rtcLogger.error("Error while establishing the peer connection.", connectionError);
                showToast("Bağlantı kurulamadı.", "error");
                hangUp();
            }
        }

        function rejectCall() {
            uiLogger.warn("Call rejected by local user.");
            hangUp(true,"call-reject");
        }

        function hangUp(sendSignalToServer = true,type) {
            rtcLogger.warn("Hang Up initiated. Cleaning up all resources.");


             const container = UI.usersContainer;
                Array.from(container.children).forEach(child => {
                    if (child.id !== 'call-status-info') {
                        container.removeChild(child);
                    }
                });

                

             

            if (sendSignalToServer && state.callState !== 'IDLE') {
                const signalType = (state.callState === 'INCOMING' || state.callState === 'OUTGOING') ? 'call-reject' : 'call-end';
                sendSignal({ type: signalType });
            }

            state.localStream?.getTracks().forEach(track => track.stop());
            state.screenStream?.getTracks().forEach(track => track.stop());
            state.peerConnection?.close();

            if (state.callTimerInterval) {
                clearInterval(state.callTimerInterval);
            }

            // State'i sıfırla (seçili cihazlar hariç)
            const selectedDevices = state.selectedDevices;
            state = {
                localStream: null, screenStream: null, screenSender: null,
                peerConnection: null, remoteUser: state.remoteUser, myUserName: state.myUserName,
                remoteCameraStream: null, remoteScreenStream: null,
                callState: '', pendingOffer: null, callTimerInterval: null,
                isMicOn: true, isCamOn: true,
                selectedDevices: selectedDevices,
            };

        

            if(type === 'call-reject')
            {
                 updateUiForState('REJECTED');
            }
            else
            {
                updateUiForState('CALL_ENDED');
            }
           

            bridgeLogger.info("'hangUp' command sent to C# to close window in 3 seconds.");
            if (window.bridge) {
               // setTimeout(() => {
               //     window.bridge.processCommand('hangUp', '', '', '');
                //}, 3000);
            }
        }

        // =================================================================
        // MEDIA & UI CONTROLS
        // =================================================================

        async function setupLocalMedia() {
            if (state.localStream) {
                mediaLogger.info('Local media stream already exists. Reusing.');
                return;
            }
            mediaLogger.info('Requesting local media with selected devices...');
            const constraints = {
                audio: state.selectedDevices.mic ? { deviceId: { exact: state.selectedDevices.mic } } : true,
                video: state.selectedDevices.camera ? { deviceId: { exact: state.selectedDevices.camera } } : true,
            };
            try {
                const stream = await navigator.mediaDevices.getUserMedia(constraints);
                state.localStream = stream;
                updateLocalPreview(true);
                mediaLogger.info('Local media stream acquired successfully.');
            } catch (err) {
                mediaLogger.error("Failed to get local media.", err);
                updateLocalPreview(false);
                showToast("Kamera/mikrofon erişimi reddedildi.", "error");
                throw err;
            }
        }

        function toggleMic() {
            if (!state.localStream) return;
            const audioTrack = state.localStream.getAudioTracks()[0];
            if (!audioTrack) return;
            state.isMicOn = !state.isMicOn;
            audioTrack.enabled = state.isMicOn;
            UI.micBtn.classList.toggle('muted', !state.isMicOn);
            UI.micBtn.innerHTML = state.isMicOn ? ICONS.micOn : ICONS.micOff;
        }

        function updateLocalPreview(isCameraAvailable) {
            if (isCameraAvailable && state.localStream) {
                UI.localPreviewVideo.srcObject = state.localStream;
                UI.localPreviewContainer.classList.remove('camera-off');
            } else {
                UI.localPreviewVideo.srcObject = null;
                UI.localPreviewContainer.classList.add('camera-off');
            }
        }

        async function initializeLocalPreview() {
            mediaLogger.info('Initializing local media preview...');
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
                state.localStream = stream;
                updateLocalPreview(true);
                mediaLogger.info('Local preview initialized successfully.');
            } catch (error) {
                mediaLogger.error("Could not get media for preview:", error.name, error.message);
                showToast("Kamera bulunamadı veya erişim izni verilmedi.", "info");
                updateLocalPreview(false);
            }
        }

        function toggleCamera() {
            if (!state.localStream) return;
            const videoTrack = state.localStream.getVideoTracks()[0];
            if (!videoTrack) {
                uiLogger.warn("No video track found to toggle.");
                updateLocalPreview(false);
                return;
            }
            state.isCamOn = !state.isCamOn;
            videoTrack.enabled = state.isCamOn;
            UI.camBtn.classList.toggle('off', !state.isCamOn);
            UI.camBtn.innerHTML = state.isCamOn ? ICONS.camOn : ICONS.camOff;
            updateLocalPreview(state.isCamOn);
        }

        // YENİ, GÜNCELLENMİŞ EKRAN PAYLAŞIM FONKSİYONU
        async function toggleScreenShare() {
            if (state.screenSender) {
                mediaLogger.info("Ekran paylaşımı sonlandırılıyor.");
                state.peerConnection.removeTrack(state.screenSender);
                state.screenStream.getTracks().forEach(track => track.stop());
                state.screenSender = null;
                state.screenStream = null;
                UI.screenShareBtn.classList.remove('on');
                return;
            }

            try {
                mediaLogger.info("Ekran paylaşımı başlatılıyor...");
                const screenStream = await navigator.mediaDevices.getDisplayMedia({
                    video: { cursor: "always" },
                    audio: false
                });

                const screenTrack = screenStream.getVideoTracks()[0];
                state.screenSender = state.peerConnection.addTrack(screenTrack, screenStream);
                state.screenStream = screenStream;
                UI.screenShareBtn.classList.add('on');

                screenTrack.onended = () => {
                    if (state.screenSender) {
                        toggleScreenShare();
                    }
                };
            } catch (err) {
                mediaLogger.error("Ekran paylaşımı başlatılamadı veya kullanıcı iptal etti.", err);
            }
        }

        // =================================================================
        // UI & HELPERS
        // =================================================================

        function updateUiForState(newState) {
            state.callState = newState;
            uiLogger.info(`UI state updated to: ${newState}`);
         

            switch (newState) {

                 case "CALL_ENDED":
                    show(UI.callStatusInfo);
                    show(UI.call_ended_screen);
                    hide(UI.call_footer_main);
                    UI.callerStateText.textContent = "Arama bitti";
                    uiLogger.info("durum değişti CALL_ENDED");
                    break;

                case "REJECTED":
                    show(UI.callStatusInfo);
                    show(UI.call_ended_screen);
                    hide(UI.call_footer_main);
                    UI.callerStateText.textContent = "Arama reddedildi";
                    uiLogger.info("durum değişti REJECTED");
                    break;
                case 'INCOMING':
                    show(UI.callStatusInfo);
                    show(UI.acceptCallBtn);
                    hide(UI.screenShareBtn);
                    hide(UI.userGroupCard);
                    hide(UI.callTimer);
                    UI.callerNameText.textContent = state.remoteUser?.UserName || "Unknown Caller";
                    UI.callerStateText.textContent = "Gelen Arama...";
                    
                    break;
                case 'OUTGOING':
                    show(UI.callStatusInfo);
                    hide(UI.acceptCallBtn);
                    hide(UI.screenShareBtn);
                    hide(UI.userGroupCard);
                    hide(UI.callTimer);
                    UI.callerNameText.textContent = state.remoteUser?.UserName || "Unknown";
                    UI.callerStateText.textContent = "Aranıyor...";
                    break;
                case 'ACTIVE':
                    hide(UI.callStatusInfo);
                    if (state.callTimerInterval === null) startCallTimer();
hide(UI.callStatusInfo);
                    // Uzak KULLANICI KAMERASINI ekle
                    if (state.remoteCameraStream) {
                        createVideoCard(state.remoteCameraStream, state.remoteUser.UserName, false);
                    } else {
                        // Kamera yoksa profil kartını göster
                        const profileCard = document.createElement('div');
                        profileCard.className = 'video-card';
                        profileCard.innerHTML = createProfileCardHTML(state.remoteUser?.UserName || 'Remote User');
                        UI.usersContainer.appendChild(profileCard);
                    }

                    // Uzak EKRAN PAYLAŞIMINI ekle
                    if (state.remoteScreenStream) {
                        createVideoCard(state.remoteScreenStream, `${state.remoteUser.UserName}'ın Ekranı`, true);
                    }
                    break;
            }
        }

        function createProfileCardHTML(name) {
            return `<div class="user-default-card" style="width:100%; height:100%;"><div class="gradient-icon"></div><h3>${name}</h3><p style="color: gray;">Kamera Kapalı</p></div>`;
        }

        // createVideoElement yerine daha kapsamlı createVideoCard fonksiyonu
        function createVideoCard(stream, name, isScreen = false) {
            const cardId = `video-card-${stream.id}`;
            if (document.getElementById(cardId)) return; // Zaten varsa tekrar oluşturma

            const card = document.createElement('div');
            card.className = 'video-card';
            card.id = cardId;
            if (isScreen) {
                card.classList.add('screen-share-card');
            }

            const video = document.createElement('video');
            video.srcObject = stream;
            video.autoplay = true;
            video.playsInline = true;
            
            const nameTag = document.createElement('div');
            nameTag.className = 'video-name-tag';
            nameTag.textContent = name;

            card.appendChild(video);
            card.appendChild(nameTag);
            UI.usersContainer.appendChild(card);
            
            video.play().catch(e => uiLogger.warn("Video auto-play failed:", e.message));
        }

        function showToast(message, type = 'info') {
            const toast = document.createElement('div');
            toast.className = `toast ${type}`;
            toast.textContent = message;
            UI.toastContainer.appendChild(toast);
            setTimeout(() => toast.remove(), 5000);
        }

        function startCallTimer() {
            let seconds = 0;
            UI.callTimer.textContent = '00:00:00';
            state.callTimerInterval = setInterval(() => {
                seconds++;
                const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
                const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
                const s = String(seconds % 60).padStart(2, '0');
                UI.callTimer.textContent = `${h}:${m}:${s}`;
            }, 1000);
        }

        // =================================================================
        // INITIALIZATION
        // =================================================================

        function initialize() {
            UI.micBtn.innerHTML = ICONS.micOn;
            UI.camBtn.innerHTML = ICONS.camOn;
            UI.screenShareBtn.innerHTML = ICONS.screenShare;
            UI.userGroupBtn.innerHTML = ICONS.userGroup;
            UI.acceptCallBtn.innerHTML = ICONS.phoneAccept;
            UI.rejectCallBtn.innerHTML = ICONS.phoneEnd;

            UI.micBtn.addEventListener('click', toggleMic);
            UI.camBtn.addEventListener('click', toggleCamera);
            UI.screenShareBtn.addEventListener('click', toggleScreenShare);
            UI.acceptCallBtn.addEventListener('click', acceptCall);
            UI.rejectCallBtn.addEventListener('click', rejectCall);

            initializeLocalPreview();
            rtcLogger.info("WebRTC UI Initialized and ready.");
        }

        initialize();
    });
});