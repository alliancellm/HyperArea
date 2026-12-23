const express = require('express');
const router = express.Router();
const { sendMessage } = require('../controllers/messageController');
const { protectWithSignature } = require('../middleware/authMiddleware');

// Artık chatId'yi URL'den değil, body'den alıyoruz.
// Çünkü bir mesaj artık birden fazla cihaza (farklı şifrelemelerle) gidebilir.
router.post('/send', protectWithSignature, sendMessage);

module.exports = router;