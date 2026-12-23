const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  chat: { type: mongoose.Schema.Types.ObjectId, ref: 'Chat', required: true },
  sender: { // Mesajı gönderen cihaz
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true }
  },
  recipient: { // Mesajı alan cihaz
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true }
  },
  // Şifreli mesaj paketi. İçeriği sadece alıcı çözebilir.
  ciphertext: {
      type: { type: Number, required: true }, // Mesaj türü (PreKeyWhisperMessage: 3, WhisperMessage: 1)
      body: { type: String, required: true }, // Base64 formatında şifreli mesaj
      registrationId: { type: Number, required: true }
  },
  status: {
    type: String,
    enum: ['sent', 'delivered', 'read'],
    default: 'sent'
  }
}, { timestamps: true });

module.exports = mongoose.model('Message', messageSchema);