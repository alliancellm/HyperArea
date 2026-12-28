package com.nicemenclub.hyperarea.network;

import com.nicemenclub.hyperarea.core.ClientConfig;
import com.nicemenclub.hyperarea.core.Logger;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public final class DeviceInfoList {
    private static final String TAG = "DeviceInfoList";
    private static final Map<String, DeviceInfo> deviceInfoMap = new ConcurrentHashMap<>();
    private static final Object listLock = new Object();
    private static ScheduledExecutorService onlineStatusScheduler;
    private static final double OFFLINE_THRESHOLD_SECONDS = 3;

    public interface OnListUpdatedListener {
        void onListUpdated();
    }
    private static final List<OnListUpdatedListener> onListUpdatedListeners = Collections.synchronizedList(new ArrayList<>());

    static {
        initializeOnlineStatusTimer();
    }

    private DeviceInfoList() {}

    private static void initializeOnlineStatusTimer() {
        if (onlineStatusScheduler != null) onlineStatusScheduler.shutdownNow();
        onlineStatusScheduler = Executors.newSingleThreadScheduledExecutor();
        Runnable timerTask = () -> {
            try {
                checkOnlineStatuses();
            } catch (Exception ex) {
                Logger.e(TAG, "Online durum kontrolü hatası", ex);
            }
        };
        onlineStatusScheduler.scheduleAtFixedRate(timerTask, 2, 2, TimeUnit.SECONDS);
    }

    public static void addOnListUpdatedListener(OnListUpdatedListener listener) {
        if (!onListUpdatedListeners.contains(listener)) {
            onListUpdatedListeners.add(listener);
        }
    }

    public static void removeOnListUpdatedListener(OnListUpdatedListener listener) {
        onListUpdatedListeners.remove(listener);
    }

    private static void notifyListUpdated() {
        new ArrayList<>(onListUpdatedListeners).forEach(OnListUpdatedListener::onListUpdated);
    }

    public static List<DeviceInfo> getDeviceInfoList() {
        return new ArrayList<>(deviceInfoMap.values());
    }

    public static void addOrUpdateDeviceInfo(DeviceInfo value, boolean forceNotify) {
        if (value == null || value.getUID() == null || value.getUID().trim().isEmpty()) return;

        boolean listChanged = false;
        synchronized (listLock) {
            DeviceInfo existing = deviceInfoMap.get(value.getUID());
            if (existing != null) {
                existing.setIpAddress(value.getIpAddress());
                if (value.getUserName() != null) existing.setUserName(value.getUserName());
                if (value.getPublicKey() != null) existing.setPublicKey(value.getPublicKey());
                if(!existing.isOnline()) listChanged = true; // offline'dan online'a geçti
                existing.setOnline(true);
                existing.setLastSeen(new Date());
            } else {
                value.setOnline(true);
                value.setLastSeen(new Date());
                deviceInfoMap.put(value.getUID(), value);
                listChanged = true;
                Logger.i(TAG, "Yeni cihaz eklendi: " + value.getUserName());
            }
        }
        if (listChanged || forceNotify) notifyListUpdated();
    }


    public static DeviceInfo getDeviceInfoByUID(String uid) {
        return deviceInfoMap.get(uid);
    }

    public static String getIpByUID(String uid) {
        DeviceInfo device = getDeviceInfoByUID(uid);
        return (device != null) ? device.getIpAddress() : null;
    }

    public static String getPublicKeyByUID(String uid) {
        DeviceInfo device = getDeviceInfoByUID(uid);
        return (device != null) ? device.getPublicKey() : null;
    }

    public static String getUserNameByUID(String uid) {
        DeviceInfo device = getDeviceInfoByUID(uid);
        return (device != null) ? device.getUserName() : null;
    }

    public static void checkOnlineStatuses() {
        boolean statusChanged = false;
        long now = System.currentTimeMillis();

        synchronized (listLock) {
            for (DeviceInfo device : deviceInfoMap.values()) {
                if (ClientConfig.getUserUID().equals(device.getUID())) continue;
                if (device.isOnline()) {
                    long diff = now - device.getLastSeen().getTime();
                    if (diff > OFFLINE_THRESHOLD_SECONDS * 1000) {
                        device.setOnline(false);
                        statusChanged = true;
                        Logger.i(TAG, "Cihaz çevrimdışı oldu: " + device.getUserName());
                    }
                }
            }
        }
        if (statusChanged) notifyListUpdated();
    }
}