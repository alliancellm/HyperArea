
using HyperArea.NetworkTools;
using HyperArea.Security;
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Windows.Forms;

namespace HyperArea.Core
{
    /// <summary>
    /// Uygulamanın ayarlarını temsil eden sınıf.
    /// </summary>
    /// 
    public class AppSettings : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        //device
        private string _selectedCameraID = "";
        private string _selectedMicID = "";
        private string _selectedSpeakerID = "";

        //personal
        private string _userName = "";
        private string _about = "";

        private string _selectedNetworkInterfaceIp = "";
        private string _userUID = SystemInfoHelper.GetUserSIDHASH();


        public string selectedMicID
        {
            get => _selectedMicID;
            set => SetProperty(ref _selectedMicID, value);
        }
        public string selectedSpeakerID
        {
            get => _selectedSpeakerID;
            set => SetProperty(ref _selectedSpeakerID, value);
        }
        public string selectedCameraID
        {
            get => _selectedCameraID;
            set => SetProperty(ref _selectedCameraID, value);
        }
        public string UserName
        {
            get => _userName;
            set => SetProperty(ref _userName, value);
        }
       
        public string About
        {
            get => _about;
            set => SetProperty(ref _about, value);
        }
        public string IP
        {
            get => _selectedNetworkInterfaceIp;
            set => SetProperty(ref _selectedNetworkInterfaceIp, value);
        }
        public string UserUID
        {
            get => _userUID;
            set => SetProperty(ref _userUID, value);
        }

        protected bool SetProperty<T>(ref T backingStore, T value, [CallerMemberName] string propertyName = "")
        {
            if (Equals(backingStore, value)) return false;

            backingStore = value;
            OnPropertyChanged(propertyName);
            return true;
        }

        protected void OnPropertyChanged([CallerMemberName] string propertyName = "")
        {
            // Bu metot her ayar değiştiğinde tetiklenir, loglamak için iyi bir yerdir.
            Logger.Info($"Ayar özelliği değiştirildi: '{propertyName}'");
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
        }
    }

    /// <summary>
    /// Ayarları yöneten sınıf.
    /// </summary>
    public static class Settings
    {
        public static string appDataPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"HyperArea");
        private static readonly string _dataFolderPath = Path.Combine(appDataPath, "data");
        private static readonly string _settingsFilePath;
        private static AppSettings _current;


        public static AppSettings Current
        {


            get { return _current; }
            private set
            {
                if (_current != null)
                {
                    _current.PropertyChanged -= OnSettingsChanged;
                }
                _current = value;
                if (_current != null)
                {
                    _current.PropertyChanged += OnSettingsChanged;
                }
            }
        }

        static Settings()
        {
            _settingsFilePath = Path.Combine(_dataFolderPath, "settings.json");
            Load();
        }

        public static void Load()
        {
            Logger.Info("Ayarlar yükleniyor...");
            Directory.CreateDirectory(_dataFolderPath);

            AppSettings settings;
            if (File.Exists(_settingsFilePath))
            {
                try
                {
                    Logger.Info($"Ayar dosyası bulundu, okunuyor: {_settingsFilePath}");
                    string json = File.ReadAllText(_settingsFilePath);
                    settings = JsonSerializer.Deserialize<AppSettings>(json);
                    Logger.Info("Ayarlar dosyadan başarıyla yüklendi.");



                      Logger.Info($"Yüklenen ayarlar... \n\nIP:{settings.IP}\nUserUID:{settings.UserUID}\nAbout:{settings.About}\nCamID:{settings.selectedCameraID}\nSpeakerID:{settings.selectedSpeakerID}\nMicID:{settings.selectedMicID}\n\n");

                }
                catch (Exception ex)
                {
                    Logger.Error(ex, "Ayarlar dosyası okunamadı. Varsayılan ayarlar yüklenecek.");
                    MessageBox.Show($"Ayarlar dosyası okunurken bir hata oluştu. Varsayılan ayarlar yüklendi.\n\nHata: {ex.Message}", "Ayar Yükleme Hatası", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    settings = new AppSettings();
                }
            }
            else
            {
                Logger.Info("Ayar dosyası bulunamadı, varsayılan ayarlar oluşturuluyor.");
                settings = new AppSettings();
            }

            Current = settings;

            if (!File.Exists(_settingsFilePath))
            {
                Logger.Info("İlk ayar dosyası oluşturuluyor...");
                Save();
            }
        }

        private static void OnSettingsChanged(object sender, PropertyChangedEventArgs e)
        {
            Logger.Info($"'{e.PropertyName}' ayarı değişti, değişiklikler diske kaydediliyor...");
            Save();
        }

        public static void Save()
        {
            try
            {
                var options = new JsonSerializerOptions { WriteIndented = true };
                string json = JsonSerializer.Serialize(Current, options);
                File.WriteAllText(_settingsFilePath, json);
                Logger.Info("Ayarlar başarıyla diske kaydedildi.");
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "Ayarlar kaydedilirken bir hata oluştu");
                MessageBox.Show($"Ayarlar kaydedilirken bir hata oluştu.\n\nHata: {ex.Message}", "Ayar Kaydetme Hatası", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}