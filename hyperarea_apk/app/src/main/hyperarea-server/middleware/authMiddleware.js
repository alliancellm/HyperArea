const crypto = require('crypto');
const Device = require('../models/Device');
const jwt = require('jsonwebtoken');
/**
 * Bir JSON nesnesini, anahtarlarını alfabetik olarak sıralayarak
 * her zaman aynı çıktıyı verecek şekilde bir string'e dönüştürür.
 * Bu, imza doğruluğu için kritik öneme sahiptir.
 */
const getCanonicalJson = (obj) => {
    if (obj === null || typeof obj !== 'object') {
        return JSON.stringify(obj);
    }
    if (Array.isArray(obj)) {
        return '[' + obj.map(item => getCanonicalJson(item)).join(',') + ']';
    }
    const keys = Object.keys(obj).sort();
    const pairs = keys.map(key => `${JSON.stringify(key)}:${getCanonicalJson(obj[key])}`);
    return '{' + pairs.join(',') + '}';
};

/**
 * Gelen isteğin başlıklarındaki imzayı doğrulayan middleware.
 */
const protectWithSignature = async (req, res, next) => {
    try {
        const userId = req.headers['x-user-id'];
        const deviceId = req.headers['x-device-id'];
        const signature = req.headers['x-signature'];
        const timestamp = req.headers['x-timestamp'];

        if (!userId || !deviceId || !signature || !timestamp) {
            return res.status(401).json({ message: 'Kimlik doğrulama başlıkları eksik.' });
        }
        
        // Tekrar saldırılarını (replay attack) önlemek için zaman damgası kontrolü
        if (Date.now() - parseInt(timestamp, 10) > 30000) { // 30 saniye
            return res.status(401).json({ message: 'İstek zaman aşımına uğradı.' });
        }

        const device = await Device.findOne({ _id: deviceId, user: userId });
        if (!device || !device.signingPublicKey) {
            return res.status(401).json({ message: 'Geçersiz kullanıcı veya cihaz.' });
        }

        
        const dataToSign = {
            userId: userId,
            deviceId: deviceId,
            timestamp: parseInt(timestamp, 10)
        };
        
        const dataToVerify = getCanonicalJson(dataToSign);
        
        console.log(`[AUTH] İmza doğrulanıyor... User: ${userId}, Veri: ${dataToVerify}`);
        // =================================================================

        const publicKeyDer = Buffer.from(device.signingPublicKey, 'base64');
        const keyObject = crypto.createPublicKey({
            key: publicKeyDer,
            format: 'der',
            type: 'spki'
        });

        const isVerified = crypto.verify(
            "RSA-SHA256",
            Buffer.from(dataToVerify),
            keyObject,
            Buffer.from(signature, 'base64')
        );

        if (!isVerified) {
            console.warn(`[AUTH] GEÇERSİZ İMZA! UserID: ${userId}`);
            return res.status(401).json({ message: 'Geçersiz imza. Yetkiniz yok.' });
        }

        console.log(`[AUTH] İmza başarılı. UserID: ${userId}`);
        req.user = { userId, deviceId };
        next();

    } catch (error) {
        console.error(`[AUTH] İmza doğrulama sırasında kritik hata:`, error.message, error.stack);
        res.status(500).json({ message: 'Yetkilendirme sırasında bir sunucu hatası oluştu.' });
    }
};



const protectWithJwt = (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        console.warn(`JWT doğrulama girişimi (token bulunamadı veya format yanlış)`);
        return res.status(401).json({ message: 'Yetkiniz yok, token bulunamadı veya formatı yanlış.' });
    }

    try {
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        req.user = { userId: decoded.userId };
        console.log(`JWT doğrulandı (bootstrap): UserID: ${decoded.userId}`);
        next();

    } catch (error) {
        console.warn(`JWT doğrulama hatası (geçersiz token):`, error.message);
        res.status(401).json({ message: 'Yetkiniz yok, token geçersiz veya süresi dolmuş.' });
    }
};

module.exports = { protectWithSignature, protectWithJwt, getCanonicalJson };