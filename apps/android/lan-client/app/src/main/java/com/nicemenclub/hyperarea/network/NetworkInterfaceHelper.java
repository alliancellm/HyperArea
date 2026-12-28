package com.nicemenclub.hyperarea.network;

import com.google.gson.annotations.SerializedName;
import com.nicemenclub.hyperarea.core.Logger;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class NetworkInterfaceHelper {

    /**
     * GÜNCELLENDİ: Alan adları, JavaScript'in beklediği formatla
     * eşleşmesi için @SerializedName ek açıklamaları ile güncellendi.
     */
    public static class NetworkInterfaceInfo {
        @SerializedName("Description")
        private String description;

        @SerializedName("IpAddress")
        private String ipAddress;

        // getDisplayText metodu JSON'a çevrilmeyeceği için DisplayText adında bir alan ekliyoruz.
        @SerializedName("DisplayText")
        private String displayText;

        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }

        public String getIpAddress() { return ipAddress; }
        public void setIpAddress(String ipAddress) { this.ipAddress = ipAddress; }

        public String getDisplayText() { return displayText; }
        public void setDisplayText(String displayText) { this.displayText = displayText; }
    }

    public List<NetworkInterfaceInfo> getActiveNetworkInterfaces() {
        List<NetworkInterfaceInfo> interfaceList = new ArrayList<>();
        try {
            List<NetworkInterface> networkInterfaces = Collections.list(NetworkInterface.getNetworkInterfaces());
            for (NetworkInterface ni : networkInterfaces) {
                if (ni.isUp() && !ni.isLoopback() && !ni.isVirtual()) {
                    InetAddress ipv4Address = getIPv4Address(ni);
                    if (ipv4Address != null) {
                        NetworkInterfaceInfo info = new NetworkInterfaceInfo();
                        String desc = ni.getDisplayName() != null ? ni.getDisplayName() : "";
                        String ip = ipv4Address.getHostAddress();

                        info.setDescription(desc);
                        info.setIpAddress(ip);
                        info.setDisplayText(String.format("%s (%s)", desc, ip)); // DisplayText alanını doldur

                        interfaceList.add(info);
                    }
                }
            }
        } catch (SocketException ex) {
            Logger.e("NetworkHelper", "Ağ arayüzleri alınırken hata oluştu.", ex);
        }
        return interfaceList;
    }

    private InetAddress getIPv4Address(NetworkInterface ni) {
        List<InetAddress> addresses = Collections.list(ni.getInetAddresses());
        for (InetAddress address : addresses) {
            if (!address.isLoopbackAddress() && address instanceof Inet4Address) {
                return address;
            }
        }
        return null;
    }
}