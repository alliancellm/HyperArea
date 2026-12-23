const admin = require('firebase-admin');
const Device = require('../models/Device'); // Device modelini import et

const serviceAccount = require('../config/fcm-hyperarea.json');

// Firebase Admin SDK'nın zaten başlatıldığını varsayıyoruz.
// İlk yüklemede bir kez çağrılması yeterli.
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
  console.log('✅ Firebase Admin SDK başarıyla başlatıldı.');
}

/**
 * Bir kullanıcıya ait tüm cihazlara bildirim gönderir.
 * @param {string} userId - Bildirim gönderilecek kullanıcının ID'si.
 * @param {object} payload - Gönderilecek bildirim verisi.
 */
const sendNotificationToUser = async (userId, payload) => {
  try {
    // Kullanıcının pushToken'ı olan tüm cihazlarını bul
    const devices = await Device.find({ user: userId, pushToken: { $ne: null } });

    if (devices.length === 0) {
      console.log(`[FCM] Kullanıcının aktif push token'ı yok. UserID: ${userId}`);
      return;
    }

    // Her cihazın token'ını al
    const registrationTokens = devices.map(device => device.pushToken);
    
    // Tek bir API çağrısı ile tüm mesajları gönder
    // sendAll() yerine sendEachForMulticast() kullanıldı.
    const response = await admin.messaging().sendEachForMulticast({
      ...payload,
      tokens: registrationTokens,
      android: {
        priority: "high",
      }
    });

    console.log(`[FCM] ${registrationTokens.length} cihaza bildirim gönderildi. Başarılı: ${response.successCount}, Başarısız: ${response.failureCount}`);

  } catch (err) {
    console.error(`[FCM] Kritik hata. UserID: ${userId}`, err);
  }
};

module.exports = { sendNotificationToUser };
