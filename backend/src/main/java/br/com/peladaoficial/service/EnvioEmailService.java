package br.com.peladaoficial.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Envio transacional pelo Resend. Sem chave, o app segue funcionando e o e-mail não sai.
 * Nos testes a captura fica ligada para conferir o conteúdo sem chamar a API.
 */
@Service
public class EnvioEmailService {

    private static final Logger log = LoggerFactory.getLogger(EnvioEmailService.class);

    private final String apiKey;
    private final String remetente;
    private final boolean capturar;
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final List<EmailEnviado> capturados = new ArrayList<>();

    public EnvioEmailService(
            @Value("${app.email.resend-api-key:}") String apiKey,
            @Value("${app.email.from:Pelada Oficial <nao-responda@mail.raiankevin.com.br>}") String remetente,
            @Value("${app.email.capturar:false}") boolean capturar) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.remetente = remetente;
        this.capturar = capturar;
    }

    public boolean configurado() {
        return !apiKey.isBlank();
    }

    public synchronized void enviar(String para, String assunto, String html, String texto) {
        if (para == null || para.isBlank()) return;
        EmailEnviado email = new EmailEnviado(para.trim().toLowerCase(), assunto, html, texto);
        if (capturar) {
            capturados.add(email);
        }
        if (!configurado()) {
            log.warn("E-mail não enviado: RESEND_API_KEY ausente. Assunto={}", assunto);
            return;
        }
        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("from", remetente);
            body.put("to", List.of(email.para()));
            body.put("subject", assunto);
            body.put("html", html);
            body.put("text", texto);
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.resend.com/emails"))
                    .timeout(Duration.ofSeconds(20))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                    .build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() >= 300) {
                log.error("Resend recusou o envio. status={} assunto={}", res.statusCode(), assunto);
            }
        } catch (Exception e) {
            log.error("Falha ao enviar e-mail. assunto={}", assunto, e);
        }
    }

    public synchronized List<EmailEnviado> capturados() {
        return List.copyOf(capturados);
    }

    public synchronized void limparCaptura() {
        capturados.clear();
    }

    public record EmailEnviado(String para, String assunto, String html, String texto) {}
}
