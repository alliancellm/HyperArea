const { Server } = require("socket.io");
const { redisClient } = require("../config/redis");
const Device = require("../models/Device");
const Chat = require("../models/Chat");
const Message = require("../models/Message");
const User = require("../models/User");
const Call = require("../models/Call");
const crypto = require("crypto");
const { getCanonicalJson } = require('../middleware/authMiddleware');
const { sendNotificationToUser } = require('./fcmService');

let io;

// Kullanıcının tüm kişilerini getir
const getUserContacts = async (userId) => {
    try {
        const userChats = await Chat.find({ participants: userId, status: 'accepted' }).select('participants');
        if (!userChats || !userChats.length) return [];
        
        const contactIds = new Set();
        userChats.forEach(chat => {
            if (chat.participants && Array.isArray(chat.participants)) {
                chat.participants.forEach(p => {
                    if (p && p.toString() !== userId) {
                        contactIds.add(p.toString());
                    }
                });
            }
        });
        return Array.from(contactIds);
    } catch (err) {
        console.error("Kişiler alınırken hata:", err);
        return [];
    }
};

// Socket.io instance getter
const getIo = () => {
    if (!io) throw new Error("Socket.io başlatılmadı!");
    return io;
};

// Kullanıcının tüm cihazlarının socketId'lerini getir
const getSocketIdsForUser = async (userId) => {
    try {
        // Redis bağlantı kontrolü
        if (!redisClient || !redisClient.isOpen) {
            console.warn(`[REDIS] Redis bağlantısı yok, UserID: ${userId}`);
            return [];
        }
        
        const keys = await redisClient.keys(`user:${userId}:device:*:socketIds`);
        let socketIds = [];
        for (const key of keys) {
            const ids = await redisClient.sMembers(key);
            if (ids && ids.length) socketIds.push(...ids);
        }
        return socketIds;
    } catch (err) {
        console.error(`[REDIS] getSocketIdsForUser hatası, UserID: ${userId}`, err);
        // Redis bağlantı kopması durumunda boş array döndür
        return [];
    }
};

const getTargetUserName = async (userId) => {
    try {
        const user = await User.findById(userId).select('username');
        return user ? user.username : 'Bilinmeyen Kullanıcı';
    } catch (err) {
        console.error(`[USER] getTargetUserName hatası, UserID: ${userId}`, err);
        return 'Bilinmeyen Kullanıcı';
    }
};

const initSocket = (server) => {
    io = new Server(server, { cors: { origin: "*" } });

    // Authentication middleware
    io.use(async (socket, next) => {
        try {
            const { userId, deviceId, signature, timestamp, isBackground } = socket.handshake.auth;
            console.log(`[AUTH] Socket auth denemesi: User:${userId}, Device:${deviceId}, Timestamp:${timestamp}`);
            
            if (!userId || !deviceId || !signature || !timestamp) {
                console.log(`[AUTH] Eksik bilgiler: userId=${!!userId}, deviceId=${!!deviceId}, signature=${!!signature}, timestamp=${!!timestamp}`);
                return next(new Error("Authentication error: eksik bilgiler"));
            }
            if (Date.now() - parseInt(timestamp, 10) > 20000) {
                return next(new Error("Authentication error: zaman aşımı"));
            }

            const device = await Device.findOne({ _id: deviceId, user: userId });
            if (!device || !device.signingPublicKey) return next(new Error("Authentication error: geçersiz cihaz"));

            const dataToVerify = getCanonicalJson({ userId, deviceId, timestamp: parseInt(timestamp, 10), isBackground: isBackground === 'true' });
            const publicKeyDer = Buffer.from(device.signingPublicKey, 'base64');
            const keyObject = crypto.createPublicKey({ key: publicKeyDer, format: 'der', type: 'spki' });
            const verified = crypto.verify("RSA-SHA256", Buffer.from(dataToVerify), keyObject, Buffer.from(signature, 'base64'));
            if (!verified) {
                console.log(`[AUTH] Geçersiz imza: User:${userId}, Device:${deviceId}`);
                return next(new Error("Authentication error: geçersiz imza"));
            }

            console.log(`[AUTH] İmza başarılı. UserID: ${userId}`);
            socket.user = { userId, deviceId };
            socket.isBackground = isBackground === 'true';
            next();
        } catch (err) {
            console.error(`[AUTH] Socket Auth Hatası: User:${socket.handshake.auth?.userId || 'unknown'}`, err);
            next(new Error("Authentication error"));
        }
    });

    io.on('connection', async (socket) => {
        const { userId, deviceId } = socket.user;
        const deviceKey = `user:${userId}:device:${deviceId}:socketIds`;

        // Eğer ön plan bağlantısı ise Redis’e kaydet
        if (!socket.isBackground) {
            await redisClient.sAdd(deviceKey, socket.id);
            console.log(`Connected: User:${userId} Device:${deviceId} Socket:${socket.id}`);

            // Kullanıcının çevrimiçi olduğunu tüm kontaklara bildir
            const contacts = await getUserContacts(userId);
            for (const contactId of contacts) {
                const contactSockets = await getSocketIdsForUser(contactId);
                if (contactSockets.length > 0) io.to(contactSockets).emit('user_online', { userId });
            }
        }
        

        // Bekleyen mesajları cihaz bazlı gönder
        const undelivered = await Message.find({ "recipient.userId": userId, status: 'sent' });
        for (const msg of undelivered) {
            const payload = { messageId: msg._id.toString(), chatId: msg.chat.toString(), sender: msg.sender, ciphertext: msg.ciphertext };
            const targetSockets = await getSocketIdsForUser(userId);
            io.to(targetSockets).emit('newMessage', payload);
            
            // Mesaj durumunu 'delivered' olarak güncelle
            await Message.updateOne({ _id: msg._id }, { $set: { status: 'delivered' } });
            console.log(`[MESSAGE] Mesaj teslim edildi: ${msg._id} -> ${userId}`);

            // Gönderenin cihazlarına teslim durumu bildir
            const senderSockets = await getSocketIdsForUser(msg.sender.userId.toString());
            if (senderSockets.length > 0) {
                io.to(senderSockets).emit('message_delivered', { 
                    chatId: msg.chat.toString(), 
                    messageId: msg._id.toString(),
                    timestamp: new Date().toISOString()
                });
                console.log(`[MESSAGE] Teslim bildirimi gönderildi: ${msg._id} -> ${msg.sender.userId}`);
            }
        }

        // Typing start / stop
        socket.on('typing_start', async ({ chatId }) => {
            const chat = await Chat.findById(chatId);
            if (!chat) return;
            const recipient = chat.participants.find(p => p.toString() !== userId);
            if (!recipient) return;
            const recipientSockets = await getSocketIdsForUser(recipient.toString());
            io.to(recipientSockets).emit('typing_started', { chatId, userId });
        });

        socket.on('typing_stop', async ({ chatId }) => {
            const chat = await Chat.findById(chatId);
            if (!chat) return;
            const recipient = chat.participants.find(p => p.toString() !== userId);
            if (!recipient) return;
            const recipientSockets = await getSocketIdsForUser(recipient.toString());
            io.to(recipientSockets).emit('typing_stopped', { chatId, userId });
        });

        // Mesaj okundu bildirimi
        socket.on('messages_read', async ({ chatId }) => {
            try {
                console.log(`[MESSAGE] Mesaj okundu bildirimi alındı: ${userId} -> ${chatId}`);
                
                // Bu sohbetteki okunmamış mesajları 'read' olarak güncelle
                const updatedMessages = await Message.updateMany(
                    { 
                        chat: chatId, 
                        "sender.userId": { $ne: userId }, 
                        status: { $ne: 'read' } 
                    }, 
                    { $set: { status: 'read', readAt: new Date() } }
                );
                
                console.log(`[MESSAGE] ${updatedMessages.modifiedCount} mesaj okundu olarak işaretlendi`);
                
                // Sohbet bilgilerini al
                const chat = await Chat.findById(chatId);
                if (!chat) {
                    console.log(`[MESSAGE] Sohbet bulunamadı: ${chatId}`);
                    return;
                }
                
                // Gönderen kullanıcıyı bul
                const sender = chat.participants.find(p => p.toString() !== userId);
                if (!sender) {
                    console.log(`[MESSAGE] Gönderen kullanıcı bulunamadı: ${chatId}`);
                    return;
                }
                
                // Gönderenin cihazlarına okundu bildirimi gönder
                const senderSockets = await getSocketIdsForUser(sender.toString());
                if (senderSockets.length > 0) {
                    io.to(senderSockets).emit('messages_were_read', { 
                        chatId, 
                        readerId: userId,
                        timestamp: new Date().toISOString(),
                        messageCount: updatedMessages.modifiedCount
                    });
                    console.log(`[MESSAGE] Okundu bildirimi gönderildi: ${chatId} -> ${sender}`);
                } else {
                    console.log(`[MESSAGE] Gönderen kullanıcının aktif cihazı yok: ${sender}`);
                }
            } catch (error) {
                console.error(`[MESSAGE] Mesaj okundu bildirimi işlenirken hata:`, error);
            }
        });

        // Gelişmiş arama başlatma
        socket.on('call-user', async (data) => {
            const { targetUserId, offer, callType = 'video', callId } = data;
            const callerId = socket.user.userId;
            console.log(`[WebRTC] Arama isteği alındı: ${callerId} -> ${targetUserId} (${callType})`);
            console.log(`[WebRTC] Arama verisi:`, JSON.stringify(data, null, 2));

            try {
                // Arayan kullanıcının bilgilerini al
                const caller = await User.findById(callerId).select('username');
                const callerName = caller ? caller.username : 'Bilinmeyen Kullanıcı';
                console.log(`[WebRTC] Arayan kullanıcı: ${callerName} (${callerId})`);
                
                // Arama kaydı oluştur
                const callRecord = new Call({
                    callId: callId || `call_${Date.now()}_${callerId}_${targetUserId}`,
                    participants: [callerId, targetUserId],
                    callType: callType,
                    status: 'initiated',
                    caller: callerId,
                    callee: targetUserId,
                    startTime: new Date()
                });
                await callRecord.save();
                console.log(`[WebRTC] Arama kaydı oluşturuldu: ${callRecord.callId}`);

                const targetSockets = await getSocketIdsForUser(targetUserId);
                console.log(`[WebRTC] Hedef kullanıcı socket'leri: ${targetSockets.length} adet`);
                
                if (targetSockets.length > 0) {
                    // Hedef kullanıcının tüm aktif cihazlarına 'gelen arama' olayını iletiyoruz
                    const incomingCallData = {
                        callerId: callerId,
                        callerName: callerName,
                        offer: offer || {}, // Offer boşsa boş obje gönder
                        callType: callType,
                        callId: callId || `call_${Date.now()}_${callerId}_${targetUserId}`
                    };
                    
                    console.log(`[WebRTC] Kullanıcı online - WebSocket ile gönderiliyor:`, JSON.stringify(incomingCallData, null, 2));
                    io.to(targetSockets).emit('incoming-call', incomingCallData);
                    console.log(`[WebRTC] Gelen arama WebSocket ile başarıyla gönderildi`);
                    
                    // Arayan kişiye "aranıyor" durumunu bildir
                    socket.emit('call-ringing', { 
                        targetUserId: targetUserId,
                        targetUserName: await getTargetUserName(targetUserId),
                        callId: callId || `call_${Date.now()}_${callerId}_${targetUserId}`
                    });
                } else {
                    // Hedef kullanıcı offline - FCM bildirimi gönder
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - FCM bildirimi gönderiliyor`);
                    await sendNotificationToUser(targetUserId, {
                        notification: {
                            title: callType === 'video' ? 'Görüntülü Arama' : 'Sesli Arama',
                            body: `${callerName} sizi arıyor`,
                            icon: 'ic_launcher',
                            sound: 'default'
                        },
                        data: {
                            type: 'incoming_call',
                            callerId: callerId,
                            callerName: callerName,
                            callType: callType,
                            callId: callId || `call_${Date.now()}_${callerId}_${targetUserId}`
                        }
                    });
                    console.log(`[WebRTC] Offline kullanıcı için FCM bildirimi gönderildi`);
                    
                    // Arayan kişiye hedefin offline olduğunu bildir
                    console.log(`[WebRTC] Arayan kişiye offline bildirimi gönderiliyor: ${callerId}`);
                    socket.emit('call-unavailable', { targetUserId });
                }
            } catch (error) {
                console.error(`[WebRTC] Arama başlatma hatası:`, error);
                console.error(`[WebRTC] Hata detayları:`, error.stack);
                console.error(`[WebRTC] Caller ID: ${callerId}, Target ID: ${targetUserId}, Call Type: ${callType}`);
                
                // Hata türüne göre farklı mesajlar
                let errorMessage = 'Arama başlatılamadı';
                if (error.name === 'ValidationError') {
                    errorMessage = 'Arama verileri geçersiz';
                } else if (error.name === 'CastError') {
                    errorMessage = 'Kullanıcı ID geçersiz';
                } else if (error.message.includes('duplicate')) {
                    errorMessage = 'Arama zaten devam ediyor';
                }
                
                socket.emit('call-error', { 
                    message: errorMessage,
                    code: error.name || 'UNKNOWN_ERROR',
                    details: error.message
                });
            }
        });

        // Aramayı kabul eden kullanıcı, bu olayla birlikte 'answer'ını gönderir
        socket.on('answer-made', async (data) => {
            const { answer, callId } = data;
            const calleeId = socket.user.userId;
            console.log(`[WebRTC] Arama kabul edildi: ${calleeId} -> callId: ${callId}`);
            console.log(`[WebRTC] Answer verisi:`, JSON.stringify(data, null, 2));

            try {
                // Arama kaydından targetUserId'yi al
                let targetUserId = null;
                if (callId) {
                    console.log(`[WebRTC] Arama kaydı güncelleniyor: ${callId}`);
                    const callRecord = await Call.findOneAndUpdate(
                        { callId: callId },
                        { 
                            status: 'answered'
                        },
                        { new: true }
                    );
                    
                    if (callRecord) {
                        // Arayan kişiyi bul (caller)
                        targetUserId = callRecord.caller;
                        console.log(`[WebRTC] Arama kaydı güncellendi, arayan kişi: ${targetUserId}`);
                    } else {
                        console.log(`[WebRTC] Arama kaydı bulunamadı: ${callId}`);
                    }
                }

                if (targetUserId) {
                    const targetSockets = await getSocketIdsForUser(targetUserId);
                    console.log(`[WebRTC] Hedef kullanıcı socket'leri: ${targetSockets.length} adet`);
                    
                    if (targetSockets.length > 0) {
                        // Arayan kişiye, aramasının kabul edildiğini ve gelen cevabı iletiyoruz
                        const callAcceptedData = {
                            calleeId: calleeId,
                            answer: answer,
                            callId: callId
                        };
                        
                        console.log(`[WebRTC] Kullanıcı online - Call accepted WebSocket ile gönderiliyor:`, JSON.stringify(callAcceptedData, null, 2));
                        io.to(targetSockets).emit('call-accepted', callAcceptedData);
                        console.log(`[WebRTC] Call accepted WebSocket ile başarıyla gönderildi`);
                    } else {
                        console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Call accepted gönderilemedi`);
                    }
                } else {
                    console.log(`[WebRTC] TargetUserId bulunamadı, arama kabul bildirimi gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Arama kabul etme hatası:`, error);
                console.error(`[WebRTC] Hata detayları:`, error.stack);
            }
        });

        // ICE Candidate değişimi için kullanılır. İki taraf da bu olayı sıkça gönderir.
        socket.on('ice-candidate', async (data) => {
            const { targetUserId, candidate } = data;
            const senderId = socket.user.userId;
            //console.log(`[WebRTC] ICE Candidate değişimi: ${senderId} -> ${targetUserId}`);

            const targetSockets = await getSocketIdsForUser(targetUserId);
            if (targetSockets.length > 0) {
                // Gelen ICE candidate'ı doğrudan diğer tarafa iletiyoruz
                io.to(targetSockets).emit('ice-candidate', {
                    senderId: senderId,
                    candidate: candidate
                });
            } else {
                console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - ICE candidate gönderilemedi`);
            }
        });

        // Arama reddedildiğinde
        socket.on('call-rejected', async (data) => {
            const { targetUserId, callId } = data;
            const calleeId = socket.user.userId;
            console.log(`[WebRTC] Arama reddedildi: ${calleeId} -> ${targetUserId}`);

            try {
                // Arama kaydını güncelle
                if (callId) {
                    await Call.findOneAndUpdate(
                        { callId: callId },
                        { 
                            status: 'rejected',
                            endTime: new Date(),
                            endReason: 'rejected'
                        }
                    );
                }

                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Call rejected WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('call-rejected', {
                        calleeId: calleeId,
                        callId: callId
                    });
                    console.log(`[WebRTC] Call rejected WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Call rejected gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Arama reddetme hatası:`, error);
            }
        });

        // Arama sonlandırıldığında
        socket.on('call-ended', async (data) => {
            const { targetUserId, callId } = data;
            const senderId = socket.user.userId;
            console.log(`[WebRTC] Arama sonlandırıldı: ${senderId} -> ${targetUserId}`);

            try {
                // targetUserId kontrolü
                if (!targetUserId || targetUserId === 'undefined') {
                    console.warn(`[WebRTC] targetUserId undefined, arama kaydından alınmaya çalışılıyor: ${callId}`);
                    
                    // Arama kaydından targetUserId'yi al
                    if (callId) {
                        const callRecord = await Call.findOne({ callId: callId });
                        if (callRecord) {
                            // Arayan kişiyi bul (caller)
                            const actualTargetUserId = callRecord.caller === senderId ? callRecord.callee : callRecord.caller;
                            console.log(`[WebRTC] Arama kaydından targetUserId alındı: ${actualTargetUserId}`);
                            
                            // Arama kaydını güncelle
                            await Call.findOneAndUpdate(
                                { callId: callId },
                                { 
                                    status: 'ended',
                                    endTime: new Date(),
                                    endReason: 'normal'
                                }
                            );

                            const targetSockets = await getSocketIdsForUser(actualTargetUserId);
                            if (targetSockets.length > 0) {
                                console.log(`[WebRTC] Kullanıcı online - Call ended WebSocket ile gönderiliyor`);
                                io.to(targetSockets).emit('call-ended', {
                                    senderId: senderId,
                                    callId: callId
                                });
                                console.log(`[WebRTC] Call ended WebSocket ile başarıyla gönderildi`);
                            } else {
                                console.log(`[WebRTC] Hedef kullanıcı ${actualTargetUserId} offline - Call ended gönderilemedi`);
                            }
                        } else {
                            console.error(`[WebRTC] Arama kaydı bulunamadı: ${callId}`);
                        }
                    } else {
                        console.error(`[WebRTC] CallId de undefined: ${callId}`);
                    }
                    return;
                }

                // Arama kaydını güncelle
                if (callId) {
                    await Call.findOneAndUpdate(
                        { callId: callId },
                        { 
                            status: 'ended',
                            endTime: new Date(),
                            endReason: 'normal'
                        }
                    );
                }

                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Call ended WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('call-ended', {
                        senderId: senderId,
                        callId: callId
                    });
                    console.log(`[WebRTC] Call ended WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Call ended gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Arama sonlandırma hatası:`, error);
            }
        });

        // Mikrofon durumu değişimi
        socket.on('mute_toggle', async (data) => {
            const { targetUserId, muted, callId } = data;
            const senderId = socket.user.userId;
            console.log(`[WebRTC] Mikrofon durumu: ${senderId} -> ${targetUserId} (muted: ${muted})`);

            try {
                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Mute toggle WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('mute_toggle', {
                        senderId: senderId,
                        muted: muted,
                        callId: callId
                    });
                    console.log(`[WebRTC] Mute toggle WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Mute toggle gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Mikrofon durumu değiştirme hatası:`, error);
            }
        });

        // Kamera durumu değişimi
        socket.on('video_toggle', async (data) => {
            const { targetUserId, videoOn, callId } = data;
            const senderId = socket.user.userId;
            console.log(`[WebRTC] Kamera durumu: ${senderId} -> ${targetUserId} (videoOn: ${videoOn})`);

            try {
                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Video toggle WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('video_toggle', {
                        senderId: senderId,
                        videoOn: videoOn,
                        callId: callId
                    });
                    console.log(`[WebRTC] Video toggle WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Video toggle gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Kamera durumu değiştirme hatası:`, error);
            }
        });

        // Arama durumu güncelleme (bağlandı, bağlanıyor, vs.)
        socket.on('call_state_update', async (data) => {
            const { targetUserId, state, callId } = data;
            const senderId = socket.user.userId;
            console.log(`[WebRTC] Arama durumu: ${senderId} -> ${targetUserId} (state: ${state})`);

            try {
                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Call state update WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('call_state_update', {
                        senderId: senderId,
                        state: state,
                        callId: callId
                    });
                    console.log(`[WebRTC] Call state update WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Call state update gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Arama durumu güncelleme hatası:`, error);
            }
        });

        // Arama durumu değişimi (connecting, connected, disconnected)
        socket.on('call_status_change', async (data) => {
            const { targetUserId, status, callId } = data;
            const senderId = socket.user.userId;
            console.log(`[WebRTC] Arama durumu değişimi: ${senderId} -> ${targetUserId} (status: ${status})`);

            try {
                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Call status change WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('call_status_change', {
                        senderId: senderId,
                        status: status,
                        callId: callId
                    });
                    console.log(`[WebRTC] Call status change WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Call status change gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Arama durumu değişimi hatası:`, error);
            }
        });

        // Ekran paylaşımı durumu
        socket.on('screen_share_toggle', async (data) => {
            const { targetUserId, screenSharing, callId } = data;
            const senderId = socket.user.userId;
            console.log(`[WebRTC] Ekran paylaşımı: ${senderId} -> ${targetUserId} (sharing: ${screenSharing})`);

            try {
                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Screen share toggle WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('screen_share_toggle', {
                        senderId: senderId,
                        screenSharing: screenSharing,
                        callId: callId
                    });
                    console.log(`[WebRTC] Screen share toggle WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Screen share toggle gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Ekran paylaşımı durumu değiştirme hatası:`, error);
            }
        });

        // Arama kalitesi bilgisi
        socket.on('call_quality_update', async (data) => {
            const { targetUserId, quality, callId } = data;
            const senderId = socket.user.userId;
            console.log(`[WebRTC] Arama kalitesi: ${senderId} -> ${targetUserId} (quality: ${quality})`);

            try {
                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    console.log(`[WebRTC] Kullanıcı online - Call quality update WebSocket ile gönderiliyor`);
                    io.to(targetSockets).emit('call_quality_update', {
                        senderId: senderId,
                        quality: quality,
                        callId: callId
                    });
                    console.log(`[WebRTC] Call quality update WebSocket ile başarıyla gönderildi`);
                } else {
                    console.log(`[WebRTC] Hedef kullanıcı ${targetUserId} offline - Call quality update gönderilemedi`);
                }
            } catch (error) {
                console.error(`[WebRTC] Arama kalitesi güncelleme hatası:`, error);
            }
        });

        // Disconnect
        socket.on('disconnect', async () => {
            try {
                console.log(`[AUTH] Kullanıcı ayrıldı: ${userId}`);
                
                // Redis bağlantı kontrolü
                if (!redisClient || !redisClient.isOpen) {
                    console.warn(`[REDIS] Redis bağlantısı yok, socket cleanup yapılamadı`);
                    return;
                }
                
                const before = await redisClient.sMembers(deviceKey);
                await redisClient.sRem(deviceKey, socket.id);
                const after = await redisClient.sMembers(deviceKey);

                console.log(`[AUTH] Socket kaldırıldı: ${socket.id}, Kalan: ${after.length}`);

                // Eğer bu cihazın tüm socket'leri kapandıysa, diğer cihazlara bak
                if (after.length === 0) {
                    const allSockets = await getSocketIdsForUser(userId);
                    if (allSockets.length === 0) {
                        // Kullanıcının tüm cihazları offline, kontaklara bildir
                        const contacts = await getUserContacts(userId);
                        for (const contactId of contacts) {
                            const contactSockets = await getSocketIdsForUser(contactId);
                            console.log(`[AUTH] Kullanıcı offline oldu: ${userId}`);
                            io.to(contactSockets).emit('user_offline', { userId });
                        }
                    }
                }
                
                // Event listener'ları temizle
                socket.removeAllListeners();
                console.log(`[AUTH] Socket event listener'ları temizlendi: ${socket.id}`);
                
            } catch (err) {
                console.error(`[AUTH] Socket disconnect hatası:`, err);
            }
        });
    });

    return io;
};

module.exports = { initSocket, getIo, getSocketIdsForUser };
