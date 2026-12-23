package com.nicemenclub.hyperarea.database;

import androidx.room.Database;
import androidx.room.RoomDatabase;

import com.nicemenclub.hyperarea.database.daos.ChatDao;
import com.nicemenclub.hyperarea.database.daos.MessageDao;
import com.nicemenclub.hyperarea.database.models.Chat;
import com.nicemenclub.hyperarea.database.models.Message;

@Database(entities = {Chat.class, Message.class}, version = 1, exportSchema = false)
public abstract class MessageDatabase extends RoomDatabase {
    public abstract ChatDao chatDao();
    public abstract MessageDao messageDao();
}