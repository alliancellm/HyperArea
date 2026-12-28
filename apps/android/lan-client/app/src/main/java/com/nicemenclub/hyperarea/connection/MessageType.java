package com.nicemenclub.hyperarea.connection;

/**
 * TCP üzerinden gönderilen mesajların türünü belirtir.
 * Java enum'ları C#'dakinden daha yeteneklidir, bu nedenle byte değerlerini bir alan ve constructor ile saklarız.
 */
public enum MessageType {
    /**
     * Karşılığında bir Response beklenen bir istektir.
     */
    Request((byte) 0x01),

    /**
     * Bir Request'e karşılık gönderilen cevaptır.
     */
    Response((byte) 0x02),

    /**
     * Cevap beklenmeyen, "ateşle ve unut" türünde bir olay/akış mesajıdır.
     */
    Event((byte) 0x03);

    private final byte value;

    MessageType(byte value) {
        this.value = value;
    }

    public byte getValue() {
        return value;
    }

    public static MessageType fromValue(byte value) {
        for (MessageType type : MessageType.values()) {
            if (type.value == value) {
                return type;
            }
        }
        return null; // veya IllegalArgumentException fırlatılabilir
    }
}
