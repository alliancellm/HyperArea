package com.nicemenclub.hyperarea.core;

import java.util.concurrent.ConcurrentLinkedQueue;

public class MessageQueue {
    // Mesajları güvenli bir şekilde saklamak için ConcurrentLinkedQueue kullanıyoruz.
    private static ConcurrentLinkedQueue<String> queue = new ConcurrentLinkedQueue<>();

    public static void addMessage(String encryptedMessage) {
        queue.add(encryptedMessage);
    }

    public static String pollMessage() {
        return queue.poll();
    }
}
