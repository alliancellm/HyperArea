package com.nicemenclub.hyperarea.database.models;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "settings")
public class Setting {
    @PrimaryKey
    @NonNull
    public String key;
    public String value;
}