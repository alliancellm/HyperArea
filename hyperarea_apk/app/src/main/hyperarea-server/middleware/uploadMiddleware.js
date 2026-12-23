const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Yüklemelerin kaydedileceği klasörü belirle ve yoksa oluştur
const uploadDir = 'uploads/';
if (!fs.existsSync(uploadDir)){
    fs.mkdirSync(uploadDir);
}

// Dosya depolama ayarları
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    // Dosya adını benzersiz yapmak için tarih ve rastgele bir sayı ekle
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

// Dosya türü filtresi (sadece resimlere izin vermek için örnek)
const fileFilter = (req, file, cb) => {
    // Şimdilik her dosyayı kabul edelim, daha sonra kısıtlanabilir
    cb(null, true);
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 1024 * 1024 * 10 // 10 MB limit
  },
  fileFilter: fileFilter
});

module.exports = upload;