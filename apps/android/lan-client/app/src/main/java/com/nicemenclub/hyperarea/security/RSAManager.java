package com.nicemenclub.hyperarea.security;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.nicemenclub.hyperarea.core.Logger;
import java.math.BigInteger;
import java.security.GeneralSecurityException;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.interfaces.RSAPublicKey;
import java.util.Calendar;
import javax.security.auth.x500.X500Principal;

/**
 * RSA anahtar çiftini Android Keystore System kullanarak yönetir.
 * Private key, güvenli donanım alanından hiç çıkmaz.
 */
public class RSAManager {
    private static final String TAG = "RSAManager";
    private static final String KEYSTORE_ALIAS = "HyperAreaUserKeyPair";
    private static final String ANDROID_KEYSTORE_PROVIDER = "AndroidKeyStore";

    private PublicKey publicKey;
    private PrivateKey privateKey;

    public RSAManager(Context context) throws GeneralSecurityException {
        try {
            initializeKeys(context);
            Logger.i(TAG, "RSAManager başarıyla başlatıldı.");
        } catch (Exception e) {
            Logger.e(TAG, "RSAManager başlatılırken kritik hata!", e);
            throw new GeneralSecurityException("Güvenlik anahtarları başlatılamadı.", e);
        }
    }

    private void initializeKeys(Context context) throws GeneralSecurityException {
        try {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE_PROVIDER);
            keyStore.load(null);

            if (keyStore.containsAlias(KEYSTORE_ALIAS)) {
                Logger.i(TAG, "Mevcut anahtar çifti Android Keystore'da bulundu, yükleniyor...");
                privateKey = (PrivateKey) keyStore.getKey(KEYSTORE_ALIAS, null);
                publicKey = keyStore.getCertificate(KEYSTORE_ALIAS).getPublicKey();
            } else {
                Logger.w(TAG, "Anahtar çifti Keystore'da bulunamadı. Yenisi oluşturuluyor...");
                KeyPairGenerator kpg = KeyPairGenerator.getInstance(
                        KeyProperties.KEY_ALGORITHM_RSA,
                        ANDROID_KEYSTORE_PROVIDER
                );

                Calendar start = Calendar.getInstance();
                Calendar end = Calendar.getInstance();
                end.add(Calendar.YEAR, 25);

                KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                        KEYSTORE_ALIAS,
                        KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
                )
                        .setKeySize(2048)
                        .setEncryptionPaddings(
                                KeyProperties.ENCRYPTION_PADDING_RSA_OAEP,
                                KeyProperties.ENCRYPTION_PADDING_RSA_PKCS1
                        )
                        // --- SON DEĞİŞİKLİK BURADA ---
                        // Anahtarın hangi hash (digest) algoritmalarını kullanabileceğini belirtiyoruz.
                        // C# varsayılan olarak SHA-1 kullandığı için bunu eklemek zorundayız.
                        .setDigests(
                                KeyProperties.DIGEST_SHA1,
                                KeyProperties.DIGEST_SHA256
                        )
                        // ------------------------------
                        .setCertificateSubject(new X500Principal("CN=HyperArea"))
                        .setCertificateSerialNumber(BigInteger.ONE)
                        .setCertificateNotBefore(start.getTime())
                        .setCertificateNotAfter(end.getTime())
                        .build();

                kpg.initialize(spec);
                kpg.generateKeyPair();

                Logger.i(TAG, "Yeni anahtar çifti Keystore'da oluşturuldu. Yeniden yükleniyor...");
                initializeKeys(context);
                return;
            }

            if (privateKey == null || publicKey == null) {
                throw new GeneralSecurityException("Anahtarlar Keystore'dan yüklenemedi.");
            }
        } catch (Exception e) {
            throw new GeneralSecurityException("Keystore işlemleri sırasında hata oluştu.", e);
        }
    }

    public String getPublicKeyXml() {
        if (publicKey instanceof RSAPublicKey) {
            return convertPublicKeyToXml((RSAPublicKey) publicKey);
        }
        return null;
    }


    public static String convertPublicKeyToXml(RSAPublicKey publicKey) {
        byte[] modulusBytes = publicKey.getModulus().toByteArray();
        if (modulusBytes.length > 256 && modulusBytes[0] == 0) { // 2048 bit anahtar için 256 byte'dan büyükse ve ilk byte 0 ise
            byte[] temp = new byte[modulusBytes.length - 1];
            System.arraycopy(modulusBytes, 1, temp, 0, temp.length);
            modulusBytes = temp;
        }

        String modulus = Base64.encodeToString(modulusBytes, Base64.NO_WRAP);
        String exponent = Base64.encodeToString(publicKey.getPublicExponent().toByteArray(), Base64.NO_WRAP);

        return "<RSAKeyValue>" +
                "<Modulus>" + modulus + "</Modulus>" +
                "<Exponent>" + exponent + "</Exponent>" +
                "</RSAKeyValue>";
    }

    public PrivateKey getPrivateKey() {
        return privateKey;
    }
}
