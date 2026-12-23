const express = require('express');
const router = express.Router();
const { getIo, getSocketIdsForUser } = require('../services/socketService');
const { sendNotificationToUser } = require('../services/fcmService');
const User = require('../models/User');
const Device = require('../models/Device');
const Call = require('../models/Call');

/**
 * Arama geçmişi için endpoint
 */
router.get('/history/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        const { page = 1, limit = 20, callType } = req.query;
        
        const query = {
            participants: userId
        };
        
        if (callType && ['video', 'audio'].includes(callType)) {
            query.callType = callType;
        }
        
        const calls = await Call.find(query)
            .populate('caller', 'username')
            .populate('callee', 'username')
            .sort({ startTime: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit);
            
        const total = await Call.countDocuments(query);
        
        res.json({ 
            success: true, 
            data: {
                calls,
                pagination: {
                    current: parseInt(page),
                    pages: Math.ceil(total / limit),
                    total
                }
            }
        });
    } catch (error) {
        console.error('Arama geçmişi hatası:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Arama geçmişi alınamadı' 
        });
    }
});

/**
 * Kullanıcının arama durumunu güncelle
 */
router.post('/status', async (req, res) => {
    try {
        const { userId, status, callId } = req.body;
        
        // Kullanıcının arama durumunu Redis'te sakla
        const io = getIo();
        const userSockets = await getSocketIdsForUser(userId);
        
        if (userSockets.length > 0) {
            io.to(userSockets).emit('call_status_update', {
                userId,
                status,
                callId,
                timestamp: Date.now()
            });
        }
        
        res.json({ 
            success: true, 
            message: 'Arama durumu güncellendi' 
        });
    } catch (error) {
        console.error('Arama durumu güncelleme hatası:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Arama durumu güncellenemedi' 
        });
    }
});

/**
 * Arama istatistikleri
 */
router.get('/stats/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        
        const user = await User.findById(userId).select('callStats');
        const stats = user?.callStats || {
            totalCalls: 0,
            videoCalls: 0,
            audioCalls: 0,
            totalDuration: 0,
            lastCallDate: null
        };
        
        // Ek istatistikler
        const thisMonth = new Date();
        thisMonth.setDate(1);
        thisMonth.setHours(0, 0, 0, 0);
        
        const thisMonthCalls = await Call.countDocuments({
            participants: userId,
            startTime: { $gte: thisMonth }
        });
        
        const missedCalls = await Call.countDocuments({
            participants: userId,
            status: 'missed'
        });
        
        res.json({ 
            success: true, 
            data: {
                ...stats,
                thisMonthCalls,
                missedCalls
            }
        });
    } catch (error) {
        console.error('Arama istatistikleri hatası:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Arama istatistikleri alınamadı' 
        });
    }
});

/**
 * Kullanıcının arama ayarlarını getir
 */
router.get('/settings/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        
        const user = await User.findById(userId).select('callSettings');
        const settings = user?.callSettings || {
            autoAcceptCalls: false,
            videoEnabled: true,
            audioEnabled: true,
            ringtone: 'default',
            vibration: true
        };
        
        res.json({ 
            success: true, 
            data: settings 
        });
    } catch (error) {
        console.error('Arama ayarları hatası:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Arama ayarları alınamadı' 
        });
    }
});

/**
 * Kullanıcının arama ayarlarını güncelle
 */
router.put('/settings/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        const { callSettings } = req.body;
        
        await User.findByIdAndUpdate(userId, { 
            $set: { callSettings } 
        });
        
        res.json({ 
            success: true, 
            message: 'Arama ayarları güncellendi' 
        });
    } catch (error) {
        console.error('Arama ayarları güncelleme hatası:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Arama ayarları güncellenemedi' 
        });
    }
});

/**
 * Kullanıcının cihazlarının arama desteğini kontrol et
 */
router.get('/device-support/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        
        const devices = await Device.find({ user: userId }).select('deviceName platform');
        
        const deviceSupport = devices.map(device => ({
            deviceId: device._id,
            deviceName: device.deviceName,
            platform: device.platform,
            supportsVideo: true, // Tüm cihazlar video destekli varsayıyoruz
            supportsAudio: true,
            supportsScreenShare: device.platform === 'android' || device.platform === 'web'
        }));
        
        res.json({ 
            success: true, 
            data: deviceSupport 
        });
    } catch (error) {
        console.error('Cihaz desteği kontrol hatası:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Cihaz desteği kontrol edilemedi' 
        });
    }
});

module.exports = router;
