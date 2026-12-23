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
        if (!userChats.length) return [];
        const contactIds = new Set();
        userChats.forEach(chat => {
            chat.participants.forEach(p => {
                if (p.toString() !== userId) contactIds.add(p.toString());
            });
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

// Kullanıcının tüm cihazlarının socketId’lerini getir
const getSocketIdsForUser = async (userId) => {
    try {
        const keys = await redisClient.keys(`user:${userId}:device:*:socketIds`);
        let socketIds = [];
        for (const key of keys) {
            const ids = await redisClient.sMembers(key);
            if (ids && ids.length) socketIds.push(...ids);
        }
        return socketIds;
    } catch (err) {
        console.error(`[REDIS] getSocketIdsForUser hatası, UserID: ${userId}`, err);
        return [];
    }
};

const initSocket = (server) => {
    io = new Server(server, { cors: { origin: "*" } });

    // Authentication middleware
    io.use(async (socket, next) => {
        try {
            const { userId, deviceId, signature, timestamp, isBackground } = socket.handshake.auth;
            if (!userId || !deviceId || !signature || !timestamp) {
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
            if (!verified) return next(new Error("Authentication error: geçersiz imza"));

            socket.user = { userId, deviceId };
            socket.isBackground = isBackground === 'true';
            next();
        } catch (err) {
            console.error("Socket Auth Hatası:", err);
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
            await Message.updateOne({ _id: msg._id }, { $set: { status: 'delivered' } });

            // Gönderenin cihazlarına teslim durumu bildir
            const senderSockets = await getSocketIdsForUser(msg.sender.userId.toString());
            io.to(senderSockets).emit('message_delivered', { chatId: msg.chat.toString(), messageId: msg._id.toString() });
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
            await Message.updateMany({ chat: chatId, "sender.userId": { $ne: userId }, status: { $ne: 'read' } }, { $set: { status: 'read' } });
            const chat = await Chat.findById(chatId);
            if (!chat) return;
            const sender = chat.participants.find(p => p.toString() !== userId);
            if (!sender) return;
            const senderSockets = await getSocketIdsForUser(sender.toString());
            io.to(senderSockets).emit('messages_were_read', { chatId, readerId: userId });
        });

        // Gelişmiş arama başlatma
        socket.on('call-user', async (data) => {
            const { targetUserId, offer, callType = 'video', callId } = data;
            const callerId = socket.user.userId;
            console.log(`[WebRTC] Arama isteği: ${callerId} -> ${targetUserId} (${callType})`);

            try {
                // Arayan kullanıcının bilgilerini al
                const caller = await User.findById(callerId).select('username');
                const callerName = caller ? caller.username : 'Bilinmeyen Kullanıcı';
                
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

                const targetSockets = await getSocketIdsForUser(targetUserId);
                if (targetSockets.length > 0) {
                    // Hedef kullanıcının tüm aktif cihazlarına 'gelen arama' olayını iletiyoruz
                    io.to(targetSockets).emit('incoming-call', {
                        callerId: callerId,
                        callerName: callerName,
                        offer: offer,
                        callType: callType,
                        callId: callId || `call_${Date.now()}_${callerId}_${targetUserId}`
                    });

                    // FCM bildirimi gönder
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
                } else {
                    console.log(`[WebRTC] Arama başarısız: Hedef kullanıcı ${targetUserId} çevrimdışı.`);
                    // FCM bildirimi gönder (kullanıcı offline olsa bile)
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
                    
                    // Arayan kişiye hedefin offline olduğunu bildir
                    socket.emit('call-unavailable', { targetUserId });
                }
            } catch (error) {
                console.error(`[WebRTC] Arama başlatma hatası:`, error);
                socket.emit('call-error', { message: 'Arama başlatılamadı' });
            }
        });

        // Aramayı kabul eden kullanıcı, bu olayla birlikte 'answer'ını gönderir
        socket.on('answer-made', async (data) => {
            const { targetUserId, answer, callId } = data;
            const calleeId = socket.user.userId;
            console.log(`[WebRTC] Arama kabul edildi: ${calleeId} -> ${targetUserId}`);

            try {
                // Arama kaydını güncelle
                if (callId) {
                    await Call.findOneAndUpdate(
                        { callId: callId },
                        { 
                            status: 'answered',
                            $set: { 'quality.audioQuality': 'good' } // Varsayılan kalite
                        }
                    );
                }

                const targetSockets = await getSocketIdsForUser(targetUserId);
                // Arayan kişiye, aramasının kabul edildiğini ve gelen cevabı iletiyoruz
                io.to(targetSockets).emit('call-accepted', {
                    calleeId: calleeId,
                    answer: answer,
                    callId: callId
                });
            } catch (error) {
                console.error(`[WebRTC] Arama kabul etme hatası:`, error);
            }
        });

        // ICE Candidate değişimi için kullanılır. İki taraf da bu olayı sıkça gönderir.
        socket.on('ice-candidate', async (data) => {
            const { targetUserId, candidate } = data;
            const senderId = socket.user.userId;
            //console.log(`[WebRTC] ICE Candidate değişimi: ${senderId} -> ${targetUserId}`);

            const targetSockets = await getSocketIdsForUser(targetUserId);
            // Gelen ICE candidate'ı doğrudan diğer tarafa iletiyoruz
            io.to(targetSockets).emit('ice-candidate', {
                senderId: senderId,
                candidate: candidate
            });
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
                io.to(targetSockets).emit('call-rejected', {
                    calleeId: calleeId,
                    callId: callId
                });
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
                io.to(targetSockets).emit('call-ended', {
                    senderId: senderId,
                    callId: callId
                });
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
                io.to(targetSockets).emit('mute_toggle', {
                    senderId: senderId,
                    muted: muted,
                    callId: callId
                });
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
                io.to(targetSockets).emit('video_toggle', {
                    senderId: senderId,
                    videoOn: videoOn,
                    callId: callId
                });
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
                io.to(targetSockets).emit('call_state_update', {
                    senderId: senderId,
                    state: state,
                    callId: callId
                });
            } catch (error) {
                console.error(`[WebRTC] Arama durumu güncelleme hatası:`, error);
            }
        });

        // Disconnect
        socket.on('disconnect', async () => {
            const before = await redisClient.sMembers(deviceKey);
            await redisClient.sRem(deviceKey, socket.id);
            const after = await redisClient.sMembers(deviceKey);

            
         console.log("kullanıcı offline olacak gibi :"+userId);


            // Eğer bu cihazın tüm socket’leri kapandıysa, diğer cihazlara bak
            if (after.length === 0) {
                const allSockets = await getSocketIdsForUser(userId);
                if (allSockets.length === 0) {
                    // Kullanıcının tüm cihazları offline, kontaklara bildir
                    const contacts = await getUserContacts(userId);
                    for (const contactId of contacts) {
                        const contactSockets = await getSocketIdsForUser(contactId);
                        console.log("kullanıcı offline oldu :"+userId);
                        io.to(contactSockets).emit('user_offline', { userId });
                    }
                }
            }
        });
    });

    return io;
};

module.exports = { initSocket, getIo, getSocketIdsForUser };
