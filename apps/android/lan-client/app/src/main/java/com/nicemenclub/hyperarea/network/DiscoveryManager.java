package com.nicemenclub.hyperarea.network;

import android.content.Context;
import android.net.wifi.WifiManager;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.TypeAdapter;
import com.google.gson.stream.JsonReader;
import com.google.gson.stream.JsonWriter;
import com.nicemenclub.hyperarea.core.ClientConfig;
import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.core.Settings;
import com.nicemenclub.hyperarea.core.SystemInfoHelper;
import com.nicemenclub.hyperarea.network.discovery.DiscoveryMessage;

import java.io.Closeable;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class DiscoveryManager implements Closeable {
    private static final String TAG = "DiscoveryManager";
    private DatagramSocket udpSocket;
    private volatile boolean listening;
    private ScheduledExecutorService scheduler;
    private final InetAddress broadcastAddress;
    private WifiManager.MulticastLock multicastLock;
    private static final long BROADCAST_INTERVAL_SECONDS = 1;
    private static final Gson gson;

    static {
        gson = new GsonBuilder()
                .registerTypeAdapter(DiscoveryMessage.MessageType.class, new MessageTypeAdapter())
                .create();
    }

    public DiscoveryManager(Context context, String localIpAddressStr) throws IOException {
        InetAddress localIpAddress = InetAddress.getByName(localIpAddressStr);
        this.broadcastAddress = SystemInfoHelper.getBroadcastAddress(localIpAddress);

        udpSocket = new DatagramSocket(null);
        udpSocket.setReuseAddress(true);
        udpSocket.setBroadcast(true);
        udpSocket.bind(new InetSocketAddress(NetworkConfig.DISCOVERY_PORT));

        WifiManager wifi = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifi != null) {
            multicastLock = wifi.createMulticastLock("hyperAreaMulticastLock");
            multicastLock.setReferenceCounted(true);
        }

        this.scheduler = Executors.newSingleThreadScheduledExecutor();
    }

    public void startListening() {
        if (listening) return;
        listening = true;

        if (multicastLock != null && !multicastLock.isHeld()) {
            multicastLock.acquire();
            Logger.i(TAG, "Multicast kilidi alındı. Gelen yayınlar artık dinlenebilir.");
        }

        new Thread(() -> {
            byte[] buffer = new byte[4096];
            while (listening) {
                try {
                    DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                    udpSocket.receive(packet);
                    String msgJson = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                    DiscoveryMessage msg = gson.fromJson(msgJson, DiscoveryMessage.class);

                    if (msg == null || msg.UID == null || msg.UID.equals(ClientConfig.getUserUID())) {
                        continue;
                    }
                    processIncomingMessage(msg, (InetSocketAddress) packet.getSocketAddress(), msgJson);
                } catch (SocketException se) {
                    if (listening) Logger.e(TAG, "Soket hatası!", se);
                } catch (Exception e) {
                    if (listening) Logger.e(TAG, "Dinleme döngüsünde hata!", e);
                }
            }
        }).start();

        scheduler.scheduleAtFixedRate(this::broadcastHello, 0, BROADCAST_INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    private void processIncomingMessage(DiscoveryMessage message, InetSocketAddress remoteAddress, String rawJson) {
        if (message.Type == null) {
            if (message.IpAddress != null && !message.IpAddress.isEmpty()) {
                Logger.w(TAG, "Gelen mesajda 'Type' alanı yok ama 'IpAddress' var. Mesaj 'Hello' olarak kabul ediliyor.");
                message.Type = DiscoveryMessage.MessageType.Hello;
            } else {
                Logger.w(TAG, "Gelen keşif mesajında 'Type' alanı yok ve anlaşılamadı. Yoksayılıyor. JSON: " + rawJson);
                return;
            }
        }

        switch (message.Type) {
            case Hello:
                handleHelloMessage(message);
                break;
            case QueryInfo:
                handleQueryInfoMessage(remoteAddress);
                break;
            case InfoResponse:
                handleInfoResponseMessage(message);
                break;
            case InfoUpdate:
                handleInfoUpdateMessage(message);
                break;
        }
    }

    private void handleHelloMessage(DiscoveryMessage message) {
        DeviceInfo existingDevice = DeviceInfoList.getDeviceInfoByUID(message.UID);

        if (existingDevice == null) {
            Logger.i(TAG, String.format("Yeni cihaz keşfedildi (UID: %s, IP: %s). Bilgi sorgulanıyor...", message.UID, message.IpAddress));

            DeviceInfo tempDevice = new DeviceInfo();
            tempDevice.setUID(message.UID);
            tempDevice.setIpAddress(message.IpAddress);
            tempDevice.setOnline(true);
            tempDevice.setLastSeen(new Date());
            DeviceInfoList.addOrUpdateDeviceInfo(tempDevice,false);

            try {
                InetAddress targetIp = InetAddress.getByName(message.IpAddress);
                sendQueryInfo(new InetSocketAddress(targetIp, NetworkConfig.DISCOVERY_PORT));
            } catch (IOException e) {
                Logger.e(TAG, "QueryInfo gönderilirken IP adresi çözümlenemedi: " + message.IpAddress, e);
            }
        } else {
            existingDevice.setOnline(true);
            existingDevice.setLastSeen(new Date());
            existingDevice.setIpAddress(message.IpAddress);
            DeviceInfoList.addOrUpdateDeviceInfo(existingDevice,false);
        }
    }

    private void handleQueryInfoMessage(InetSocketAddress remoteAddress) {
        DiscoveryMessage response = new DiscoveryMessage(DiscoveryMessage.MessageType.InfoResponse);
        response.UserName = Settings.getCurrent().getUserName().getValue();
        response.About = Settings.getCurrent().getAbout().getValue();
        response.PublicKey = ClientConfig.getRsaPublicKey();
        response.IpAddress = Settings.getCurrent().getIp().getValue();
        sendMessage(response, remoteAddress);
    }

    private void handleInfoResponseMessage(DiscoveryMessage message) {
        Logger.i(TAG, String.format("'%s' cihazından tam bilgi yanıtı alındı.", message.UserName));
        DeviceInfo fullDevice = new DeviceInfo();
        fullDevice.setUID(message.UID);
        fullDevice.setUserName(message.UserName);
        fullDevice.setAbout(message.About);
        fullDevice.setPublicKey(message.PublicKey);
        fullDevice.setIpAddress(message.IpAddress);
        DeviceInfoList.addOrUpdateDeviceInfo(fullDevice,true);
    }

    private void handleInfoUpdateMessage(DiscoveryMessage message) {
        DeviceInfo deviceToUpdate = DeviceInfoList.getDeviceInfoByUID(message.UID);
        if (deviceToUpdate == null) return;

        boolean updated = false;
        if ("UserName".equals(message.PropertyName)) {
            deviceToUpdate.setUserName(message.NewValue);
            updated = true;
        } else if ("About".equals(message.PropertyName)) {
            deviceToUpdate.setAbout(message.NewValue);
            updated = true;
        }
        if (updated) {
            DeviceInfoList.addOrUpdateDeviceInfo(deviceToUpdate,true);
        }
    }

    public void broadcastInfoUpdate(String propertyName, String newValue) {
        DiscoveryMessage updateMessage = new DiscoveryMessage(DiscoveryMessage.MessageType.InfoUpdate);
        updateMessage.PropertyName = propertyName;
        updateMessage.NewValue = newValue;
        sendMessage(updateMessage, new InetSocketAddress(this.broadcastAddress, NetworkConfig.DISCOVERY_PORT));
    }

    private void broadcastHello() {
        DiscoveryMessage hello = new DiscoveryMessage(DiscoveryMessage.MessageType.Hello);
        hello.IpAddress = Settings.getCurrent().getIp().getValue();
        sendMessage(hello, new InetSocketAddress(this.broadcastAddress, NetworkConfig.DISCOVERY_PORT));
    }

    private void sendQueryInfo(InetSocketAddress targetAddress) {
        DiscoveryMessage query = new DiscoveryMessage(DiscoveryMessage.MessageType.QueryInfo);
        sendMessage(query, targetAddress);
    }

    private void sendMessage(DiscoveryMessage message, InetSocketAddress target) {
        message.UID = ClientConfig.getUserUID();
        try {
            if (udpSocket == null || udpSocket.isClosed()) {
                udpSocket = new DatagramSocket(null);
                udpSocket.setReuseAddress(true);
                udpSocket.setBroadcast(true);
                udpSocket.bind(new InetSocketAddress(NetworkConfig.DISCOVERY_PORT));
            }

            byte[] bytes = gson.toJson(message).getBytes(StandardCharsets.UTF_8);
            DatagramPacket packet = new DatagramPacket(bytes, bytes.length, target);
            udpSocket.send(packet);
            Logger.i(TAG, "Mesaj gönderildi: " + target.getAddress().getHostAddress());
        } catch (Exception e) {
            Logger.e(TAG, "Mesaj gönderilemedi: " + target.getAddress().getHostAddress(), e);
        }
    }


    @Override
    public void close() {
        listening = false;
        if (scheduler != null) scheduler.shutdownNow();
        if (udpSocket != null) udpSocket.close();

        if (multicastLock != null && multicastLock.isHeld()) {
            multicastLock.release();
            Logger.i(TAG, "Multicast kilidi serbest bırakıldı.");
        }
        Logger.i(TAG, "DiscoveryManager kaynakları temizlendi.");
    }

    public static class MessageTypeAdapter extends TypeAdapter<DiscoveryMessage.MessageType> {
        @Override
        public void write(JsonWriter out, DiscoveryMessage.MessageType value) throws IOException {
            if (value == null) {
                out.nullValue();
            } else {
                out.value(value.ordinal());
            }
        }

        @Override
        public DiscoveryMessage.MessageType read(JsonReader in) throws IOException {
            if (in.peek() == com.google.gson.stream.JsonToken.NULL) {
                in.nextNull();
                return null;
            }
            int ordinal = in.nextInt();
            if (ordinal >= 0 && ordinal < DiscoveryMessage.MessageType.values().length) {
                return DiscoveryMessage.MessageType.values()[ordinal];
            }
            return null;
        }
    }
}