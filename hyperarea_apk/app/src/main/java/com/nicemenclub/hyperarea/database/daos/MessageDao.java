package com.nicemenclub.hyperarea.database.daos;

import androidx.room.Dao;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;
import androidx.room.Update;

import com.nicemenclub.hyperarea.database.models.Message;
import java.util.List;

@Dao
public interface MessageDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void insertMessage(Message message);

    @Update
    void updateMessage(Message message);

    // MessageDao.java içine bu YENİ @Query'yi ekle
    @Query("SELECT * FROM messages ORDER BY timestamp ASC")
    List<Message> getAllMessages();
    @Query("SELECT * FROM messages WHERE chatId = :chatId ORDER BY timestamp DESC LIMIT :limit OFFSET :offset")
    List<Message> getMessagesForChat(String chatId, int limit, int offset);

    @Query("SELECT * FROM messages WHERE messageId = :messageId")
    Message getMessageById(String messageId);

    @Query("UPDATE messages SET status = :newStatus WHERE messageId = :messageId")
    void updateMessageStatus(String messageId, String newStatus);
}