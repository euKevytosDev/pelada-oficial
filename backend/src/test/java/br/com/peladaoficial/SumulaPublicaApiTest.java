package br.com.peladaoficial;

import br.com.peladaoficial.model.Usuario;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SumulaPublicaApiTest extends ApiTestBase {

    private static final String COM_TIMES = """
            {"encerrar":false,"jogadores":[{"clientId":"j1","nome":"Ana","estrelas":5},{"clientId":"j2","nome":"Bia","estrelas":5}],
             "times":[{"clientId":"t1","nome":"Azul","jogadorClientIds":["j1"]},{"clientId":"t2","nome":"Verde","jogadorClientIds":["j2"]}],
             "partidas":[],"observacoes":[{"texto":"falar com dono@teste.app ou 11 99999-0000"}]}""";

    @Test
    void donoPublicaELeituraPublicaNaoVazaDadoSensivel() throws Exception {
        long id = peladaEncerrada();
        HttpResponse<String> publicada = chamar("POST", "/api/peladas/" + id + "/sumula-publica", "{}");
        assertOk(publicada);
        JsonNode status = json.readTree(publicada.body());
        String token = status.get("tokenPublico").asText();
        assertEquals("PUBLICADA", status.get("status").asText());
        assertTrue(status.get("ativo").asBoolean());
        assertTrue(status.get("urlLeitura").asText().endsWith(token));
        assertFalse(status.has("peladaId"));
        assertFalse(status.has("id"));
        assertFalse(publicada.body().contains(dono.getEmail()));

        HttpResponse<String> leitura = getPublico("/api/public/sumulas/" + token);
        assertEquals(200, leitura.statusCode(), leitura.body());
        JsonNode payload = json.readTree(leitura.body());
        assertEquals("Terça", payload.get("pelada").get("nome").asText());
        assertFalse(payload.get("pelada").has("id"));
        assertFalse(payload.get("pelada").has("revisao"));
        assertFalse(leitura.body().contains(dono.getEmail()));
        assertFalse(leitura.body().contains("99999-0000"));
        assertFalse(leitura.body().contains("\"id\""));
        assertFalse(leitura.body().contains("jogadorId"));
        assertTrue(leitura.body().contains("[oculto]"));

        HttpResponse<String> deNovo = chamar("POST", "/api/peladas/" + id + "/sumula-publica", "{}");
        assertOk(deNovo);
        JsonNode atualizada = json.readTree(deNovo.body());
        assertEquals(token, atualizada.get("tokenPublico").asText());
        assertEquals("ATUALIZADA", atualizada.get("status").asText());
    }

    @Test
    void outroUsuarioRecebe403EPeladaInexistenteRecebe404() throws Exception {
        long id = peladaEncerrada();
        Usuario outro = usuarios.save(new Usuario(UUID.randomUUID() + "@teste.app", "Outro", "x"));

        HttpResponse<String> publicarOutro = chamarComo(outro, "POST", "/api/peladas/" + id + "/sumula-publica", "{}");
        assertEquals(403, publicarOutro.statusCode(), publicarOutro.body());
        HttpResponse<String> revogarOutro = chamarComo(outro, "POST", "/api/peladas/" + id + "/sumula-publica/revogar", "{}");
        assertEquals(403, revogarOutro.statusCode(), revogarOutro.body());

        HttpResponse<String> inexistente = chamar("POST", "/api/peladas/999999/sumula-publica", "{}");
        assertEquals(404, inexistente.statusCode(), inexistente.body());

        HttpResponse<String> semLogin = postSemAuth("/api/peladas/" + id + "/sumula-publica");
        assertEquals(401, semLogin.statusCode(), semLogin.body());
    }

    @Test
    void leituraDepoisDeRevogarOuExpirarSaiDeCirculacao() throws Exception {
        long id = peladaEncerrada();
        String token = json.readTree(chamar("POST", "/api/peladas/" + id + "/sumula-publica", "{}").body())
                .get("tokenPublico").asText();

        assertOk(chamar("POST", "/api/peladas/" + id + "/sumula-publica/revogar", "{}"));
        HttpResponse<String> revogada = getPublico("/api/public/sumulas/" + token);
        assertEquals(410, revogada.statusCode(), revogada.body());
        assertFalse(revogada.body().contains(dono.getEmail()));

        long outra = peladaEncerrada();
        String token2 = json.readTree(chamar("POST", "/api/peladas/" + outra + "/sumula-publica", "{}").body())
                .get("tokenPublico").asText();
        sql.update("update sumula_publica set expira_em = ? where token_publico = ?",
                LocalDateTime.now().minusMinutes(1), token2);
        HttpResponse<String> expirada = getPublico("/api/public/sumulas/" + token2);
        assertEquals(410, expirada.statusCode(), expirada.body());

        HttpResponse<String> inexistente = getPublico("/api/public/sumulas/" + "a".repeat(22));
        assertEquals(404, inexistente.statusCode(), inexistente.body());
    }

    private long peladaEncerrada() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, COM_TIMES));
        assertOk(sincronizar(id, COM_TIMES.replace("\"encerrar\":false", "\"encerrar\":true")));
        return id;
    }

    private HttpResponse<String> getPublico(String rota) throws Exception {
        HttpRequest pedido = HttpRequest.newBuilder(uri(rota)).GET().build();
        return http.send(pedido, HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> postSemAuth(String rota) throws Exception {
        HttpRequest pedido = HttpRequest.newBuilder(uri(rota))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{}"))
                .build();
        return http.send(pedido, HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> chamarComo(Usuario usuario, String metodo, String rota, String corpo) throws Exception {
        HttpRequest pedido = HttpRequest.newBuilder(URI.create("http://localhost:" + porta + rota))
                .header("Authorization", "Bearer " + jwt.gerarToken(usuario.getId(), usuario.getEmail()))
                .header("Content-Type", "application/json")
                .method(metodo, corpo == null
                        ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(corpo))
                .build();
        return http.send(pedido, HttpResponse.BodyHandlers.ofString());
    }
}
