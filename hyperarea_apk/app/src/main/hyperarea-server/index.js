const express = require('express');
const http = require('http');
const dotenv = require('dotenv');
const cors = require('cors');
const path = require('path');
const { Server } = require("socket.io");
const connectDB = require('./config/db');
const { connectRedis } = require('./config/redis');
const { initSocket } = require('./services/socketService');
const authRoutes = require('./routes/authRoutes');

const chatRoutes = require('./routes/chatRoutes'); 

// Çevre değişkenlerini yükle
dotenv.config();

// Veritabanı ve Redis bağlantıları
connectDB();
connectRedis();

const app = express();
const server = http.createServer(app);
const io = initSocket(server);

// Middleware'ler
app.use(cors()); // CORS'u etkinleştir
app.use(express.json()); // JSON body parser
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
    req.io = io;
    next();
});
app.use('/api/chats', chatRoutes);

// Yüklenen dosyaları statik olarak sun
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Ana Rota
app.get('/', (req, res) => {
    res.send('<h1>HyperServer#machine</h1>');
});

app.use('/api/auth', authRoutes);

app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/chats', require('./routes/chatRoutes'));
app.use('/api/messages', require('./routes/messageRoutes'));
app.use('/api/keys', require('./routes/keyRoutes'));
app.use('/api/calls', require('./routes/callRoutes')); // Arama route'ları

// Port ve Sunucuyu Başlatma
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Sunucu ${PORT} portunda başarıyla başlatıldı.`);
});
