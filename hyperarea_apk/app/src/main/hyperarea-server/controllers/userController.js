// controllers/userController.js
const User = require('../models/User');
const Device = require('../models/Device');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const Chat = require('../models/Chat'); // Chat modelini de import ediyoruz
const { getSocketIdsForUser } = require('../services/socketService');

const getOnlineContacts = async (req, res) => {
    try {
        const { userId } = req.user;

        // 1. Kullanıcının kabul edilmiş sohbetlerindeki tüm partnerlerini (kontaklarını) bul
        const chats = await Chat.find({ participants: userId, status: 'accepted' }).select('participants');
        
        // Set kullanarak tekrarlanan ID'leri engelle
        const contactIds = new Set();
        chats.forEach(chat => {
            chat.participants.forEach(p => {
                // Kendisi hariç diğer katılımcıyı ekle
                if (p.toString() !== userId) {
                    contactIds.add(p.toString());
                }
            });
        });

        const onlineContacts = [];
        // 2. Her bir kontak için Redis üzerinden online durumunu kontrol et
        for (const contactId of Array.from(contactIds)) {
            const socketIds = await getSocketIdsForUser(contactId);
            if (socketIds && socketIds.length > 0) {
                onlineContacts.push(contactId);
            }
        }

        console.log(`Çevrimiçi kontaklar listelendi: User ${userId} | Bulunan: ${onlineContacts.length}`);
        res.status(200).json({ onlineUserIds: onlineContacts });

    } catch (error) {
        console.error(`Çevrimiçi kontakları getirme hatası (UserID: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};


const registerUser = async (req, res) => {
    try {
        const { email, password, username } = req.body;
        if (!email || !password || !username) {
            return res.status(400).json({ message: 'E-posta, şifre ve kullanıcı adı zorunludur.' });
        }

        const userExists = await User.findOne({ email });
        if (userExists) {
            return res.status(400).json({ message: 'Bu e-posta adresi zaten kullanılıyor.' });
        }

        const hashedPassword = await bcrypt.hash(password, await bcrypt.genSalt(10));
        const user = await User.create({ email, username, password: hashedPassword });

        const bootstrapToken = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '5m' });

        res.status(201).json({
            message: "Kayıt başarılı. Şimdi cihazınızı kaydedin.",
            bootstrapToken, // Token'ı kullanıcıya gönder
            uid: user._id,
            email: user.email,
            username: user.username
        });

    } catch (error) {
        console.error(`Kullanıcı kaydı hatası (${req.body.email}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ message: 'E-posta ve şifre zorunludur.' });
        }

        const user = await User.findOne({ email });
        if (!user) {
            console.warn(`Giriş denemesi başarısız (kullanıcı bulunamadı): ${email}`);
            return res.status(401).json({ message: 'Geçersiz e-posta veya şifre.' });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            console.warn(`Giriş denemesi başarısız (yanlış şifre): ${email}`);
            return res.status(401).json({ message: 'Geçersiz e-posta veya şifre.' });
        }
        const uid = user._id;
        const bootstrapToken = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '5m' });
        console.log(`Kullanıcı girişi başarılı: ${email} | UserID: ${user._id}`);
        res.status(200).json({
            message: "Giriş başarılı. Cihazınızı kaydedin.",
            bootstrapToken,
            uid
        });

    } catch (error) {
        console.error(`Kullanıcı girişi hatası (${req.body.email}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};
// controllers/userController.js

const registerDevice = async (req, res) => {
    try {
        const userId = req.user.userId;
        const { 
            deviceName, 
            signingPublicKey, 
            platform, 
            pushToken,
            registrationId,
            identityKey,
            signedPreKey,
            oneTimePreKeys
        } = req.body;

        if (!deviceName || !signingPublicKey || !platform || !registrationId || !identityKey || !signedPreKey || !oneTimePreKeys) {
            return res.status(400).json({ message: 'Cihaz kaydı için tüm parametreler zorunludur.' });
        }
        
        const deviceData = {
            user: userId,
            deviceName,
            signingPublicKey,
            platform,
            pushToken: pushToken || null, // pushToken gelmediyse null olarak ayarla
            lastLogin: Date.now(),
            registrationId,
            identityKey,
            signedPreKey,
            oneTimePreKeys
        };

        const device = await Device.findOneAndUpdate(
            { user: userId, deviceName: deviceName },
            deviceData,
            { upsert: true, new: true }
        );

        console.log(`Cihaz kaydedildi/güncellendi: ${deviceName} | UserID: ${userId}`);
        res.status(201).json({
            message: "Cihaz ve şifreleme anahtarları başarıyla kaydedildi.",
            userId: device.user,
            deviceId: device._id.toString(),
            registrationId: device.registrationId 
        });

    } catch (error) {
        console.error(`Cihaz kaydı sırasında kritik hata (UserID: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user.userId).select('-password -__v');
        if (!user) {
            return res.status(404).json({ message: 'Kullanıcı bulunamadı.' });
        }
        console.log(`Kullanıcı bilgisi istendi (getMe): ${req.user.userId}`);
        
        // Düzeltme: _id'yi uid olarak döndürüyoruz
        const formattedUser = {
            uid: user._id,
            username: user.username,
            email: user.email,
            about: user.about || ''
        };
        
        res.status(200).json(formattedUser);
    } catch (error) {
        console.error(`Kullanıcı bilgisi (getMe) alınırken hata (UserID: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const getAllUsers = async (req, res) => {
    try {
        const users = await User.find({ _id: { $ne: req.user.userId } }).select('_id username email');
        console.log(`Tüm kullanıcılar listelendi: ${users.length} adet | İstek yapan: ${req.user.userId}`);
        
        // Düzeltme: Her kullanıcının _id'sini uid olarak formatlıyoruz
        const formattedUsers = users.map(user => ({
            uid: user._id,
            username: user.username,
            email: user.email
        }));
        
        res.status(200).json(formattedUsers);
    } catch (error) {
        console.error(`Tüm kullanıcıları listelerken hata (UserID: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

module.exports = {
    registerUser,
    loginUser,
    registerDevice,
    getMe,
    getAllUsers
};
const updateUserProfile = async (req, res) => {
    try {
        const { userId } = req.user;
        const { username, about } = req.body;

        const updates = {};
        if (username) {
            updates.username = username;
        }
        if (about !== undefined) {
            updates.about = about;
        }

        const user = await User.findByIdAndUpdate(userId, updates, { new: true }).select('-password');
        if (!user) {
            return res.status(404).json({ message: 'Kullanıcı bulunamadı.' });
        }

        console.log(`Kullanıcı profili güncellendi: UserID ${userId}`);
        res.status(200).json({
            message: "Profil başarıyla güncellendi.",
            user
        });
    } catch (error) {
        console.error(`Profil güncelleme hatası (UserID: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const getUserById = async (req, res) => {
    try {
        const { userId } = req.params;
        const user = await User.findById(userId).select('-password');
        if (!user) {
            return res.status(404).json({ message: 'Kullanıcı bulunamadı.' });
        }
        console.log(`Kullanıcı bilgisi istendi: UserID ${userId}`);
        res.status(200).json(user);
    } catch (error) {
        console.error(`Kullanıcı bilgisi getirme hatası (UserID: ${req.params.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};


const blockUser = async (req, res) => {
    try {
        const { userId } = req.user;
        const { targetUserId } = req.body;

        if (userId === targetUserId) {
            return res.status(400).json({ message: 'Kendinizi engelleyemezsiniz.' });
        }

        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: 'Kullanıcı bulunamadı.' });
        }

        if (user.blockedUsers.includes(targetUserId)) {
            return res.status(400).json({ message: 'Bu kullanıcı zaten engelli.' });
        }

        user.blockedUsers.push(targetUserId);
        await user.save();

        console.log(`Kullanıcı engellendi: UserID ${userId} -> ${targetUserId}`);
        res.status(200).json({ message: 'Kullanıcı başarıyla engellendi.' });
    } catch (error) {
        console.error(`Kullanıcı engelleme hatası (UserID: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

const getBlockedUsers = async (req, res) => {
    try {
        const { userId } = req.user;
        const user = await User.findById(userId).populate('blockedUsers', '_id username about');
        
        if (!user) {
            return res.status(404).json({ message: 'Kullanıcı bulunamadı.' });
        }

        console.log(`Engellenen kullanıcılar listelendi: UserID ${userId}`);
        res.status(200).json(user.blockedUsers);
    } catch (error) {
        console.error(`Engellenen kullanıcıları getirme hatası (UserID: ${req.user.userId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};
module.exports = {
    registerUser,
    loginUser,
    registerDevice,
    getMe,
    getAllUsers,
    updateUserProfile,
    getOnlineContacts,
    getUserById,       
    blockUser,         
    getBlockedUsers    
};