package com.nicemenclub.hyperarea.connection;

import com.nicemenclub.hyperarea.core.Logger;

import java.io.IOException;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Diğer cihazlara asenkron olarak TCP mesajları gönderen yardımcı sınıf.
 */
public final class TcpClientManager {
    private static final String TAG = "TcpClient";
    private static final ExecutorService networkExecutor = Executors.newCachedThreadPool();

    private TcpClientManager() {}

    /**
     * Belirtilen IP ve Porta asenkron olarak bir mesaj gönderir.
     * @param ipAddress Hedef IP adresi.
     * @param port Hedef port numarası.
     * @param message Gönderilecek metin mesajı.
     * @return İşlemin sonucunu içeren bir CompletableFuture.
     */
    public static CompletableFuture<Boolean> sendAsync(String ipAddress, int port, String message) {
        return CompletableFuture.supplyAsync(() -> {
            try (Socket client = new Socket(ipAddress, port);
                 OutputStream stream = client.getOutputStream()) {

                byte[] dataBytes = message.getBytes(StandardCharsets.UTF_8);

                // Mesajın uzunluğunu 4 byte'lık bir byte dizisine çevir (Big-Endian).
                byte[] dataLengthBytes = ByteBuffer.allocate(4).putInt(dataBytes.length).array();

                // Önce uzunluğu, sonra mesajı gönder.
                stream.write(dataLengthBytes);
                stream.write(dataBytes);
                stream.flush();

                Logger.i(TAG, String.format("Mesaj '%s:%d' adresine başarıyla gönderildi (%d bytes).", ipAddress, port, dataBytes.length));
                return true;

            } catch (IOException ex) {
                Logger.e(TAG, String.format("'%s:%d' adresine gönderilirken hata oluştu.", ipAddress, port), ex);
                // Hata durumunda exception fırlat, .exceptionally() bloğu yakalayacak.
                throw new RuntimeException(ex);
            }
        }, networkExecutor).exceptionally(ex -> {
            // supplyAsync içindeki kod bir exception fırlattığında bu blok çalışır ve false döner.
            return false;
        });
    }
}