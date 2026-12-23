const Chat = require('../models/Chat');
const User = require('../models/User');
const Message = require('../models/Message');
const { getSocketIdsForUser } = require('../services/socketService');
const sendChatRequest = async (req, res) => {
    try {
        const { targetUserId } = req.body;
        const currentUserId = req.user.userId;

        if (!targetUserId) {
            return res.status(400).json({ message: 'Hedef kullanıcı ID\'si gerekli.' });
        }
        
        if (targetUserId === currentUserId) {
             return res.status(400).json({ message: 'Kendinizle sohbet başlatamazsınız.' });
        }
        
const currentUser = await User.findById(currentUserId);
const targetUser = await User.findById(targetUserId);

if (currentUser.blockedUsers.includes(targetUserId) || targetUser.blockedUsers.includes(currentUserId)) {
    return res.status(403).json({ message: 'Bu kullanıcıya istek gönderemezsiniz (engelli).' });
}

        const existingChat = await Chat.findOne({
            participants: { $all: [currentUserId, targetUserId] }
        });
        
        if (existingChat) {
            if (existingChat.status === 'accepted') {
                return res.status(400).json({ message: 'Bu kullanıcıyla zaten aktif bir sohbetiniz var.' });
            }
            if (existingChat.status === 'pending' && existingChat.createdBy.toString() === currentUserId) {
                return res.status(400).json({ message: 'Bu kullanıcıya zaten beklemede olan bir isteğiniz var.' });
            }
             if (existingChat.status === 'pending' && existingChat.createdBy.toString() === targetUserId) {
                return res.status(400).json({ message: 'Bu kullanıcıdan beklemede olan bir isteğiniz var.' });
            }
        }
        
        const newChat = new Chat({
            participants: [currentUserId, targetUserId],
            createdBy: currentUserId
        });

        await newChat.save();
        
        const fromUser = await User.findById(currentUserId);
      

         const targetSocketIds = await getSocketIdsForUser(targetUserId);

        if (targetSocketIds && targetSocketIds.length > 0) {
            targetSocketIds.forEach(socketId => {
                req.io.to(socketId).emit('new_chat_request', {
                    chatId: newChat._id,
                    fromUser: {
                        uid: fromUser._id,
                        username: fromUser.username
                    }
                });
            });
            console.log(`Sohbet isteği kullanıcı ${targetUserId}'in ${targetSocketIds.length} adet soketine başarıyla gönderildi.`);
        } else {
            console.log(`Sohbet isteği gönderildi, ancak kullanıcı ${targetUserId} şu anda çevrimdışı.`);
        }

        res.status(201).json({ 
            message: 'Sohbet isteği başarıyla gönderildi.', 
            chatId: newChat._id
        });

    } catch (error) {
        console.error('Sohbet isteği gönderme hatası:', error.message);
        res.status(500).json({ message: `Sohbet isteği gönderme hatası: ${error.message}` });
    }
};

const acceptChatRequest = async (req, res) => {
    try {
        const { chatId } = req.params;
        const currentUserId = req.user.userId;

        const chat = await Chat.findById(chatId);

        if (!chat) {
            return res.status(404).json({ message: 'Sohbet bulunamadı.' });
        }
        if (chat.createdBy.toString() === currentUserId || !chat.participants.includes(currentUserId)) {
            return res.status(403).json({ message: 'Bu isteği kabul etme yetkiniz yok.' });
        }
        if (chat.status !== 'pending') {
            return res.status(400).json({ message: 'Bu istek zaten yanıtlanmış.' });
        }

        chat.status = 'accepted';
        await chat.save();

        console.log(`Sohbet isteği kabul edildi: User ${currentUserId} | ChatID: ${chatId}`);
        res.status(200).json({ message: 'Sohbet isteği kabul edildi.', chat });

    } catch (error) {
        console.error(`Sohbet kabul etme hatası (ChatID: ${req.params.chatId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const getPendingRequests = async (req, res) => {
    try {
        const currentUserId = req.user.userId;

        const requests = await Chat.find({
            participants: currentUserId,
            status: 'pending',
            createdBy: { $ne: currentUserId }
        }).populate('createdBy', '_id username');
        
        console.log(`Bekleyen sohbet istekleri listelendi: User ${currentUserId} | Bulunan: ${requests.length}`);
        res.status(200).json(requests);

    } catch (error) {
        console.error(`Bekleyen istekleri getirme hatası (User: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const getMyAcceptedChats = async (req, res) => {
    try {
        const currentUserId = req.user.userId;

        const chats = await Chat.find({
            participants: currentUserId,
            status: 'accepted'
        }).populate('participants', '-password');

        const formattedChats = chats.map(chat => {
            const otherParticipant = chat.participants.find(p => p._id.toString() !== currentUserId);
            return {
                chatId: chat._id,
                partner: {
                    uid: otherParticipant._id,
                    username: otherParticipant.username
                }
            };
        });

        console.log(`Kullanıcının sohbetleri listelendi: User ${currentUserId} | Bulunan: ${chats.length}`);
        res.status(200).json(formattedChats);

    } catch (error) {
        console.error(`Sohbetleri getirme hatası (User: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const getMessagesForChat = async (req, res) => {
    try {
        const { chatId } = req.params;
        const currentUserId = req.user.userId;

        const chat = await Chat.findOne({ _id: chatId, participants: currentUserId });
        if (!chat) {
            return res.status(403).json({ message: 'Bu sohbete erişim yetkiniz yok.' });
        }

        const messages = await Message.find({ chat: chatId })
            .sort({ createdAt: -1 })
            .limit(50)
            .populate('sender', '_id username');

        console.log(`Sohbet mesajları getirildi: User ${currentUserId} | ChatID: ${chatId} | Adet: ${messages.length}`);
        res.status(200).json(messages.reverse());

    } catch (error) {
        console.error(`Mesajları getirme hatası (ChatID: ${req.params.chatId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};
const rejectChatRequest = async (req, res) => {
    try {
        const { chatId } = req.body;
        const currentUserId = req.user.userId;

        const chat = await Chat.findById(chatId);
        if (!chat) {
            return res.status(404).json({ message: 'Sohbet bulunamadı.' });
        }

        if (!chat.participants.map(id => id.toString()).includes(currentUserId)) {
            return res.status(403).json({ message: 'Bu sohbeti yönetmeye yetkiniz yok.' });
        }
        
        // Reddedilen sohbeti veritabanından silebiliriz
        await Chat.findByIdAndDelete(chatId);

        res.status(200).json({ message: 'Sohbet isteği reddedildi.' });
        
    } catch (error) {
        console.error(`Sohbet isteği reddetme hatası: ${error.message}`);
        res.status(500).json({ message: 'Sunucu Hatası: Sohbet isteği reddedilemedi.' });
    }
};

module.exports = {
    sendChatRequest,
    acceptChatRequest,
    getPendingRequests,
    getMyAcceptedChats,
    getMessagesForChat,
    rejectChatRequest 
};