package br.com.peladaoficial;

import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.StatusPelada;
import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.repository.PartidaRepository;
import br.com.peladaoficial.repository.PeladaRepository;
import br.com.peladaoficial.repository.TimeRepository;
import br.com.peladaoficial.repository.UsuarioRepository;
import br.com.peladaoficial.security.JwtService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** criar / descartar / encerrar pela API real (segurança, transação e banco H2). */
@SpringBootTest
@AutoConfigureMockMvc
class PeladaAcoesDestrutivasTest {

    private static final String NOVA = "{\"nome\":\"Nova\",\"quantidadeTimes\":2,\"importarElenco\":false}";
    private static final String JOGADORES = """
            "jogadores":[{"clientId":"j1","nome":"Ana","estrelas":5,"goleiro":false},
                         {"clientId":"j2","nome":"Bia","estrelas":5,"goleiro":false}],
            "times":[{"clientId":"t1","nome":"A","jogadorClientIds":["j1"]},
                     {"clientId":"t2","nome":"B","jogadorClientIds":["j2"]}]""";
    private static final String SO_TIMES = "{\"encerrar\":false," + JOGADORES + ",\"partidas\":[]}";
    private static final String COM_PARTIDA = "{\"encerrar\":false," + JOGADORES + """
            ,"partidas":[{"clientId":"p1","numeroRodada":1,"timeAClientId":"t1","timeBClientId":"t2",
                          "golsTimeA":2,"golsTimeB":1,"status":"FINALIZADA","eventos":[]}]}""";

    @Autowired MockMvc mvc;
    @Autowired JwtService jwt;
    @Autowired UsuarioRepository usuarios;
    @Autowired PeladaRepository peladas;
    @Autowired TimeRepository times;
    @Autowired PartidaRepository partidas;

    private final ObjectMapper json = new ObjectMapper();
    private Usuario dono;

    @BeforeEach
    void contaNova() {
        dono = novaConta();
    }

    // ---------- criar ----------

    @Test
    void criarComPartidasNoServidorDevolve409ENaoEncerraAAtual() throws Exception {
        long atual = criarPelada();
        sincronizar(atual, COM_PARTIDA);

        MockHttpServletResponse r = criar(dono, null);

        assertEquals(409, r.getStatus());
        assertTrue(corpo(r).get("message").asText().contains("em andamento"));
        assertEquals(StatusPelada.EM_ANDAMENTO, status(atual));
        assertEquals(1, partidas.countByPeladaId(atual));
        assertEquals(1, peladasDaConta().size());
    }

    @Test
    void criarComSoTimesNoServidorDevolve409() throws Exception {
        long atual = criarPelada();
        sincronizar(atual, SO_TIMES);

        assertEquals(409, criar(dono, null).getStatus());
        assertEquals(StatusPelada.EM_ANDAMENTO, status(atual));
        assertEquals(2, times.countByPeladaId(atual));
    }

    @Test
    void criarComRascunhoVazioFechaORascunho() throws Exception {
        long rascunho = criarPelada();

        long nova = id(criar(dono, null));

        assertNotEquals(rascunho, nova);
        assertEquals(StatusPelada.ENCERRADA, status(rascunho));
        assertEquals(StatusPelada.AGUARDANDO, status(nova));
    }

    @Test
    void criarDepoisDeFinalizarFunciona() throws Exception {
        long atual = criarPelada();
        sincronizar(atual, COM_PARTIDA.replace("\"encerrar\":false", "\"encerrar\":true"));

        assertEquals(200, criar(dono, null).getStatus());
        assertEquals(1, partidas.countByPeladaId(atual));
    }

    @Test
    void mesmaChaveDevolveAMesmaPelada() throws Exception {
        long primeira = id(criar(dono, "chave-1"));
        long repetida = id(criar(dono, "chave-1"));

        assertEquals(primeira, repetida);
        assertEquals(StatusPelada.AGUARDANDO, status(primeira));
        assertEquals(1, peladasDaConta().size());
    }

    @Test
    void mesmaChaveDevolveAPeladaMesmoDepoisDosTimes() throws Exception {
        long primeira = id(criar(dono, "chave-1"));
        sincronizar(primeira, SO_TIMES);

        assertEquals(primeira, id(criar(dono, "chave-1")));
        assertEquals(StatusPelada.EM_ANDAMENTO, status(primeira));
    }

    @Test
    void chaveValeSoDentroDaConta() throws Exception {
        Usuario outra = novaConta();
        assertNotEquals(id(criar(dono, "chave-igual")), id(criar(outra, "chave-igual")));
    }

    @Test
    void chaveLongaDemaisDevolve400() throws Exception {
        assertEquals(400, criar(dono, "x".repeat(81)).getStatus());
        assertTrue(peladasDaConta().isEmpty());
    }

    @Test
    void toquesSimultaneosComAMesmaChaveCriamUmaSo() throws Exception {
        int toques = 6;
        ExecutorService pool = Executors.newFixedThreadPool(toques);
        CountDownLatch largada = new CountDownLatch(1);
        try {
            List<Future<Long>> respostas = new ArrayList<>();
            for (int i = 0; i < toques; i++) {
                respostas.add(pool.submit(() -> {
                    largada.await();
                    return id(criar(dono, "toque-duplo"));
                }));
            }
            largada.countDown();
            Set<Long> ids = new HashSet<>();
            for (Future<Long> f : respostas) ids.add(f.get());

            assertEquals(1, ids.size());
            assertEquals(1, peladasDaConta().size());
        } finally {
            pool.shutdownNow();
        }
    }

    // ---------- descartar ----------

    @Test
    void descartarRascunhoApaga() throws Exception {
        long rascunho = criarPelada();

        assertEquals(204, chamar(dono, delete("/api/peladas/" + rascunho + "/descartar")).getStatus());
        assertFalse(peladas.existsById(rascunho));
        assertEquals(404, chamar(dono, delete("/api/peladas/" + rascunho + "/descartar")).getStatus());
    }

    @Test
    void descartarEmAndamentoDevolve409EPreservaTudo() throws Exception {
        long atual = criarPelada();
        sincronizar(atual, COM_PARTIDA);

        assertEquals(409, chamar(dono, delete("/api/peladas/" + atual + "/descartar")).getStatus());
        assertEquals(StatusPelada.EM_ANDAMENTO, status(atual));
        assertEquals(1, partidas.countByPeladaId(atual));
        assertEquals(2, times.countByPeladaId(atual));
    }

    @Test
    void descartarEncerradaDevolve409() throws Exception {
        long atual = criarPelada();
        sincronizar(atual, COM_PARTIDA.replace("\"encerrar\":false", "\"encerrar\":true"));

        assertEquals(409, chamar(dono, delete("/api/peladas/" + atual + "/descartar")).getStatus());
        assertEquals(1, partidas.countByPeladaId(atual));
    }

    @Test
    void descartarAguardandoComPartidasDevolve409() throws Exception {
        long atual = criarPelada();
        sincronizar(atual, COM_PARTIDA);
        Pelada p = peladas.findById(atual).orElseThrow();
        p.setStatus(StatusPelada.AGUARDANDO);
        peladas.save(p);

        assertEquals(409, chamar(dono, delete("/api/peladas/" + atual + "/descartar")).getStatus());
        assertEquals(1, partidas.countByPeladaId(atual));
    }

    @Test
    void descartarPeladaDeOutraContaDevolve404() throws Exception {
        long atual = criarPelada();

        assertEquals(404, chamar(novaConta(), delete("/api/peladas/" + atual + "/descartar")).getStatus());
        assertTrue(peladas.existsById(atual));
    }

    // ---------- encerrar ----------

    @Test
    void encerrarVaziaDevolve409EContinuaAberta() throws Exception {
        long vazia = criarPelada();

        assertEquals(409, chamar(dono, post("/api/peladas/" + vazia + "/encerrar")).getStatus());
        assertEquals(StatusPelada.AGUARDANDO, status(vazia));
    }

    @Test
    void encerrarComPartidasDevolveASumulaERepetirNaoMudaAHora() throws Exception {
        long atual = criarPelada();
        sincronizar(atual, COM_PARTIDA);

        MockHttpServletResponse r = chamar(dono, post("/api/peladas/" + atual + "/encerrar"));
        assertEquals(200, r.getStatus());
        assertEquals(1, corpo(r).get("partidas").size());
        assertEquals(StatusPelada.ENCERRADA, status(atual));

        LocalDateTime hora = peladas.findById(atual).orElseThrow().getEncerradaEm();
        assertEquals(200, chamar(dono, post("/api/peladas/" + atual + "/encerrar")).getStatus());
        assertEquals(hora, peladas.findById(atual).orElseThrow().getEncerradaEm());
    }

    @Test
    void encerrarAtivasIgnoraAsVazias() throws Exception {
        long vazia = criarPelada();
        MockHttpServletResponse r = chamar(dono, post("/api/peladas/encerrar-ativas"));
        assertEquals(0, corpo(r).get("encerradas").asInt());
        assertEquals(1, corpo(r).get("ignoradas").asInt());
        assertEquals(StatusPelada.AGUARDANDO, status(vazia));

        sincronizar(vazia, SO_TIMES);
        r = chamar(dono, post("/api/peladas/encerrar-ativas"));
        assertEquals(1, corpo(r).get("encerradas").asInt());
        assertEquals(0, corpo(r).get("ignoradas").asInt());
        assertEquals(StatusPelada.ENCERRADA, status(vazia));
    }

    // ---------- apoio ----------

    private Usuario novaConta() {
        return usuarios.save(new Usuario(UUID.randomUUID() + "@teste.app", "Teste", "x"));
    }

    private long criarPelada() throws Exception {
        return id(criar(dono, null));
    }

    private MockHttpServletResponse criar(Usuario conta, String chave) throws Exception {
        MockHttpServletRequestBuilder req = post("/api/peladas").content(NOVA);
        if (chave != null) req.header("Idempotency-Key", chave);
        return chamar(conta, req);
    }

    private void sincronizar(long id, String snapshot) throws Exception {
        MockHttpServletResponse r =
                chamar(dono, post("/api/peladas/" + id + "/sincronizar-completa").content(snapshot));
        assertEquals(200, r.getStatus(), r.getContentAsString());
    }

    private MockHttpServletResponse chamar(Usuario conta, MockHttpServletRequestBuilder req) throws Exception {
        return mvc.perform(req.contentType(MediaType.APPLICATION_JSON)
                .header("Authorization", "Bearer " + jwt.gerarToken(conta.getId(), conta.getEmail())))
                .andReturn().getResponse();
    }

    private JsonNode corpo(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsByteArray());
    }

    private long id(MockHttpServletResponse r) throws Exception {
        assertEquals(200, r.getStatus(), r.getContentAsString());
        return corpo(r).get("id").asLong();
    }

    private StatusPelada status(long id) {
        return peladas.findById(id).orElseThrow().getStatus();
    }

    private List<Pelada> peladasDaConta() {
        return peladas.findByUsuarioOrderByCriadaEmDesc(dono);
    }
}
