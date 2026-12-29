package br.com.peladaoficial;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Quem pode substituir o que está na conta: ordem dos envios, outro aparelho, cancelamento e app antigo. */
class SyncRevisaoTest extends ApiTestBase {

    /** Placar diferente a cada envio: mostra qual snapshot ficou gravado. */
    private static String rodada(String clientId, int numero, int golsA) {
        return """
                {"clientId":"%s","numeroRodada":%d,"timeAClientId":"t1","timeBClientId":"t2",
                 "golsTimeA":%d,"golsTimeB":0,"status":"FINALIZADA","eventos":[]}""".formatted(clientId, numero, golsA);
    }

    private static String rodadas(int quantas, int gols) {
        List<String> itens = new ArrayList<>();
        for (int n = 1; n <= quantas; n++) itens.add(rodada("p" + n, n, gols));
        return String.join(",", itens);
    }

    private static String versao(long revisao, long base, String origem, String... canceladas) {
        String lista = canceladas.length == 0 ? "" : "\"" + String.join("\",\"", canceladas) + "\"";
        return "\"revisao\":%d,\"revisaoBase\":%d,\"origem\":\"%s\",\"partidasCanceladas\":[%s],"
                .formatted(revisao, base, origem, lista);
    }

    /** @param versao vazio = app antigo */
    private static String jogo(String versao, boolean encerrar, String partidas) {
        return """
                {%s"encerrar":%s,
                 "jogadores":[{"clientId":"j1","nome":"Ana","estrelas":5,"goleiro":false},
                              {"clientId":"j2","nome":"Bia","estrelas":5,"goleiro":false},
                              {"clientId":"j3","nome":"Caio","estrelas":4,"goleiro":false}],
                 "times":[{"clientId":"t1","nome":"Ana","jogadorClientIds":["j1","j2"]},
                          {"clientId":"t2","nome":"Caio","jogadorClientIds":["j3"]}],
                 "partidas":[%s],"observacoes":[]}""".formatted(versao, encerrar, partidas);
    }

    private JsonNode enviar(long id, String corpo) throws Exception {
        HttpResponse<String> r = sincronizar(id, corpo);
        assertOk(r);
        return json.readTree(r.body());
    }

    private JsonNode conflito(long id, String corpo) throws Exception {
        HttpResponse<String> r = sincronizar(id, corpo);
        assertEquals(409, r.statusCode(), r.body());
        JsonNode erro = json.readTree(r.body());
        assertEquals("REVISAO_CONFLITO", erro.get("codigo").asText());
        assertFalse(erro.get("message").asText().isBlank());
        return erro;
    }

    private void assertConta(long id, int partidas, int gols) throws Exception {
        JsonNode lista = sumula(id).get("partidas");
        assertEquals(partidas, lista.size());
        for (JsonNode p : lista) assertEquals(gols, p.get("golsA").asInt());
    }

    private String status(long id) {
        return sql.queryForObject("select status from peladas where id = ?", String.class, id);
    }

    private long revisao(long id) {
        return sql.queryForObject("select revisao from peladas where id = ?", Long.class, id);
    }

    // ---------- mesma cópia ----------

    @Test
    void envioAtrasadoDaMesmaCopiaNaoVoltaOPlacar() throws Exception {
        long id = criarPelada();
        assertEquals(10, enviar(id, jogo(versao(10, 0, "a"), false, rodadas(2, 3))).get("revisao").asLong());

        // Mesma quantidade de rodadas: era aqui que o último a chegar ganhava
        assertEquals(10, enviar(id, jogo(versao(9, 0, "a"), false, rodadas(2, 1))).get("revisao").asLong());

        assertConta(id, 2, 3);
    }

    @Test
    void respostaPerdidaNaoViraConflito() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(5, 0, "a"), false, rodadas(1, 1)));
        // O celular não soube da resposta: repete e depois manda o próximo com a base antiga
        assertEquals(5, enviar(id, jogo(versao(5, 0, "a"), false, rodadas(1, 1))).get("revisao").asLong());
        assertEquals(6, enviar(id, jogo(versao(6, 0, "a"), false, rodadas(2, 2))).get("revisao").asLong());
        assertConta(id, 2, 2);
    }

    @Test
    void repetidoComEncerrarFinaliza() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(5, 0, "a"), false, rodadas(1, 1)));

        JsonNode sumula = enviar(id, jogo(versao(5, 5, "a"), true, rodadas(1, 1)));

        assertEquals("ENCERRADA", status(id));
        assertEquals(1, sumula.get("partidas").size());
        assertEquals(5, sumula.get("revisao").asLong());
    }

    @Test
    void finalizarComEnvioAtrasadoNaoFechaAPelada() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(8, 0, "a"), false, rodadas(2, 2)));

        conflito(id, jogo(versao(7, 0, "a"), true, rodadas(1, 1)));

        assertEquals("EM_ANDAMENTO", status(id));
        assertConta(id, 2, 2);
    }

    @Test
    void envioAtrasadoDepoisDeFinalizarNaoReabre() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(8, 0, "a"), true, rodadas(2, 2)));
        enviar(id, jogo(versao(7, 0, "a"), false, rodadas(2, 1)));
        assertEquals("ENCERRADA", status(id));
        assertConta(id, 2, 2);
    }

    // ---------- outro aparelho ----------

    @Test
    void outroAparelhoComBaseVelhaRecebeConflitoENadaMuda() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(3, 0, "a"), false, rodadas(2, 3)));
        enviar(id, jogo(versao(4, 3, "b"), false, rodadas(2, 4)));

        // "a" não sabe do envio de "b"; contador e rodadas maiores não provam que é mais novo
        assertEquals(4, conflito(id, jogo(versao(50, 3, "a"), false, rodadas(3, 9))).get("revisao").asLong());
        conflito(id, jogo(versao(50, 3, "a"), true, rodadas(3, 9)));

        assertConta(id, 2, 4);
        assertEquals("EM_ANDAMENTO", status(id));
        // Escolheu manter a deste celular: parte da revisão atual e passa
        assertEquals(51, enviar(id, jogo(versao(51, 4, "a"), false, rodadas(3, 9))).get("revisao").asLong());
        assertConta(id, 3, 9);
    }

    @Test
    void aRevisaoSaiEmTodasAsLeiturasDaConta() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(7, 0, "a"), false, rodadas(1, 1)));
        for (String rota : List.of("/api/peladas/ativa", "/api/peladas/" + id)) {
            HttpResponse<String> r = chamar("GET", rota, null);
            assertOk(r);
            assertEquals(7, json.readTree(r.body()).get("revisao").asLong(), rota);
        }
        for (String rota : List.of("/retomar", "/sumula")) {
            HttpResponse<String> r = chamar("GET", "/api/peladas/" + id + rota, null);
            assertOk(r);
            assertEquals(7, json.readTree(r.body()).get("pelada").get("revisao").asLong(), rota);
        }
    }

    @Test
    void doisAparelhosAoMesmoTempoSoUmGrava() throws Exception {
        for (int vez = 0; vez < 10; vez++) {
            contaNova();
            long id = criarPelada();
            enviar(id, jogo(versao(1, 0, "a"), false, rodadas(2, 1)));

            List<HttpResponse<String>> r = juntos(
                    () -> sincronizar(id, jogo(versao(2, 1, "b"), false, rodadas(2, 5))),
                    () -> sincronizar(id, jogo(versao(2, 1, "c"), false, rodadas(2, 7))));

            int a = r.get(0).statusCode();
            int b = r.get(1).statusCode();
            assertEquals(List.of(200, 409), List.of(Math.min(a, b), Math.max(a, b)),
                    descrever(r.get(0)) + " / " + descrever(r.get(1)));
            assertConta(id, 2, a == 200 ? 5 : 7);
            assertEquals(2, revisao(id));
        }
    }

    @Test
    void enviosDaMesmaCopiaForaDeOrdemTerminamNoMaisNovo() throws Exception {
        for (int vez = 0; vez < 10; vez++) {
            contaNova();
            long id = criarPelada();
            List<Callable<HttpResponse<String>>> envios = new ArrayList<>();
            for (int n = 6; n >= 1; n--) {
                String corpo = jogo(versao(n, 0, "a"), false, rodadas(2, n));
                envios.add(() -> sincronizar(id, corpo));
            }
            @SuppressWarnings("unchecked")
            Callable<HttpResponse<String>>[] todos = envios.toArray(new Callable[0]);
            for (HttpResponse<String> r : juntos(todos)) assertOk(r);

            assertConta(id, 2, 6);
            assertEquals(6, revisao(id));
        }
    }

    // ---------- cancelar rodada ----------

    @Test
    void rodadaCanceladaSaiDaConta() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(1, 0, "a"), false, rodadas(3, 1)));

        enviar(id, jogo(versao(2, 1, "a", "p2"), false, rodada("p1", 1, 1) + "," + rodada("p3", 3, 1)));
        assertConta(id, 2, 1);
        // A lista continua indo nos próximos envios e não autoriza perder outra
        conflito(id, jogo(versao(3, 2, "a", "p2"), false, rodada("p1", 1, 1)));
        assertConta(id, 2, 1);
        // Cancelar tudo mantém times e jogadores
        enviar(id, jogo(versao(4, 2, "a", "p2", "p1", "p3"), false, ""));
        assertConta(id, 0, 0);
        assertEquals(2, sumula(id).get("classificacao").size());
    }

    @Test
    void menosRodadasSemAvisoEhRecusadoComConflito() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(1, 0, "a"), false, rodadas(3, 1)));
        conflito(id, jogo(versao(2, 1, "a"), false, rodadas(2, 1)));
        // Avisar que cancelou uma rodada que está indo junto não vale
        conflito(id, jogo(versao(2, 1, "a", "p1"), false, rodadas(2, 1)));
        conflito(id, jogo(versao(2, 1, "a", "p77"), false, rodadas(2, 1)));
        assertConta(id, 3, 1);
    }

    @Test
    void quemImportouCancelaPeloIdDaConta() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(1, 0, "a"), false, rodadas(2, 1)));
        List<Long> ids = sql.queryForList("select id from partidas where pelada_id = ? order by numero_rodada", Long.class, id);

        enviar(id, jogo(versao(2, 1, "b", String.valueOf(ids.get(0))), false, rodada(String.valueOf(ids.get(1)), 2, 1)));

        assertConta(id, 1, 1);
    }

    @Test
    void cancelaRodadaGravadaAntesDaAtualizacao() throws Exception {
        long id = criarPelada();
        enviar(id, jogo("", false, rodadas(3, 1)));
        sql.update("update partidas set client_id = null where pelada_id = ?", id);

        conflito(id, jogo(versao(9, 0, "a", "p2"), false, rodada("p1", 1, 1)));
        enviar(id, jogo(versao(9, 0, "a", "p2"), false, rodada("p1", 1, 1) + "," + rodada("p3", 3, 1)));

        assertConta(id, 2, 1);
    }

    // ---------- app antigo ----------

    @Test
    void soAppAntigoContinuaComoAntes() throws Exception {
        long id = criarPelada();
        enviar(id, jogo("", false, rodadas(2, 1)));
        enviar(id, jogo("", false, rodadas(2, 4)));
        assertConta(id, 2, 4);
        assertEquals(0, revisao(id));
        // Mais pobre: ignorado com 200, sem erro no app antigo
        enviar(id, jogo("", false, rodadas(1, 9)));
        assertConta(id, 2, 4);
        enviar(id, "{\"encerrar\":true,\"jogadores\":[],\"times\":[],\"partidas\":[],\"observacoes\":[]}");
        assertEquals("ENCERRADA", status(id));
        assertConta(id, 2, 4);
    }

    @Test
    void appAntigoNaoSubstituiEmpateESuaRodadaNovaAvisaOAtualizado() throws Exception {
        long id = criarPelada();
        enviar(id, jogo(versao(5, 0, "a"), false, rodadas(2, 3)));

        enviar(id, jogo("", false, rodadas(2, 9)));
        assertConta(id, 2, 3);

        enviar(id, jogo("", false, rodadas(3, 9)));
        assertConta(id, 3, 9);
        assertEquals(6, revisao(id));
        conflito(id, jogo(versao(7, 5, "a"), false, rodadas(3, 3)));
    }

    @Test
    void revisaoInvalidaEhRecusada() throws Exception {
        long id = criarPelada();
        assertEquals(400, sincronizar(id, jogo(versao(0, 0, "a"), false, rodadas(1, 1))).statusCode());
        assertEquals(400, sincronizar(id, jogo(versao(Long.MAX_VALUE, 0, "a"), false, rodadas(1, 1))).statusCode());
        assertEquals(0, revisao(id));
    }

    // ---------- cartão sem Pro ----------

    @Test
    void cartaoSemProSalvaASumulaInteiraEAvisa() throws Exception {
        // Teste vencido no meio do jogo
        sql.update("update usuarios set plano = 'PRO', trial_inicio = ?, plano_expira_em = ? where id = ?",
                java.time.LocalDateTime.now().minusDays(9), java.time.LocalDateTime.now().minusDays(2), dono.getId());
        long id = criarPelada();
        String comCartoes = rodada("p1", 1, 1).replace("\"eventos\":[]", """
                "eventos":[
                  {"clientLanceId":"l1","tipo":"GOL","timeClientId":"t1","jogadorClientId":"j1"},
                  {"clientLanceId":"l2","tipo":"CARTAO_AMARELO","timeClientId":"t1","jogadorClientId":"j2"},
                  {"clientLanceId":"l3","tipo":"CARTAO_VERMELHO","timeClientId":"t2","jogadorClientId":"j3"}]""");

        JsonNode r = enviar(id, jogo(versao(1, 0, "a"), true, comCartoes));

        assertTrue(r.get("avisoPro").asText().contains("Pro"));
        assertEquals(1, r.get("totalAmarelos").asInt());
        assertEquals(1, r.get("totalVermelhos").asInt());
        assertEquals(3, sql.queryForObject("select count(*) from eventos_partida e join partidas p on p.id = e.partida_id"
                + " where p.pelada_id = ?", Integer.class, id));
        // Sem cartão não há aviso
        long outra = criarPelada();
        assertFalse(enviar(outra, jogo(versao(1, 0, "a"), false, rodadas(1, 1))).has("avisoPro"));
    }

    // ---------- nome do time ----------

    @Test
    void contaMostraONomeDoTimeQueOCelularMostra() throws Exception {
        long id = criarPelada();
        // Ana e Bia empatam em estrelas; o servidor trocava para Bia
        JsonNode sumula = enviar(id, jogo(versao(1, 0, "a"), true, rodadas(1, 1)));
        List<String> nomes = new ArrayList<>();
        sumula.get("times").forEach(t -> nomes.add(t.get("nome").asText()));
        assertEquals(List.of("Ana", "Caio"), nomes.stream().sorted().toList());
    }
}
