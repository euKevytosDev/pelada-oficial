package br.com.peladaoficial.service;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.regex.Pattern;

/** Token curto, aleatório e seguro para URL da súmula pública. */
public final class TokenPublico {

    private static final SecureRandom ALEATORIO = new SecureRandom();
    private static final Pattern FORMATO = Pattern.compile("^[A-Za-z0-9_-]{16,32}$");

    private TokenPublico() {}

    public static String novo() {
        byte[] bytes = new byte[16];
        ALEATORIO.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public static boolean valido(String token) {
        return token != null && FORMATO.matcher(token).matches();
    }
}
