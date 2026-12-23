package com.nicemenclub.hyperarea.database.daos;

import androidx.room.Dao;
import androidx.room.Delete; // You need this import
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;
import androidx.room.Update;

import com.nicemenclub.hyperarea.database.models.Chat;
import java.util.List;

@Dao
public interface ChatDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void insertChat(Chat chat);

    @Update
    void updateChat(Chat chat);

    @Query("SELECT * FROM chats WHERE chatId = :chatId")
    Chat getChatById(String chatId);

    @Query("SELECT * FROM chats WHERE partnerUserId = :partnerUserId")
    Chat getChatByPartnerId(String partnerUserId);

    @Query("SELECT * FROM chats")
    List<Chat> getAllChats();

    // NEW: Add a delete method for a single Chat object
    @Delete
    void deleteChat(Chat chat);

    // If you want to delete by ID, you can use a Query
    @Query("DELETE FROM chats WHERE chatId = :chatId")
    void deleteChatById(String chatId);
}