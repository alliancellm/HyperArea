package com.nicemenclub.hyperarea.connection;

import com.nicemenclub.hyperarea.core.Logger;
import com.nicemenclub.hyperarea.network.NetworkConfig;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/**
 * Gelen TCP bağlantılarını dinleyen ve mesajları işleyen sunucu sınıfı.
 */
public class TcpServer implements Closeable {

    private static final String TAG = "TcpServer";
    private ServerSocket serverSocket;
    private ExecutorService serverExecutor;
    private ExecutorService clientHandlerExecutor;

    @FunctionalInterface
    public interface OnMessageReceivedListener {
        void onMessageReceived(String message);
    }
    private OnMessageReceivedListener onMessageReceivedListener;

    public void setOnMessageReceivedListener(OnMessageReceivedListener listener) {
        this.onMessageReceivedListener = listener;
    }

    public void start() {
        if (serverSocket != null && !serverSocket.isClosed()) {
            Logger.w(TAG, "Sunucu zaten çalışıyor.");
            return;
        }

        serverExecutor = Executors.newSingleThreadExecutor();
        clientHandlerExecutor = Executors.newCachedThreadPool();

        try {
            serverSocket = new ServerSocket();
            serverSocket.setReuseAddress(true);
            // DOĞRU PORTU KULLAN
            serverSocket.bind(new InetSocketAddress(NetworkConfig.TCP_MESSAGE_PORT));

            serverExecutor.submit(this::acceptLoop);
            Logger.i(TAG, "TCP Sunucusu başlatıldı ve " + NetworkConfig.TCP_MESSAGE_PORT + " portu dinleniyor.");

        } catch (IOException e) {
            Logger.e(TAG, "TCP Sunucusu başlatılamadı.", e);
            close();
        }
    }

    private void acceptLoop() {
        while (!Thread.currentThread().isInterrupted()) {
            try {
                Socket clientSocket = serverSocket.accept();
                Logger.i(TAG, "Yeni istemci bağlantısı: " + clientSocket.getRemoteSocketAddress());
                clientHandlerExecutor.submit(() -> handleClient(clientSocket));
            } catch (SocketException e) {
                Logger.i(TAG, "Sunucu soketi kapatıldı, döngü sonlandırılıyor.");
                break;
            } catch (IOException e) {
                if (!Thread.currentThread().isInterrupted()) {
                    Logger.e(TAG, "İstemci kabul döngüsünde hata.", e);
                }
            } catch (RejectedExecutionException e) {
                Logger.w(TAG, "Sunucu kapatıldığı için yeni istemci kabul edilemedi.");
                break;
            }
        }
        Logger.i(TAG, "İstemci kabul döngüsü sonlandı.");
    }

    private void handleClient(Socket clientSocket) {
        String clientInfo = clientSocket.getRemoteSocketAddress().toString();
        try (Socket socket = clientSocket;
             DataInputStream inputStream = new DataInputStream(socket.getInputStream())) {

            // Önce mesajın uzunluğunu (4 byte integer) oku.
            int messageLength = inputStream.readInt();

            if (messageLength <= 0 || messageLength > 16 * 1024 * 1024) { // 16MB limit
                Logger.w(TAG, "Geçersiz mesaj boyutu (" + messageLength + "). Bağlantı kesiliyor: " + clientInfo);
                return;
            }

            // Sonra mesajın kendisini oku.
            byte[] messageBuffer = new byte[messageLength];
            inputStream.readFully(messageBuffer, 0, messageLength);

            String receivedJson = new String(messageBuffer, StandardCharsets.UTF_8);
            Logger.i(TAG, "Mesaj alındı (" + messageLength + " bytes). Gönderen: " + clientInfo);

            if (onMessageReceivedListener != null) {
                onMessageReceivedListener.onMessageReceived(receivedJson);
            }

        } catch (IOException e) {
            Logger.e(TAG, "İstemci işleme hatası: " + clientInfo, e);
        } finally {
            Logger.i(TAG, "İstemci bağlantısı kapatıldı: " + clientInfo);
        }
    }

    @Override
    public void close() {
        Logger.i(TAG, "TCP Sunucusu durduruluyor...");
        if (serverExecutor != null) serverExecutor.shutdownNow();
        if (clientHandlerExecutor != null) clientHandlerExecutor.shutdownNow();

        try {
            if (serverSocket != null && !serverSocket.isClosed()) {
                serverSocket.close();
            }
        } catch (IOException e) {
            Logger.e(TAG, "ServerSocket kapatılırken hata.", e);
        }
    }
}