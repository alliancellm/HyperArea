package com.nicemenclub.hyperarea.core;

import android.content.Context;
import androidx.lifecycle.LiveData;
import androidx.lifecycle.MutableLiveData;

/**
 * Uygulamanın ayarlarını temsil eden veri sınıfı.
 */
public class AppSettings {

    private final MutableLiveData<String> selectedCameraID = new MutableLiveData<>("");
    private final MutableLiveData<String> selectedMicID = new MutableLiveData<>("");
    private final MutableLiveData<String> selectedSpeakerID = new MutableLiveData<>("");
    private final MutableLiveData<String> userName = new MutableLiveData<>("");
    private final MutableLiveData<String> about = new MutableLiveData<>("");
    private final MutableLiveData<String> ip = new MutableLiveData<>("");
    private final MutableLiveData<String> userUID = new MutableLiveData<>();

    public AppSettings(Context context) {
        // UID'yi bir kere oluştur ve LiveData'ya set et.
        userUID.setValue(SystemInfoHelper.getDeviceIdentifierHash(context));
    }

    public LiveData<String> getSelectedCameraID() { return selectedCameraID; }
    public LiveData<String> getSelectedMicID() { return selectedMicID; }
    public LiveData<String> getSelectedSpeakerID() { return selectedSpeakerID; }
    public LiveData<String> getUserName() { return userName; }
    public LiveData<String> getAbout() { return about; }
    public LiveData<String> getIp() { return ip; }
    public LiveData<String> getUserUID() { return userUID; }

    // Ayarları güncellemek için package-private metotlar.
    void updateSelectedCameraID(String value) { selectedCameraID.postValue(value); }
    void updateSelectedMicID(String value) { selectedMicID.postValue(value); }
    void updateSelectedSpeakerID(String value) { selectedSpeakerID.postValue(value); }
    void updateUserName(String value) { userName.postValue(value); }
    void updateAbout(String value) { about.postValue(value); }
    void updateIp(String value) { ip.postValue(value); }
}