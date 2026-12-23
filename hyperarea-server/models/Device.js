// models/Device.js

const mongoose = require('mongoose');

// One-Time PreKey'ler için alt şema
const oneTimePreKeySchema = new mongoose.Schema({
    keyId: { type: Number, required: true },
    publicKey: { type: String, required: true }
}, { _id: false });

const deviceSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deviceName: { type: String, required: true },
      pushToken: { type: String },
registrationId: {
        type: Number,
        required: true,
    },
    
    // Cihazın kendi imzası için kullandığı public key
    signingPublicKey: { type: String, required: true },

    // --- Signal Protocol Alanları ---
    identityKey: { type: String }, // Base64 formatında Public Identity Key
    signedPreKey: {
        keyId: { type: Number },
        publicKey: { type: String },
        signature: { type: String }
    },
    oneTimePreKeys: [oneTimePreKeySchema],

    lastLogin: { type: Date, default: Date.now },
}, { timestamps: true });

module.exports = mongoose.model('Device', deviceSchema);