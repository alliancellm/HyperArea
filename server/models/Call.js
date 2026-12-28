const mongoose = require('mongoose');

const callSchema = new mongoose.Schema({
    // Arama ID'si
    callId: {
        type: String,
        required: true,
        unique: true
    },
    
    // Arama katılımcıları
    participants: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    }],
    
    // Arama türü (video/audio)
    callType: {
        type: String,
        enum: ['video', 'audio'],
        required: true
    },
    
    // Arama durumu
    status: {
        type: String,
        enum: ['initiated', 'ringing', 'answered', 'rejected', 'ended', 'missed'],
        default: 'initiated'
    },
    
    // Arama başlangıç zamanı
    startTime: {
        type: Date,
        default: Date.now
    },
    
    // Arama bitiş zamanı
    endTime: {
        type: Date,
        default: null
    },
    
    // Arama süresi (saniye)
    duration: {
        type: Number,
        default: 0
    },
    
    // Arayan kullanıcı
    caller: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    
    // Aranan kullanıcı
    callee: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    
    // Arama sonlandırma nedeni
    endReason: {
        type: String,
        enum: ['normal', 'rejected', 'missed', 'error', 'timeout'],
        default: null
    },
    
    // Arama kalitesi metrikleri (isteğe bağlı)
    quality: {
        audioQuality: { type: String, enum: ['poor', 'fair', 'good', 'excellent'], default: null },
        videoQuality: { type: String, enum: ['poor', 'fair', 'good', 'excellent'], default: null },
        networkType: { type: String, default: null }, // wifi, 4g, 5g, etc.
        bandwidth: { type: Number, default: null } // kbps
    },
    
    // Arama kaydı (isteğe bağlı)
    recording: {
        enabled: { type: Boolean, default: false },
        filePath: { type: String, default: null },
        fileSize: { type: Number, default: null }
    },
    
    // Ekstra bilgiler
    metadata: {
        callerDevice: { type: String, default: null },
        calleeDevice: { type: String, default: null },
        callerIP: { type: String, default: null },
        calleeIP: { type: String, default: null }
    }

}, { 
    timestamps: true,
    // Arama geçmişi için index'ler
    indexes: [
        { participants: 1, startTime: -1 },
        { caller: 1, startTime: -1 },
        { callee: 1, startTime: -1 },
        { callId: 1 },
        { status: 1 }
    ]
});

// Arama süresini hesaplayan virtual field
callSchema.virtual('calculatedDuration').get(function() {
    if (this.endTime && this.startTime) {
        return Math.floor((this.endTime - this.startTime) / 1000);
    }
    return 0;
});

// Arama sonlandırma middleware'i
callSchema.pre('save', function(next) {
    if (this.isModified('endTime') && this.endTime && this.startTime) {
        this.duration = this.calculatedDuration;
    }
    next();
});

// Arama istatistiklerini güncelle
callSchema.post('save', async function(doc) {
    if (doc.status === 'ended' && doc.duration > 0) {
        try {
            // Arayan kullanıcının istatistiklerini güncelle
            await mongoose.model('User').findByIdAndUpdate(doc.caller, {
                $inc: { 
                    'callStats.totalCalls': 1,
                    'callStats.totalDuration': doc.duration,
                    [`callStats.${doc.callType}Calls`]: 1
                },
                $set: { 'callStats.lastCallDate': doc.endTime }
            });
            
            // Aranan kullanıcının istatistiklerini güncelle
            await mongoose.model('User').findByIdAndUpdate(doc.callee, {
                $inc: { 
                    'callStats.totalCalls': 1,
                    'callStats.totalDuration': doc.duration,
                    [`callStats.${doc.callType}Calls`]: 1
                },
                $set: { 'callStats.lastCallDate': doc.endTime }
            });
        } catch (error) {
            console.error('Arama istatistikleri güncellenirken hata:', error);
        }
    }
});

module.exports = mongoose.model('Call', callSchema);
