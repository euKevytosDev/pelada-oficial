package br.com.peladaoficial;

import org.junit.jupiter.api.Test;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AssinaturaLoginApiTest extends ApiTestBase {

    @Test
    void loginNaWebNaoAtivaProNemTrial() throws Exception {
        String email = "livre-" + UUID.randomUUID() + "@reidapelada.app";
        HttpResponse<String> cadastro = http.send(
                HttpRequest.newBuilder(uri("/api/auth/cadastro"))
                        .header("Content-Type", "application/json")
                        .header("X-Pelada-Client", "web")
                        .POST(HttpRequest.BodyPublishers.ofString(
                                "{\"nome\":\"Livre\",\"email\":\"" + email + "\",\"senha\":\"teste12\"}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(200, cadastro.statusCode(), cadastro.body());
        var body = json.readTree(cadastro.body());
        var assinatura = body.get("usuario").get("assinatura");
        assertFalse(assinatura.get("proAtivo").asBoolean());
        assertEquals("GRATIS", assinatura.get("plano").asText());
        assertFalse(assinatura.get("trial").asBoolean());

        String token = body.get("token").asText();
        HttpResponse<String> me = http.send(
                HttpRequest.newBuilder(uri("/api/me"))
                        .header("Authorization", "Bearer " + token)
                        .header("X-Pelada-Client", "web")
                        .GET()
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(200, me.statusCode(), me.body());
        var meJson = json.readTree(me.body()).get("assinatura");
        assertFalse(meJson.get("proAtivo").asBoolean());
        assertEquals("GRATIS", meJson.get("plano").asText());
        assertTrue(meJson.get("expiraEm").asText().isBlank());
    }
}
