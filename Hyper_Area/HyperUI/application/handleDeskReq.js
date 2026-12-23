'use strict';

// --- Globals & Configuration ---

// Aktif WebRTC bağlantısını tutacak global değişken.
let peerConnection; 

const iceServers = {
    iceServers: [{
        urls: "stun:stun.l.google.com:19302" // Güvenilirlik için STUN sunucusu
    }]
};

// --- Sinyalleşme Fonksiyonları (Senin Sisteminle Değiştirilecek) ---

/**
 * WebRTC sinyallerini (answer, candidate) karşı tarafa göndermek için
 * senin C# köprünü çağıran yardımcı fonksiyon.
 * @param {object} signalData - {type, answer, candidate} gibi bilgileri içeren nesne.
 */
function sendSignal(signalData) {
    // Bu kısım, senin call.js'deki mantıkla aynı olmalı.
    // 'bridge.processCommand' veya 'deskBridge.sendRtcSignal' gibi
    // C#'a sinyal gönderen kendi metodunu buraya koymalısın.
    // ÖRNEK:
    if (window.bridge) {
        console.log(`Sinyal gönderiliyor: ${signalData.type}`);
        window.bridge.processCommand('sendRtcData', JSON.stringify(signalData), '', '');
    } else {
        console.warn("C# Köprüsü (bridge) bulunamadı. Sinyal gönderilemedi.");
    }
}


// --- Ana WebRTC Mantığı ---

/**
 * İstemciden gelen bir 'offer'ı işler, ekran paylaşımını başlatır ve 'answer' gönderir.
 * Bu, Host tarafındaki ana başlangıç fonksiyonudur.
 * @param {RTCSessionDescriptionInit} offer - İstemciden gelen offer nesnesi.
 */
async function handleOfferAndShareScreen(offer) {
    if (peerConnection) {
        console.warn("Zaten aktif bir bağlantı var. Önceki kapatılıyor.");
        peerConnection.close();
    }

    console.log("Yeni PeerConnection oluşturuluyor ve olay dinleyicileri ayarlanıyor...");
    peerConnection = new RTCPeerConnection(iceServers);

    // 1. Olay Dinleyicilerini Ayarla (her zaman ilk adım)
    
    // Ağ adayı (ICE candidate) bulunduğunda, bunu sinyalleşme ile karşıya gönder.
    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            sendSignal({ type: 'candidate', candidate: event.candidate });
        }
    };
    
    // Bağlantı durumundaki değişiklikleri logla.
    peerConnection.onconnectionstatechange = () => {
        console.log(`Bağlantı durumu: ${peerConnection.connectionState}`);
        if (peerConnection.connectionState === 'connected') {
            console.log("Bağlantı başarıyla kuruldu!");
        }
    };
    
    // İstemciden gelen kontrol komutları için Data Channel'ı dinle.
    peerConnection.ondatachannel = (event) => {
        const inputChannel = event.channel;
        console.log(`'${inputChannel.label}' adında bir data kanalı alındı.`);
        
        inputChannel.onmessage = (messageEvent) => {
            // Gelen komutu doğrudan C# askerine gönder.
            // NOT: Köprünün adı senin sistemine göre 'bridge' veya 'deskBridge' olabilir.
            if (window.deskBridge) {
                const packet = JSON.parse(messageEvent.data);
                window.deskBridge.executeInput(packet.type, messageEvent.data);
            }
        };
        inputChannel.onopen = () => console.log("Kontrol kanalı açıldı.");
        inputChannel.onclose = () => console.log("Kontrol kanalı kapandı.");
    };

    try {
        // 2. Gelen 'offer'ı uzak tanım olarak ayarla.
        await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
        console.log("Remote description (offer) başarıyla ayarlandı.");

        // 3. Ekranı ve sistem sesini yakala.
        console.log("Ekran paylaşım izni isteniyor...");
        const stream = await navigator.mediaDevices.getDisplayMedia({
            video: { cursor: "always" },
            audio: true
        });
        console.log("Ekran ve ses akışı başarıyla yakalandı.");

        // 4. Yakalanan medya akışını (video ve ses) bağlantıya ekle.
        stream.getTracks().forEach(track => peerConnection.addTrack(track, stream));
        
        // 5. Bir 'answer' (cevap) oluştur ve bunu yerel tanım olarak ayarla.
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        console.log("Local description (answer) başarıyla oluşturuldu.");

        // 6. Oluşturulan 'answer'ı karşı tarafa (İstemci'ye) gönder.
        sendSignal({ type: 'answer', answer: answer });

    } catch (err) {
        console.error("WebRTC bağlantı sürecinde hata oluştu:", err);
        // Hata durumunda bağlantıyı temizle
        if (peerConnection) {
            peerConnection.close();
            peerConnection = null;
        }
    }
}


// --- KULLANIM ÖRNEĞİ ---
// Senin C# tarafındaki `DeliverSignal` metodun, gelen sinyal `offer` tipindeyse
// bu `receiveSignal` fonksiyonunu çağırır.
// `receiveSignal` fonksiyonun içinde de `handleOfferAndShareScreen`'i çağırabilirsin.

/*
    
    window.receiveSignal = async function(jsonMessage) {
        const signal = JSON.parse(jsonMessage);
        
        if (signal.type === 'offer') {
            // Gelen offer'ı al ve ekran paylaşım sürecini başlat.
            await handleOfferAndShareScreen(signal.offer);
        }
        // ... diğer sinyal tipleri (candidate vb.) ...
    };
*/