package com.nicemenclub.hyperarea.connection;

import com.google.gson.annotations.SerializedName; /**
 * C# 'public class MessageDto' sınıfının Java karşılığı.
 * JSON serileştirme/deserileştirme işlemlerinde tutarlılık için alanlara @SerializedName eklenmiştir.
 */
public class MessageDto {

    @SerializedName("id")
    private String id;

    @SerializedName("content")
    private String content;

    @SerializedName("time")
    private String time;

    @SerializedName("sender")
    private String sender;

    @SerializedName("status")
    private String status;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public String getTime() {
        return time;
    }

    public void setTime(String time) {
        this.time = time;
    }

    public String getSender() {
        return sender;
    }

    public void setSender(String sender) {
        this.sender = sender;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }
}
