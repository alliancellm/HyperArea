package com.nicemenclub.hyperarea.database;

import androidx.room.Database;
import androidx.room.RoomDatabase;

import com.nicemenclub.hyperarea.database.daos.SettingsDao;
import com.nicemenclub.hyperarea.database.models.Setting;

@Database(entities = {Setting.class}, version = 1, exportSchema = false)
public abstract class SettingsDatabase extends RoomDatabase {
    public abstract SettingsDao settingsDao();
}