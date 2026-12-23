// routes/userRoutes.js

const express = require('express');
const router = express.Router();
const { 
    registerUser, 
    loginUser, 
    registerDevice,
    getMe, 
    getAllUsers,
    updateUserProfile, 
    getUserById,
    getOnlineContacts,
    blockUser,
    getBlockedUsers
} = require('../controllers/userController');

// Middleware'leri import et
const { protectWithSignature, protectWithJwt } = require('../middleware/authMiddleware');

// Herkese açık rotalar
router.post('/register', registerUser);
router.post('/login', loginUser);

// Sadece kısa süreli token ile erişilebilen rota
router.post('/register-device', protectWithJwt, registerDevice);

// Engelleme rotaları 
router.post('/block', protectWithSignature, blockUser);
router.get('/blocked', protectWithSignature, getBlockedUsers);

// İmza ile korunan rotalar
router.get('/me', protectWithSignature, getMe);
router.get('/online-contacts', protectWithSignature, getOnlineContacts);
router.get('/', protectWithSignature, getAllUsers);
router.get('/:userId', protectWithSignature, getUserById);

router.put('/me', protectWithSignature, updateUserProfile);



module.exports = router;