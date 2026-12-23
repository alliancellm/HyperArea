package com.nicemenclub.hyperarea.database.daos;

import androidx.room.Dao;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;
import com.nicemenclub.hyperarea.database.models.Setting;
import java.util.List;
import androidx.lifecycle.LiveData;

@Dao
public interface SettingsDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void insertSetting(Setting setting);

    @Query("SELECT * FROM settings WHERE key = :key LIMIT 1")
    Setting getSetting(String key);

    @Query("SELECT * FROM settings")
    List<Setting> getAllSettings();
}