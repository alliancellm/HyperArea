package com.nicemenclub.hyperarea.core;

import android.content.Context;
import android.util.Log;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Uygulama genelinde loglama işlemlerini yöneten yardımcı sınıf.
 */
public final class Logger {

    private static LogLevel minimumLevelToFile = LogLevel.DEBUG;
    private static final ConcurrentLinkedQueue<String> logQueue = new ConcurrentLinkedQueue<>();
    private static String logFilePath;
    private static final int BATCH_SIZE = 20;
    private static final ExecutorService executorService = Executors.newSingleThreadExecutor();
    private static boolean isInitialized = false;

    private Logger() {}

    public static synchronized void initialize(Context context, LogLevel minimumLevel) {
        if (isInitialized) {
            return;
        }
        minimumLevelToFile = minimumLevel;

        try {
            File logDir = new File(context.getFilesDir(), "Logs");
            if (!logDir.exists()) {
                logDir.mkdirs();
            }

            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.getDefault());
            String fileName = "log_" + sdf.format(new Date()) + ".txt";
            logFilePath = new File(logDir, fileName).getAbsolutePath();

            executorService.submit(Logger::processLogQueue);
            isInitialized = true;
        } catch (Exception ex) {
            Log.e("Logger", "FATAL LOGGER ERROR: Logger başlatılamadı.", ex);
        }
    }

    static String STATIC_TAG = "HYPERLOGGER";
    public static void d(String tag, String message) {
        log(LogLevel.DEBUG, STATIC_TAG,tag +" | "+ message, null);
    }

    public static void i(String tag, String message) {
        log(LogLevel.INFO, STATIC_TAG, tag +" | "+ message, null);
    }

    public static void w(String tag, String message) {
        w(tag, message, null);
    }

    public static void w(String tag, String message, Exception exception) {
        log(LogLevel.WARN, STATIC_TAG, tag + " | " + message, exception);
    }

    public static void e(String tag, String message, Throwable throwable) {
        log(LogLevel.ERROR, STATIC_TAG, tag +" | "+ message, throwable);
    }

    public static void e(String tag, String message) {
        log(LogLevel.ERROR, STATIC_TAG, tag +" | "+ message, null);
    }

    private static void log(LogLevel level, String tag, String message, Throwable throwable) {
        // initialize çağrılmamışsa bile Logcat'e yazmaya devam et.
        String fullMessage = message;
        if (throwable != null) {
            fullMessage += "\n" + getStackTraceString(throwable);
        }

        switch (level) {
            case DEBUG: Log.d(tag, fullMessage); break;
            case INFO:  Log.i(tag, fullMessage); break;
            case WARN:  Log.w(tag, fullMessage); break;
            case ERROR: Log.e(tag, fullMessage); break;
        }

        if (!isInitialized) return;

        if (level.ordinal() < minimumLevelToFile.ordinal()) {
            return;
        }

        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.getDefault());
        String logLine = String.format("%s [%s] [%s] > %s", sdf.format(new Date()), level.name(), tag, fullMessage);
        logQueue.offer(logLine);
    }

    private static void processLogQueue() {
        List<String> logBatch = new ArrayList<>(BATCH_SIZE);
        while (!Thread.currentThread().isInterrupted()) {
            try {
                String logItem = logQueue.poll();
                if (logItem != null) {
                    logBatch.add(logItem);
                }

                if (logBatch.size() >= BATCH_SIZE || (!logBatch.isEmpty() && logQueue.isEmpty())) {
                    try (BufferedWriter writer = new BufferedWriter(new FileWriter(logFilePath, true))) {
                        for (String line : logBatch) {
                            writer.write(line);
                            writer.newLine();
                        }
                        logBatch.clear();
                    } catch (IOException ex) {
                        Log.e("Logger", "!!! LOG DOSYASINA YAZMA HATASI", ex);
                    }
                }

                // Kuyruk boşsa CPU'yu yormamak için kısa bir süre bekle.
                if(logItem == null) {
                    Thread.sleep(500);
                }

            } catch (InterruptedException e) {
                Log.i("Logger", "Log yazma thread'i sonlandırılıyor.");
                Thread.currentThread().interrupt();
                break;
            }
        }
        flushRemainingLogs();
    }

    public static void flushRemainingLogs() {
        // ExecutorService'in kapanması sırasında çağrılacak.
        if (!logQueue.isEmpty()) {
            try (BufferedWriter writer = new BufferedWriter(new FileWriter(logFilePath, true))) {
                while (!logQueue.isEmpty()) {
                    String line = logQueue.poll();
                    if (line != null) {
                        writer.write(line);
                        writer.newLine();
                    }
                }
            } catch (IOException ex) {
                Log.e("Logger", "!!! UYGULAMA KAPANIRKEN LOG YAZMA HATASI", ex);
            }
        }
    }

    private static String getStackTraceString(Throwable tr) {
        if (tr == null) return "";
        StringWriter sw = new StringWriter();
        PrintWriter pw = new PrintWriter(sw);
        tr.printStackTrace(pw);
        pw.flush();
        return sw.toString();
    }
}