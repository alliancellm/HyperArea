using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace HyperArea.Core
{
    public static class RemoteExplorer
    {
        public static string getDirectoryContent(string path)
        {
            try
            {
                var entries = new List<object>();

                // Klas�rleri ekle
                foreach (var dir in Directory.GetDirectories(path))
                {
                    var dirInfo = new DirectoryInfo(dir);
                    entries.Add(new
                    {
                        Name = dirInfo.Name,
                        Type = "folder",
                        Path = dirInfo.FullName,
                        LastModified = dirInfo.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss")
                    });
                }

                // Dosyalar� ekle
                foreach (var file in Directory.GetFiles(path))
                {
                    var fileInfo = new FileInfo(file);
                    entries.Add(new
                    {
                        Name = fileInfo.Name,
                        Type = "file",
                        Extension = fileInfo.Extension.ToLower(), // .txt, .jpg vs.
                        Path = fileInfo.FullName,
                        Size = fileInfo.Length,
                        LastModified = fileInfo.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss")
                    });
                }

                // Listeyi JSON'a �evir
                return JsonSerializer.Serialize(entries);
            }
            catch (Exception ex)
            {
                return  JsonSerializer.Serialize(new { error = ex.Message });
            }
        }

        public static string getDrives()
        {
            var drives = new List<object>();

            foreach (var drive in DriveInfo.GetDrives())
            {
                if (drive.IsReady && (drive.DriveType == DriveType.Fixed || drive.DriveType == DriveType.Removable))
                {
                    string name = drive.Name[0].ToString();
                    string label = drive.VolumeLabel;
                    string type = drive.DriveType == DriveType.Fixed ? "Yerel Disk" : "Harici Disk";

                    drives.Add(new
                    {
                        letter = name,
                        label = string.IsNullOrEmpty(label) ? type : $"{label}",
                        type = type,
                        usedSpace = drive.TotalSize - drive.AvailableFreeSpace,
                        totalSpace = drive.TotalSize,
                    });
                }
            }

            // S�r�c� verilerini JSON format�nda d�nd�r�yoruz
            return  JsonSerializer.Serialize(drives);
        }

    }
}
