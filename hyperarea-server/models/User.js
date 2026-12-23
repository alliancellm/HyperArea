// models/User.js

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    // E-posta, giriş için kullanılacak benzersiz anahtar.
    email: { 
        type: String, 
        required: true, 
        unique: true,
        lowercase: true
    },
    about: { type: String, default: "" },
    username: { type: String, required: true },
    password: { type: String, required: true },

    blockedUsers: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],

    // Arama ayarları
    callSettings: {
        autoAcceptCalls: { type: Boolean, default: false },
        videoEnabled: { type: Boolean, default: true },
        audioEnabled: { type: Boolean, default: true },
        ringtone: { type: String, default: 'default' },
        vibration: { type: Boolean, default: true },
        showCallerInfo: { type: Boolean, default: true },
        recordCalls: { type: Boolean, default: false }
    },

    // Arama istatistikleri
    callStats: {
        totalCalls: { type: Number, default: 0 },
        videoCalls: { type: Number, default: 0 },
        audioCalls: { type: Number, default: 0 },
        totalDuration: { type: Number, default: 0 }, // saniye cinsinden
        lastCallDate: { type: Date, default: null }
    }

}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);