package com.nicemenclub.hyperarea.core;

import android.annotation.SuppressLint;
import android.content.Context;
import android.provider.Settings;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.List;

public final class SystemInfoHelper {

    private SystemInfoHelper() {}

    public static String getLocalIPAddress() {
        Logger.i("SystemInfoHelper", "Yerel IP adresi tespit ediliyor...");
        try {
            List<NetworkInterface> interfaces = Collections.list(NetworkInterface.getNetworkInterfaces());
            for (NetworkInterface intf : interfaces) {
                if (!intf.isUp() || intf.isLoopback() || intf.isVirtual()) continue;

                for (InetAddress addr : Collections.list(intf.getInetAddresses())) {
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ipAddress = addr.getHostAddress();
                        if (ipAddress != null && (ipAddress.startsWith("192.168.") || ipAddress.startsWith("10.") || ipAddress.startsWith("172."))) {
                            Logger.i("SystemInfoHelper", "Yerel IP adresi bulundu: " + ipAddress);
                            return ipAddress;
                        }
                    }
                }
            }
        } catch (SocketException ex) {
            Logger.e("SystemInfoHelper", "IP adresi alınamadı.", ex);
        }
        Logger.w("SystemInfoHelper", "Uygun bir yerel IP adresi bulunamadı. Varsayılan IP'ye dönülüyor.");
        return "127.0.0.1"; // fallback
    }


    /**
     * Verilen yerel IP adresi için ağın broadcast adresini bulur.
     * <p>
     * Bu metot, öncelikle Android sisteminden broadcast adresini almayı dener.
     * Eğer sistem bu bilgiyi sağlamazsa (bazı cihazlarda null dönebilir),
     * adresi ağ maskesini (prefix length) kullanarak manuel olarak hesaplar.
     *
     * @param localIp Cihazın yerel IPv4 adresi.
     * @return Broadcast InetAddress nesnesi veya herhangi bir hata durumunda null.
     */
    @Nullable
    public static InetAddress getBroadcastAddress(@NonNull InetAddress localIp) {
        // Girdi Kontrolü: Geçersiz IP adreslerini en başta ele al
        if (localIp.isLoopbackAddress() || !(localIp instanceof Inet4Address)) {
            Logger.w("System Info Helper","getBroadcastAddress: Geçersiz veya döngüsel bir IP adresi sağlandı: " + localIp.getHostAddress());
            return null;
        }

        try {
            NetworkInterface networkInterface = NetworkInterface.getByInetAddress(localIp);
            // IP’nin arayüzü yoksa veya inaktifse, aktif bir arayüz seç
            if (networkInterface == null || !networkInterface.isUp()) {
                Logger.w("System Info Helper", "Verilen IP için ağ arayüzü bulunamadı veya inaktif: " + localIp.getHostAddress());

                // Aktif ve özel IP bloklu ilk IPv4 arayüzünü al
                List<NetworkInterface> interfaces = Collections.list(NetworkInterface.getNetworkInterfaces());
                for (NetworkInterface intf : interfaces) {
                    if (!intf.isUp() || intf.isLoopback() || intf.isVirtual()) continue;
                    for (InetAddress addr : Collections.list(intf.getInetAddresses())) {
                        if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                            String ip = addr.getHostAddress();
                            if (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")) {
                                networkInterface = intf;
                                localIp = addr;
                                Logger.i("System Info Helper", "Fallback olarak aktif IP bulundu: " + ip);
                                com.nicemenclub.hyperarea.core.Settings.setIp(ip);
                                break;
                            }
                        }
                    }
                    if (networkInterface != null) break;
                }
            }



            // Eşleşen Arayüz Adresini Bul
            for (InterfaceAddress ifaceAddr : networkInterface.getInterfaceAddresses()) {
                if (ifaceAddr.getAddress().equals(localIp)) {

                    // Öncelik: Sistemden broadcast adresini almayı dene
                    InetAddress broadcast = ifaceAddr.getBroadcast();
                    if (broadcast != null) {
                        Logger.i("System Info Helper", "Broadcast adresi sistemden başarıyla alındı: " + broadcast.getHostAddress());
                        return broadcast;
                    }

                    // Yedek Plan: Sistem null dönerse manuel hesapla
                    Logger.w("System Info Helper","Sistem broadcast adresi vermedi, manuel hesaplama yapılıyor...");

                    byte[] ipBytes = localIp.getAddress();
                    short prefixLength = ifaceAddr.getNetworkPrefixLength();
                    int mask = -1 << (32 - prefixLength);

                    byte[] broadcastBytes = new byte[4];
                    for (int i = 0; i < 4; i++) {
                        broadcastBytes[i] = (byte) (ipBytes[i] | ~((byte) (mask >> (24 - i * 8))));
                    }

                    InetAddress calculatedBroadcast = InetAddress.getByAddress(broadcastBytes);
                    Logger.i("System Info Helper", "Broadcast adresi manuel olarak hesaplandı: " + calculatedBroadcast.getHostAddress());
                    return calculatedBroadcast;
                }
            }
            Logger.w("System Info Helper", "getBroadcastAddress: Verilen IP için eşleşen arayüz bulunamadı.");

        } catch (Exception e) {
            Logger.e("System Info Helper", "getBroadcastAddress: Broadcast adresi alınırken bir istisna oluştu.", e);
        }

        // Hiçbir yöntem işe yaramazsa null dön
        return null;
    }


    @SuppressLint("HardwareIds")
    public static String getDeviceIdentifierHash(Context context) {
        Logger.i("SystemInfoHelper", "Android cihaz kimliği hash'i oluşturuluyor...");
        try {
            String androidId = Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ANDROID_ID);
            if (androidId == null || androidId.isEmpty()) {
                Logger.w("SystemInfoHelper", "ANDROID_ID alınamadı.");
                return "";
            }

            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] hash = md.digest(androidId.getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString();
        } catch (Exception e) {
            Logger.e("SystemInfoHelper", "Cihaz kimliği hash'i oluşturulurken hata.", e);
            return "";
        }
    }
}