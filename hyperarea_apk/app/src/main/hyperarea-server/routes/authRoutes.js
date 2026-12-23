const express = require('express');
const router = express.Router();
const { protectWithSignature } = require('../middleware/authMiddleware');

const testAuth = (req, res) => {
    // Eğer bu middleware'i geçtiyse, imza zaten geçerlidir.
    // Sadece başarılı bir yanıt dönmek yeterlidir.
    res.status(200).json({ success: true, message: 'Authentication successful.' });
};

router.get('/test', protectWithSignature, testAuth);

module.exports = router;