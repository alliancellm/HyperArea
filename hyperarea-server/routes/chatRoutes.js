const express = require('express');
const router = express.Router();
const { 
    sendChatRequest, 
    acceptChatRequest, 
    getPendingRequests, 
    getMyAcceptedChats,
    getMessagesForChat,
     rejectChatRequest 
} = require('../controllers/chatController');
const { protectWithSignature } = require('../middleware/authMiddleware'); // DOĞRU MIDDLEWARE

// Tüm rotalar artık imza ile korunuyor
router.post('/request', protectWithSignature, sendChatRequest);
router.post('/accept/:chatId', protectWithSignature, acceptChatRequest);
router.get('/requests', protectWithSignature, getPendingRequests);
router.get('/', protectWithSignature, getMyAcceptedChats);
router.get('/:chatId/messages', protectWithSignature, getMessagesForChat);
router.post('/reject', protectWithSignature, rejectChatRequest);

module.exports = router;