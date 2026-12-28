package com.nicemenclub.hyperarea.network;

import com.google.gson.annotations.SerializedName;

import java.util.Date;

public class DeviceInfo {
    @SerializedName("IpAddress") // JS'in beklediği isim
    private String ipAddress;

    @SerializedName("UserName") // JS'in beklediği isim
    private String userName;

    @SerializedName("About") // JS'in beklediği isim
    private String about;

    @SerializedName("UID") // JS'in beklediği isim
    private String uid;

    @SerializedName("PublicKey") // JS'in beklediği isim
    private String publicKey;

    @SerializedName("LastSeen") // JS'in beklediği isim
    private Date lastSeen;

    @SerializedName("IsOnline") // JS'in beklediği isim
    private boolean isOnline;
    public DeviceInfo() {
        this.lastSeen = new Date();
        this.isOnline = false;
    }

    public String getIpAddress() { return ipAddress; }
    public void setIpAddress(String ipAddress) { this.ipAddress = ipAddress; }
    public String getUserName() { return userName; }
    public void setUserName(String userName) { this.userName = userName; }
    public String getAbout() { return about; }
    public void setAbout(String about) { this.about = about; }
    public String getUID() { return uid; }
    public void setUID(String uid) { this.uid = uid; }
    public String getPublicKey() { return publicKey; }
    public void setPublicKey(String publicKey) { this.publicKey = publicKey; }
    public Date getLastSeen() { return lastSeen; }
    public void setLastSeen(Date lastSeen) { this.lastSeen = lastSeen; }
    public boolean isOnline() { return isOnline; }
    public void setOnline(boolean online) { isOnline = online; }
}