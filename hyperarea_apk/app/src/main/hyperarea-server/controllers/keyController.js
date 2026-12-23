// controllers/keyController.js

const Device = require('../models/Device');

// Bu fonksiyonun doğru olduğunu varsayıyoruz, değişiklik yok.
const registerKeys = async (req, res) => {
    try {
        const { deviceId } = req.user;
        const {
            registrationId,
            identityKey,
            signedPreKey,
            oneTimePreKeys
        } = req.body;

        if (!registrationId || !identityKey || !signedPreKey || !oneTimePreKeys) {
            return res.status(400).json({ message: 'Eksik anahtar bilgileri.' });
        }

        const device = await Device.findByIdAndUpdate(deviceId, {
            registrationId,
            identityKey,
            signedPreKey,
            oneTimePreKeys
        }, { new: true });

        if (!device) {
            return res.status(404).json({ message: 'Cihaz bulunamadı.' });
        }
        
        console.log(`Anahtar paketi kaydedildi | DeviceID: ${deviceId}`);
        res.status(200).json({ message: 'Anahtarlar başarıyla kaydedildi.' });

    } catch (error) {
        console.error(`Anahtar kaydetme hatası (DeviceID: ${req.user.deviceId}):`, error.message);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};


// DİKKAT: En önemli kısım burası. Bu fonksiyonun aşağıdaki gibi olduğundan emin ol.
const getKeysForUser = async (req, res) => {
    try {
        const { userId } = req.params;
        // LOG: Kullanıcı için cihazlar aranıyor. UserID: ${userId}
        const devices = await Device.find({ user: userId });

        if (!devices || devices.length === 0) {
            console.warn(`Anahtar isteği başarısız: Kullanıcıya ait aktif cihaz bulunamadı. UserID: ${userId}`);
            return res.status(404).json({ message: 'Kullanıcıya ait aktif cihaz bulunamadı.' });
        }

        const keyBundles = [];

        for (const device of devices) {
            // Tek kullanımlık anahtarı al ve diziden çıkar.
            const oneTimePreKey = device.oneTimePreKeys.length > 0 ? device.oneTimePreKeys.shift() : null;
            
            // NİHAİ DÜZELTME: İstemcinin beklediği tüm alanları içeren doğru JSON yapısı.
            // LOG: JSON paketi oluşturuluyor. identityKey alanı kontrol ediliyor: ${device.identityKey ? 'VAR' : 'YOK'}.
            const keyBundle = {
                deviceId: device._id.toString(), // String'e çevirelim
                registrationId: device.registrationId,
                identityKey: device.identityKey, // Hatanın kaynağı olan alan
                signedPreKey: {
                    keyId: device.signedPreKey.keyId,
                    publicKey: device.signedPreKey.publicKey,
                    signature: device.signedPreKey.signature
                },
                oneTimePreKey: oneTimePreKey 
            };
            
            // Kontrol: identityKey'in var olup olmadığını kontrol edelim.
            if (!keyBundle.identityKey || !keyBundle.signedPreKey) {
                console.error(`KRİTİK HATA: Cihazın (ID: ${device._id}) veritabanında identityKey veya signedPreKey'i eksik!`);
                // Bu cihaz için anahtar paketi göndermeyi atla
                continue;
            }

            keyBundles.push(keyBundle);

            // Değişikliği veritabanına kaydet
            await device.save();
        }

        console.log(`Kullanıcı anahtarları başarıyla paketlendi ve gönderiliyor. UserID: ${userId} | Cihaz Sayısı: ${keyBundles.length}`);
        
        // Yanıt formatı { "devices": [...] } şeklinde olmalı.
        res.status(200).json({ devices: keyBundles });

    } catch (error) {
        console.error(`Kullanıcı anahtarlarını getirme sırasında kritik hata (UserID: ${req.params.userId}):`, error.message, error.stack);
        res.status(500).json({ message: `Sunucu Hatası: ${error.message}` });
    }
};

module.exports = { registerKeys, getKeysForUser };