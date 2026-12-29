package br.com.peladaoficial.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

/**
 * Gera e valida o token JWT do login.
 */
@Component
public class JwtService {

    private static final String PREFIXO_DEV = "pelada-oficial-segredo-dev";
    /** HS256 */
    private static final int TAMANHO_MINIMO = 32;

    private final SecretKey key;
    private final long expiracaoMs;

    public JwtService(
            @Value("${app.jwt.secret:}") String secret,
            @Value("${app.jwt.expiration-ms:604800000}") long expiracaoMs,
            Environment ambiente) {
        boolean local = ambiente.matchesProfiles("local & !postgres");
        exigirSegredoSeguro(secret, local);
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.expiracaoMs = expiracaoMs;
    }

    /** Derruba o boot: com um segredo que está no repositório público, qualquer um forja o login de qualquer conta. */
    static void exigirSegredoSeguro(String secret, boolean local) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("Defina APP_JWT_SECRET (mínimo de 32 caracteres) para iniciar o servidor.");
        }
        if (secret.trim().getBytes(StandardCharsets.UTF_8).length < TAMANHO_MINIMO) {
            throw new IllegalStateException("APP_JWT_SECRET precisa ter pelo menos 32 caracteres.");
        }
        if (!local && secret.trim().startsWith(PREFIXO_DEV)) {
            throw new IllegalStateException("APP_JWT_SECRET está com o valor de desenvolvimento, que é público. Gere um novo.");
        }
    }

    public String gerarToken(Long usuarioId, String email) {
        Date agora = new Date();
        Date expira = new Date(agora.getTime() + expiracaoMs);
        return Jwts.builder()
                .subject(String.valueOf(usuarioId))
                .claim("email", email)
                .issuedAt(agora)
                .expiration(expira)
                .signWith(key)
                .compact();
    }

    public Long extrairUsuarioId(String token) {
        return Long.valueOf(parse(token).getSubject());
    }

    public String extrairEmail(String token) {
        Object email = parse(token).get("email");
        return email != null ? String.valueOf(email) : null;
    }

    public boolean valido(String token) {
        try {
            parse(token);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private Claims parse(String token) {
        return Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
