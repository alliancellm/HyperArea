const Message = require('../models/Message');
const Device = require('../models/Device');
const Chat = require("../models/Chat"); // Yeni
const User = require("../models/User"); // Yeni
const { sendNotificationToUser } = require('../services/fcmService'); 
const { getIo, getSocketIdsForUser } = require('../services/socketService');

const sendMessage = async (req, res) => {
    try {
        const { userId: senderUserId, deviceId: senderDeviceId } = req.user;
        const { chatId, recipientUserId, recipientDeviceId, ciphertext } = req.body;

        const senderUser = await User.findById(senderUserId);
        const recipientUser = await User.findById(recipientUserId);

        if (!senderUser || !recipientUser) {
             return res.status(404).json({ message: 'Gönderici veya alıcı bulunamadı.' });
        }
        if (senderUser.blockedUsers.includes(recipientUserId) || recipientUser.blockedUsers.includes(senderUserId)) {
            return res.status(403).json({ message: 'Bu kullanıcıyla mesajlaşamazsınız (engelli).' });
        }

        if (!chatId || !recipientUserId || !recipientDeviceId || !ciphertext) {
            return res.status(400).json({ message: 'Eksik parametreler.' });
        }

        const newMessage = await Message.create({
            chat: chatId,
            sender: { userId: senderUserId, deviceId: senderDeviceId },
            recipient: { userId:recipientUserId, deviceId: recipientDeviceId },
            ciphertext: ciphertext,
            status: 'sent' // Varsayılan olarak 'sent' başlar
        });
        console.log(`Mesaj DB'ye kaydedildi: ${senderUserId} -> ${recipientUserId} | Status: sent`);

        // Bu fonksiyonlar artık tanımsız olmayacak ve hata vermeyecek.
       
        const io = getIo();
        const recipientSocketIds = await getSocketIdsForUser(recipientUserId);
        const activeSockets = io.sockets.sockets;
        const activeRecipientSocketIds = recipientSocketIds.filter(id => activeSockets.has(id));

        if (activeRecipientSocketIds.length > 0) {
            const payload = {
                messageId: newMessage._id,
                chatId: chatId,
                sender: { userId: senderUserId, deviceId: senderDeviceId },
                ciphertext: ciphertext
            };
            // Sadece gerçekten aktif olan ID'lere gönder.
           io.to(activeRecipientSocketIds).emit('newMessage', payload);
          await Message.updateOne({ _id: newMessage._id }, { $set: { status: 'delivered' } });
            console.log(`Mesaj anlık olarak iletildi (Socket) ve status 'delivered' olarak güncellendi.`);

            // Göndericiye de anında 'teslim edildi' bilgisi gönder
            const senderSocketIds = await getSocketIdsForUser(senderUserId);
            if (senderSocketIds && senderSocketIds.length > 0) {
                io.to(senderSocketIds).emit('message_delivered', {
                    chatId: newMessage.chat.toString(),
                    messageId: newMessage._id.toString()
                });
            }

        } else {
              console.log(`[FCM] Alıcı çevrimdışı: ${recipientUserId}. FCM bildirimi gönderilecek.`);
            

                const wakeupPayload = {
                    data: {
                        type: 'newMessage'
                    }
                };

                sendNotificationToUser(recipientUserId, wakeupPayload);
        }
        

        res.status(201).json({ messageId: newMessage._id, status: 'sent' });

    } catch (error) {
        console.error(`Mesaj gönderme sırasında genel hata (Sender: ${req.user ? req.user.userId : 'Bilinmiyor'}):`, error.message, error.stack);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};
module.exports = { sendMessage };