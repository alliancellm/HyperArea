const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      // Connection pool ayarları
      maxPoolSize: 10, // Maximum number of connections
      minPoolSize: 2,  // Minimum number of connections
      maxIdleTimeMS: 30000, // Close connections after 30 seconds of inactivity
      serverSelectionTimeoutMS: 5000, // Keep trying to send operations for 5 seconds
      socketTimeoutMS: 45000, // Close sockets after 45 seconds of inactivity
      retryWrites: true, // Retry failed writes
      retryReads: true,  // Retry failed reads
      // Heartbeat frequency
      heartbeatFrequencyMS: 10000, // Send a ping every 10 seconds
      // Connection timeout
      connectTimeoutMS: 10000, // Give up initial connection after 10 seconds
    });
    
    console.log(`MongoDB Bağlantısı Başarılı: ${conn.connection.host}`);
    
    // Connection pool bilgilerini güvenli şekilde al
    try {
        const poolSize = conn.connection.db?.serverConfig?.s?.options;
        if (poolSize) {
            console.log(`Connection Pool: Min=${poolSize.minPoolSize || 2}, Max=${poolSize.maxPoolSize || 10}`);
        } else {
            console.log(`Connection Pool: Min=2, Max=10 (default values)`);
        }
    } catch (err) {
        console.log(`Connection Pool: Min=2, Max=10 (default values)`);
    }
    
    // Connection event listeners
    mongoose.connection.on('connected', () => {
      console.log('MongoDB bağlantısı kuruldu');
    });
    
    mongoose.connection.on('error', (err) => {
      console.error('MongoDB bağlantı hatası:', err);
    });
    
    mongoose.connection.on('disconnected', () => {
      console.log('MongoDB bağlantısı kesildi');
    });
    
    // Graceful shutdown
    process.on('SIGINT', async () => {
      try {
        await mongoose.connection.close();
        console.log('MongoDB bağlantısı kapatıldı');
        process.exit(0);
      } catch (err) {
        console.error('MongoDB kapatma hatası:', err);
        process.exit(1);
      }
    });
    
  } catch (error) {
    console.error(`MongoDB bağlantı hatası: ${error.message}`);
    console.error('Stack trace:', error.stack);
    process.exit(1);
  }
};

module.exports = connectDB;