# HyperArea Server

HyperArea uygulaması için Node.js tabanlı backend server.

## Özellikler

### 🔐 Kimlik Doğrulama
- JWT tabanlı kimlik doğrulama
- Cihaz bazlı güvenlik
- RSA imza doğrulama

### 💬 Mesajlaşma
- End-to-end şifreli mesajlaşma
- Signal Protocol implementasyonu
- Gerçek zamanlı mesaj teslimi
- Mesaj durumu takibi (gönderildi, teslim edildi, okundu)

### 📞 Arama Sistemi
- **Sesli Arama**: Yüksek kaliteli ses iletişimi
- **Görüntülü Arama**: HD video iletişimi
- **WebRTC**: Peer-to-peer bağlantı
- **FCM Bildirimleri**: Arama bildirimleri
- **Arama Geçmişi**: Detaylı arama kayıtları
- **Arama İstatistikleri**: Kullanım analizi

### 🔔 Bildirimler
- Firebase Cloud Messaging (FCM)
- Push bildirimleri
- Arama bildirimleri
- Mesaj bildirimleri

### 🗄️ Veritabanı
- MongoDB ile veri saklama
- Redis ile cache ve session yönetimi
- Kullanıcı, mesaj, arama modelleri

## Kurulum

### Gereksinimler
- Node.js (v16 veya üzeri)
- MongoDB
- Redis
- Firebase projesi (FCM için)

### Adımlar

1. **Bağımlılıkları yükleyin:**
```bash
npm install
```

2. **Çevre değişkenlerini ayarlayın:**
`.env` dosyası oluşturun:
```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/hyperarea
REDIS_URL=redis://localhost:6379
JWT_SECRET=your_jwt_secret
FCM_SERVER_KEY=your_fcm_server_key
```

3. **Firebase yapılandırması:**
- `config/fcm-hyperarea.json` dosyasını Firebase Console'dan indirin
- Service account key'ini bu dosyaya yerleştirin

4. **Veritabanlarını başlatın:**
```bash
# MongoDB
mongod

# Redis
redis-server
```

5. **Sunucuyu başlatın:**
```bash
# Geliştirme modu
npm run dev

# Üretim modu
npm start
```

## API Endpoints

### Kimlik Doğrulama
- `POST /api/auth/register` - Kullanıcı kaydı
- `POST /api/auth/login` - Giriş
- `POST /api/auth/logout` - Çıkış

### Kullanıcılar
- `GET /api/users` - Kullanıcı listesi
- `GET /api/users/:id` - Kullanıcı detayı
- `PUT /api/users/:id` - Kullanıcı güncelleme

### Mesajlaşma
- `GET /api/chats` - Sohbet listesi
- `POST /api/chats` - Yeni sohbet
- `GET /api/messages/:chatId` - Mesaj listesi
- `POST /api/messages` - Mesaj gönderme

### Arama
- `GET /api/calls/history/:userId` - Arama geçmişi
- `GET /api/calls/stats/:userId` - Arama istatistikleri
- `GET /api/calls/settings/:userId` - Arama ayarları
- `PUT /api/calls/settings/:userId` - Arama ayarları güncelleme
- `GET /api/calls/device-support/:userId` - Cihaz desteği

## Socket.IO Events

### Mesajlaşma
- `newMessage` - Yeni mesaj
- `message_delivered` - Mesaj teslim edildi
- `messages_were_read` - Mesajlar okundu
- `typing_started` - Yazıyor başladı
- `typing_stopped` - Yazıyor durdu

### Arama
- `call-user` - Arama başlat
- `incoming-call` - Gelen arama
- `answer-made` - Arama kabul edildi
- `call-accepted` - Arama kabul edildi
- `call-rejected` - Arama reddedildi
- `call-ended` - Arama sonlandırıldı
- `ice-candidate` - ICE candidate değişimi
- `mute_toggle` - Mikrofon durumu
- `video_toggle` - Kamera durumu
- `call_state_update` - Arama durumu

### Kullanıcı Durumu
- `user_online` - Kullanıcı çevrimiçi
- `user_offline` - Kullanıcı çevrimdışı

## WebRTC Arama Akışı

1. **Arama Başlatma:**
   - Kullanıcı arama butonuna tıklar
   - `call-user` event'i gönderilir
   - Server arama kaydı oluşturur
   - Hedef kullanıcıya `incoming-call` gönderilir
   - FCM bildirimi gönderilir

2. **Arama Kabul/Red:**
   - Hedef kullanıcı kabul ederse `answer-made` gönderilir
   - Red ederse `call-rejected` gönderilir
   - Server arama kaydını günceller

3. **WebRTC Bağlantı:**
   - ICE candidate'lar değiştirilir
   - Peer-to-peer bağlantı kurulur
   - Ses/video akışı başlar

4. **Arama Sonlandırma:**
   - Herhangi bir taraf `call-ended` gönderir
   - Server arama kaydını sonlandırır
   - İstatistikler güncellenir

## Güvenlik

- Tüm API endpoint'leri JWT ile korunur
- Socket bağlantıları imza doğrulama ile güvenli
- Mesajlar end-to-end şifrelenir
- Cihaz bazlı kimlik doğrulama

## Performans

- Redis ile cache optimizasyonu
- MongoDB index'leri
- Socket.IO ile gerçek zamanlı iletişim
- FCM ile push bildirimleri

## Geliştirme

### Yeni Özellik Ekleme
1. Model oluşturun (`models/`)
2. Route'ları tanımlayın (`routes/`)
3. Controller'ları yazın (`controllers/`)
4. Socket event'lerini ekleyin (`services/socketService.js`)

### Test
```bash
npm test
```

### Linting
```bash
npm run lint
```

## Lisans

ISC License

## Destek

Herhangi bir sorun için issue açabilir veya pull request gönderebilirsiniz.
