package com.nicemenclub.hyperarea.security;

import java.security.GeneralSecurityException;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * AES şifreleme ve çözme işlemleri için yardımcı sınıf.
 */
public class AESKeyHelper {
    private final byte[] key;
    private final byte[] iv;

    private static final String AES_TRANSFORMATION = "AES/CBC/PKCS5Padding";
    private static final String AES_ALGORITHM = "AES";
    private static final int AES_KEY_SIZE = 256;
    private static final int AES_IV_SIZE = 16;

    public AESKeyHelper() throws NoSuchAlgorithmException {
        KeyGenerator keyGen = KeyGenerator.getInstance(AES_ALGORITHM);
        keyGen.init(AES_KEY_SIZE);
        SecretKey secretKey = keyGen.generateKey();
        this.key = secretKey.getEncoded();
        this.iv = new byte[AES_IV_SIZE];
        new SecureRandom().nextBytes(this.iv);
    }

    public AESKeyHelper(byte[] key, byte[] iv) {
        this.key = key;
        this.iv = iv;
    }

    public byte[] encrypt(byte[] data) throws GeneralSecurityException {
        SecretKeySpec keySpec = new SecretKeySpec(this.key, AES_ALGORITHM);
        IvParameterSpec ivSpec = new IvParameterSpec(this.iv);
        Cipher cipher = Cipher.getInstance(AES_TRANSFORMATION);
        cipher.init(Cipher.ENCRYPT_MODE, keySpec, ivSpec);
        return cipher.doFinal(data);
    }

    public byte[] decrypt(byte[] encryptedData) throws GeneralSecurityException {
        SecretKeySpec keySpec = new SecretKeySpec(this.key, AES_ALGORITHM);
        IvParameterSpec ivSpec = new IvParameterSpec(this.iv);
        Cipher cipher = Cipher.getInstance(AES_TRANSFORMATION);
        cipher.init(Cipher.DECRYPT_MODE, keySpec, ivSpec);
        return cipher.doFinal(encryptedData);
    }

    public byte[] getKey() { return key; }
    public byte[] getIV() { return iv; }
}