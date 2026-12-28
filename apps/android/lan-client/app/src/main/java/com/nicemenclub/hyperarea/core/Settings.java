package com.nicemenclub.hyperarea.core;

import android.content.Context;
import android.content.SharedPreferences;

public final class Settings {

    private static final String PREFS_NAME = "HyperAreaSettings";
    private static final String KEY_USER_NAME = "userName";
    private static final String KEY_ABOUT = "about";
    private static final String KEY_IP = "ip";

    private static AppSettings current;
    private static SharedPreferences sharedPreferences;
    private static final Object lock = new Object();
    private static volatile boolean isInitialized = false;

    private Settings() {}

    public static void initialize(Context context) {
        if (isInitialized) return;
        synchronized (lock) {
            if (isInitialized) return;
            sharedPreferences = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            current = new AppSettings(context);
            load();
            setupObservers();
            isInitialized = true;
        }
    }

    public static AppSettings getCurrent() {
        if (!isInitialized) {
            throw new IllegalStateException("Settings must be initialized before use.");
        }
        return current;
    }

    // --- YENİ EKLENEN METOTLAR ---
    public static void setIp(String newIp) {
        if (current != null) {
            current.updateIp(newIp);
        }
    }

    public static void setUserName(String newUsername) {
        if (current != null) {
            current.updateUserName(newUsername);
        }
    }

    public static void setAbout(String newAbout) {
        if (current != null) {
            current.updateAbout(newAbout);
        }
    }
    // --- YENİ EKLENEN METOTLARIN SONU ---

    private static void load() {
        current.updateUserName(sharedPreferences.getString(KEY_USER_NAME, ""));
        current.updateAbout(sharedPreferences.getString(KEY_ABOUT, ""));
        current.updateIp(sharedPreferences.getString(KEY_IP, ""));
    }

    private static void setupObservers() {
        current.getUserName().observeForever(value -> saveString(KEY_USER_NAME, value));
        current.getAbout().observeForever(value -> saveString(KEY_ABOUT, value));
        current.getIp().observeForever(value -> saveString(KEY_IP, value));
    }

    private static void saveString(String key, String value) {
        if (sharedPreferences != null && value != null) {
            sharedPreferences.edit().putString(key, value).apply();
        }
    }
}