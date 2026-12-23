const express = require('express');
const router = express.Router();
const { registerKeys, getKeysForUser } = require('../controllers/keyController');
const { protectWithSignature } = require('../middleware/authMiddleware');

// Bir cihazın anahtar paketini sunucuya kaydetmesi için
router.post('/register', protectWithSignature, registerKeys);

// Bir kullanıcı ile sohbet başlatmak için o kullanıcının anahtar paketini almak için
router.get('/:userId', protectWithSignature, getKeysForUser);

module.exports = router; 