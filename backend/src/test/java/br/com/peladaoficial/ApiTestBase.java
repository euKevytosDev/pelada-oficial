package br.com.peladaoficial;

import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.repository.PeladaRepository;
import br.com.peladaoficial.repository.UsuarioRepository;
import br.com.peladaoficial.security.JwtService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** API de verdade por HTTP: no MockMvc o erro interno não passa por /error e o 401 indevido não aparece. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
abstract class ApiTestBase {

    @Value("${local.server.port}") protected int porta;
    @Autowired protected JwtService jwt;
    @Autowired protected UsuarioRepository usuarios;
    @Autowired protected PeladaRepository peladas;
    @Autowired protected JdbcTemplate sql;

    protected final HttpClient http = HttpClient.newHttpClient();
    protected final ObjectMapper json = new ObjectMapper();
    protected Usuario dono;

    @BeforeEach
    void contaNova() {
        dono = usuarios.save(new Usuario(UUID.randomUUID() + "@teste.app", "Teste", "x"));
    }

    protected long criarPelada() throws Exception {
        HttpResponse<String> r =
                chamar("POST", "/api/peladas", "{\"nome\":\"Terça\",\"quantidadeTimes\":2,\"importarElenco\":false}");
        assertOk(r);
        return json.readTree(r.body()).get("id").asLong();
    }

    protected HttpResponse<String> sincronizar(long id, String snapshot) throws Exception {
        return chamar("POST", "/api/peladas/" + id + "/sincronizar-completa", snapshot);
    }

    protected JsonNode sumula(long id) throws Exception {
        HttpResponse<String> r = chamar("GET", "/api/peladas/" + id + "/sumula", null);
        assertOk(r);
        return json.readTree(r.body());
    }

    protected List<String> textos(long id) throws Exception {
        List<String> textos = new ArrayList<>();
        sumula(id).get("observacoes").forEach(o -> textos.add(o.get("texto").asText()));
        return textos;
    }

    protected int linhasDa(long id) {
        return sql.queryForObject("""
                select (select count(*) from partidas where pelada_id = ?)
                     + (select count(*) from times where pelada_id = ?)
                     + (select count(*) from jogadores where pelada_id = ?)
                     + (select count(*) from observacoes_pelada where pelada_id = ?)
                     + (select count(*) from eventos_partida e
                         where not exists (select 1 from partidas p where p.id = e.partida_id))""",
                Integer.class, id, id, id, id);
    }

    @SafeVarargs
    protected final List<HttpResponse<String>> juntos(Callable<HttpResponse<String>>... pedidos) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(pedidos.length);
        CountDownLatch largada = new CountDownLatch(1);
        try {
            List<Future<HttpResponse<String>>> futuros = new ArrayList<>();
            for (Callable<HttpResponse<String>> pedido : pedidos) {
                futuros.add(pool.submit(() -> {
                    largada.await();
                    return pedido.call();
                }));
            }
            largada.countDown();
            List<HttpResponse<String>> respostas = new ArrayList<>();
            for (Future<HttpResponse<String>> f : futuros) respostas.add(f.get());
            return respostas;
        } finally {
            pool.shutdownNow();
        }
    }

    protected HttpResponse<String> chamar(String metodo, String rota, String corpo) throws Exception {
        HttpRequest pedido = HttpRequest.newBuilder(uri(rota))
                .header("Authorization", "Bearer " + jwt.gerarToken(dono.getId(), dono.getEmail()))
                .header("Content-Type", "application/json")
                .method(metodo, corpo == null
                        ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(corpo))
                .build();
        return http.send(pedido, HttpResponse.BodyHandlers.ofString());
    }

    protected URI uri(String rota) {
        return URI.create("http://localhost:" + porta + rota);
    }

    static void assertOk(HttpResponse<String> r) {
        assertEquals(200, r.statusCode(), r.body());
    }

    static String descrever(HttpResponse<String> r) {
        return r.statusCode() + " " + r.body();
    }
}
