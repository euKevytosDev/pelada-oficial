package br.com.peladaoficial;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Reenvio da súmula com observações e exclusão de pelada com lances.
 */
class SyncEExclusaoTest extends ApiTestBase {

    private static final String OBS_DO_JOGADOR =
            "{\"jogadorClientId\":\"j1\",\"tipo\":\"ATRASO\",\"horario\":\"20:15\",\"texto\":\"chegou tarde\"}";
    private static final String OBS_GERAL =
            "{\"jogadorClientId\":null,\"tipo\":\"OBSERVACAO\",\"horario\":null,\"texto\":\"campo molhado\"}";

    // ---------- observação ligada a jogador ----------

    @Test
    void reenviarComObservacaoDeJogadorFunciona() throws Exception {
        long id = criarPelada();
        for (int envio = 1; envio <= 3; envio++) {
            // Cada envio traz uma rodada nova, como no jogo
            assertOk(sincronizar(id, snapshot(false, envio, OBS_DO_JOGADOR)));

            JsonNode sumula = sumula(id);
            assertEquals(envio, sumula.get("partidas").size());
            assertEquals(1, sumula.get("observacoes").size(), "envio " + envio);
            assertEquals("Ana", sumula.get("observacoes").get(0).get("jogadorNome").asText());
            assertEquals("chegou tarde", sumula.get("observacoes").get(0).get("texto").asText());
        }
    }

    // ---------- observação sem jogador ----------

    @Test
    void reenviarNaoRepeteObservacaoGeral() throws Exception {
        long id = criarPelada();
        for (int envio = 1; envio <= 3; envio++) {
            assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL)));
            assertEquals(List.of("campo molhado"), textos(id), "envio " + envio);
        }
        assertOk(sincronizar(id, snapshot(true, 1, OBS_GERAL)));
        assertEquals(List.of("campo molhado"), textos(id));
    }

    @Test
    void copiasJaGravadasSomemNoProximoEnvio() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL)));
        // Sobra dos envios antigos no servidor, e celular que já importou as cópias
        sql.update("insert into observacoes_pelada (pelada_id, tipo, texto, criada_em) "
                + "select pelada_id, tipo, texto, criada_em from observacoes_pelada where pelada_id = ?", id);
        assertEquals(2, textos(id).size());

        assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL, OBS_GERAL)));

        assertEquals(List.of("campo molhado"), textos(id));
    }

    @Test
    void observacoesDiferentesSaoTodasMantidas() throws Exception {
        long id = criarPelada();
        String outroJogador = OBS_DO_JOGADOR.replace("j1", "j2");
        String outroHorario = OBS_DO_JOGADOR.replace("20:15", "20:30");
        assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL, OBS_DO_JOGADOR, outroJogador, outroHorario)));
        assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL, OBS_DO_JOGADOR, outroJogador, outroHorario)));

        assertEquals(4, textos(id).size());
    }

    @Test
    void observacaoRemovidaNoCelularSaiDaConta() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL, OBS_DO_JOGADOR)));
        assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL)));

        assertEquals(List.of("campo molhado"), textos(id));
    }

    // ---------- apagar ----------

    @Test
    void apagarPeladaComLances() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, snapshot(true, 3)));

        HttpResponse<String> r = chamar("DELETE", "/api/peladas/" + id, null);

        assertEquals(204, r.statusCode(), r.body());
        assertEquals(0, linhasDa(id));
    }

    @Test
    void apagarPeladaComLancesEObservacoesNaoDeixaNada() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, snapshot(false, 3, OBS_GERAL, OBS_DO_JOGADOR)));
        assertOk(sincronizar(id, snapshot(true, 3, OBS_GERAL, OBS_DO_JOGADOR)));
        long vizinha = criarPelada();
        assertOk(sincronizar(vizinha, snapshot(true, 2, OBS_GERAL)));

        HttpResponse<String> r = chamar("DELETE", "/api/peladas/" + id, null);

        assertEquals(204, r.statusCode(), r.body());
        assertFalse(peladas.existsById(id));
        assertEquals(0, linhasDa(id));
        assertEquals(404, chamar("DELETE", "/api/peladas/" + id, null).statusCode());
        // A outra pelada da conta fica inteira
        assertEquals(2, sumula(vizinha).get("partidas").size());
        assertEquals(1, textos(vizinha).size());
    }

    @Test
    void apagarEmAndamentoContinuaProibido() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, snapshot(false, 1, OBS_GERAL)));

        assertEquals(400, chamar("DELETE", "/api/peladas/" + id, null).statusCode());
        assertEquals(1, sumula(id).get("partidas").size());
    }

    @Test
    void apagarDuranteUmReenvioNaoQuebra() throws Exception {
        for (int vez = 0; vez < 15; vez++) {
            long id = criarPelada();
            assertOk(sincronizar(id, snapshot(true, 4, OBS_GERAL)));

            List<HttpResponse<String>> r = juntos(
                    () -> sincronizar(id, snapshot(true, 4, OBS_GERAL)),
                    () -> chamar("DELETE", "/api/peladas/" + id, null));

            // Quem chega depois da exclusão recebe "não encontrada"; nunca erro interno nem 401
            assertTrue(List.of(200, 404).contains(r.get(0).statusCode()), "sync: " + descrever(r.get(0)));
            assertEquals(204, r.get(1).statusCode(), "apagar: " + descrever(r.get(1)));
            assertEquals(0, linhasDa(id));
        }
    }

    @Test
    void enviosSimultaneosNaoDuplicamNemFalham() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, snapshot(false, 3, OBS_GERAL)));
        for (int vez = 0; vez < 10; vez++) {
            Callable<HttpResponse<String>> envio = () -> sincronizar(id, snapshot(false, 3, OBS_GERAL));
            for (HttpResponse<String> r : juntos(envio, envio, envio)) assertOk(r);

            JsonNode sumula = sumula(id);
            assertEquals(3, sumula.get("partidas").size());
            assertEquals(1, sumula.get("observacoes").size());
            assertEquals(2, sumula.get("classificacao").size());
        }
    }

    // ---------- erro interno ----------

    @Test
    void goleiroPodeDarAssistencia() throws Exception {
        long id = criarPelada();
        String snapshot = snapshot(true, 1).replace("\"assistenciaClientId\":\"j2\"", "\"assistenciaClientId\":\"g1\"");
        assertOk(sincronizar(id, snapshot));

        JsonNode sumula = sumula(id);
        assertEquals("Gil", sumula.get("premios").get("garcom").get("nome").asText());
        assertEquals("1 assistência", sumula.get("premios").get("garcom").get("detalhe").asText());
        boolean assistenciaDoGoleiro = false;
        for (JsonNode evento : sumula.get("partidas").get(0).get("eventos")) {
            if ("Gil".equals(evento.path("assistenciaNome").asText())) assistenciaDoGoleiro = true;
        }
        assertTrue(assistenciaDoGoleiro);
    }

    @Test
    void erroComLoginValidoNaoViraFacaLogin() throws Exception {
        // Mesmo caminho de um erro interno: o Spring repassa para /error
        assertEquals(404, chamar("GET", "/api/rota-que-nao-existe", null).statusCode());
        // Sem login continua fechado
        HttpRequest semToken = HttpRequest.newBuilder(uri("/api/peladas")).build();
        assertEquals(401, http.send(semToken, HttpResponse.BodyHandlers.ofString()).statusCode());
        HttpRequest rotaSemToken = HttpRequest.newBuilder(uri("/api/rota-que-nao-existe")).build();
        assertEquals(401, http.send(rotaSemToken, HttpResponse.BodyHandlers.ofString()).statusCode());
    }

    // ---------- apoio ----------

    /** Dois times com goleiro; cada rodada tem gol com assistência e gol contra. */
    private String snapshot(boolean encerrar, int rodadas, String... observacoes) {
        List<String> partidas = new ArrayList<>();
        for (int n = 1; n <= rodadas; n++) {
            partidas.add("""
                    {"clientId":"p%1$d","numeroRodada":%1$d,"timeAClientId":"t1","timeBClientId":"t2",
                     "golsTimeA":2,"golsTimeB":0,"status":"FINALIZADA","eventos":[
                      {"clientLanceId":"l%1$d-1","tipo":"GOL","timeClientId":"t1","jogadorClientId":"j1",
                       "assistenciaClientId":"j2","goleiroClientId":"g1"},
                      {"clientLanceId":"l%1$d-2","tipo":"GOL_CONTRA","timeClientId":"t1","jogadorClientId":"j3"}]}"""
                    .formatted(n));
        }
        return """
                {"encerrar":%s,
                 "jogadores":[{"clientId":"j1","nome":"Ana","estrelas":5,"goleiro":false},
                              {"clientId":"j2","nome":"Bia","estrelas":4,"goleiro":false},
                              {"clientId":"j3","nome":"Caio","estrelas":4,"goleiro":false},
                              {"clientId":"g1","nome":"Gil","estrelas":0,"goleiro":true}],
                 "times":[{"clientId":"t1","nome":"A","jogadorClientIds":["j1","j2"]},
                          {"clientId":"t2","nome":"B","jogadorClientIds":["j3","g1"]}],
                 "partidas":[%s],"observacoes":[%s]}"""
                .formatted(encerrar, String.join(",", partidas), String.join(",", observacoes));
    }
}
