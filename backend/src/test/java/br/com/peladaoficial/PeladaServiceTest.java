package br.com.peladaoficial;

import br.com.peladaoficial.model.Jogador;
import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.Time;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** PeladaService: no máximo uma aberta por conta, mesmo com pedidos simultâneos, e o nome automático do time. */
class PeladaServiceTest extends ApiTestBase {

    private static final String NOVA = "{\"nome\":\"Terça\",\"quantidadeTimes\":2,\"importarElenco\":false}";
    private static final String COM_TIMES = """
            {"encerrar":false,"jogadores":[{"clientId":"j1","nome":"Ana","estrelas":5},{"clientId":"j2","nome":"Bia","estrelas":5}],
             "times":[{"clientId":"t1","nome":"Ana","jogadorClientIds":["j1"]},{"clientId":"t2","nome":"Bia","jogadorClientIds":["j2"]}],
             "partidas":[],"observacoes":[]}""";

    @Autowired DataSource banco;
    @Autowired PlatformTransactionManager transacoes;

    private int abertas() {
        return sql.queryForObject("select count(*) from peladas where usuario_id = ? and status <> 'ENCERRADA'",
                Integer.class, dono.getId());
    }

    private String status(long id) {
        return sql.queryForObject("select status from peladas where id = ?", String.class, id);
    }

    private HttpResponse<String> reabrir(long id) throws Exception {
        return chamar("POST", "/api/peladas/" + id + "/reabrir", "{}");
    }

    private long encerradaComTimes() throws Exception {
        long id = criarPelada();
        assertOk(sincronizar(id, COM_TIMES));
        assertOk(sincronizar(id, COM_TIMES.replace("\"encerrar\":false", "\"encerrar\":true")));
        return id;
    }

    @Test
    void criarFechaORascunhoAntesDeInserirANova() throws Exception {
        long primeira = criarPelada();
        long segunda = criarPelada();
        assertEquals("ENCERRADA", status(primeira));
        assertEquals("AGUARDANDO", status(segunda));
        assertEquals(1, abertas());
    }

    @Test
    void criarJuntoComOutroCriarDeixaUmaAberta() throws Exception {
        for (int vez = 0; vez < 10; vez++) {
            for (HttpResponse<String> r : juntos(
                    () -> chamar("POST", "/api/peladas", NOVA),
                    () -> chamar("POST", "/api/peladas", NOVA),
                    () -> chamar("POST", "/api/peladas", NOVA))) assertOk(r);
            assertEquals(1, abertas());
        }
    }

    @Test
    void criarDuranteOPrimeiroEnvioNaoFechaPeladaComTimes() throws Exception {
        for (int vez = 0; vez < 15; vez++) {
            long id = criarPelada();
            List<HttpResponse<String>> r = juntos(
                    () -> sincronizar(id, COM_TIMES),
                    () -> chamar("POST", "/api/peladas", NOVA));

            assertOk(r.get(0));
            // Criar antes do envio fecha o rascunho; depois dele, recusa. Nunca fecha a que já tem times
            if (r.get(1).statusCode() == 409) assertEquals("EM_ANDAMENTO", status(id));
            else assertOk(r.get(1));
            assertEquals(1, abertas());
            sql.update("update peladas set status = 'ENCERRADA' where usuario_id = ?", dono.getId());
        }
    }

    @Test
    void criarEsperaOEnvioQueEstaGravandoOsTimes() throws Exception {
        long id = criarPelada();
        ExecutorService pool = Executors.newSingleThreadExecutor();
        try (Connection envio = banco.getConnection()) {
            envio.setAutoCommit(false);
            // Como o sync: trava a pelada e grava os times sem ter terminado
            try (Statement st = envio.createStatement()) {
                st.executeQuery("select id from peladas where id = " + id + " for update");
                st.executeUpdate("insert into times (cor, derrotas, empates, gols_contra, gols_pro, nome, nome_manual, pontos,"
                        + " vitorias, pelada_id) values ('#111', 0, 0, 0, 0, 'Ana', false, 0, 0, " + id + ")");
            }
            Future<HttpResponse<String>> criar = pool.submit(() -> chamar("POST", "/api/peladas", NOVA));
            assertThrows(TimeoutException.class, () -> criar.get(400, TimeUnit.MILLISECONDS));
            envio.commit();

            assertEquals(409, criar.get(10, TimeUnit.SECONDS).statusCode());
            assertEquals("AGUARDANDO", status(id));
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void mudarOutroCampoNaoVoltaARevisao() throws Exception {
        long id = criarPelada();
        new TransactionTemplate(transacoes).executeWithoutResult(t -> {
            Pelada lida = peladas.findById(id).orElseThrow();
            // Um envio grava enquanto esta tela ainda tem a pelada antiga na mão
            try (Connection envio = banco.getConnection(); Statement st = envio.createStatement()) {
                st.executeUpdate("update peladas set revisao = 8 where id = " + id);
            } catch (SQLException e) {
                throw new IllegalStateException(e);
            }
            lida.setNome("Quarta");
        });
        assertEquals(8, sql.queryForObject("select revisao from peladas where id = ?", Integer.class, id));
        assertEquals("Quarta", sql.queryForObject("select nome from peladas where id = ?", String.class, id));
    }

    @Test
    void reabrirJuntoComCriarDeixaUmaAberta() throws Exception {
        for (int vez = 0; vez < 10; vez++) {
            long antiga = encerradaComTimes();
            List<HttpResponse<String>> r = juntos(() -> reabrir(antiga), () -> chamar("POST", "/api/peladas", NOVA));
            for (HttpResponse<String> x : r) assertTrue(List.of(200, 400, 409).contains(x.statusCode()), descrever(x));
            assertEquals(1, abertas());
            sql.update("update peladas set status = 'ENCERRADA' where usuario_id = ?", dono.getId());
        }
    }

    @Test
    void reabrirSozinhaFuncionaERespeitaAs24Horas() throws Exception {
        long id = encerradaComTimes();
        assertOk(reabrir(id));
        assertEquals("EM_ANDAMENTO", status(id));
        assertEquals(400, reabrir(id).statusCode());

        sql.update("update peladas set status = 'ENCERRADA', encerrada_em = ? where id = ?",
                LocalDateTime.now().minusHours(30), id);
        assertEquals(400, reabrir(id).statusCode());
    }

    @Test
    void nomeAutomaticoEmpatadoEhOPrimeiroDoAlfabeto() {
        // Mesmos casos de tests/revisao.test.js
        assertEquals("Ana", nomeDoTime("Bia", "Ana", "Caio"));
        assertEquals("Álvaro", nomeDoTime("Bruno", "Álvaro", "Zeca"));
        assertEquals("ana", nomeDoTime("Bia", "ana"));
        assertEquals("Ana", nomeDoTime("Ána", "Ana"));
        assertEquals("Ana", nomeDoTime("Ana", "Ána"));
    }

    private static String nomeDoTime(String... nomes) {
        Time time = new Time();
        for (String nome : nomes) {
            Jogador j = new Jogador();
            j.setNome(nome);
            j.setEstrelas(4);
            j.setGoleiro(false);
            time.getJogadores().add(j);
        }
        return time.getJogadorMaisEstrelado().orElseThrow().getNome();
    }
}
