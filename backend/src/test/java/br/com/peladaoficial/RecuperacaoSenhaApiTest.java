package br.com.peladaoficial;

import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.service.EmailContaService;
import br.com.peladaoficial.service.EnvioEmailService;
import br.com.peladaoficial.service.TokenSeguro;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.net.http.HttpResponse;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RecuperacaoSenhaApiTest extends ApiTestBase {

    @Autowired EnvioEmailService envioEmailService;
    @Autowired EmailContaService emailContaService;
    @Autowired PasswordEncoder passwordEncoder;

    @BeforeEach
    void limparCaixa() {
        envioEmailService.limparCaptura();
    }

    @Test
    void pedidoPublicoNaoRevelaSeOEmailExiste() throws Exception {
        HttpResponse<String> r = chamarSemLogin("POST", "/api/auth/esqueci-senha",
                "{\"email\":\"ninguem-" + UUID.randomUUID() + "@reidapelada.app\"}");
        assertEquals(200, r.statusCode());
        assertTrue(r.body().contains("Se existir uma conta"));
        assertTrue(envioEmailService.capturados().isEmpty());
    }

    @Test
    void recuperaSenhaEEntraComANova() throws Exception {
        String email = "org-" + UUID.randomUUID() + "@reidapelada.app";
        Usuario u = new Usuario(email, "Raian", passwordEncoder.encode("antiga1"));
        usuarios.save(u);

        HttpResponse<String> pedido = chamarSemLogin("POST", "/api/auth/esqueci-senha",
                "{\"email\":\"" + email + "\"}");
        assertEquals(200, pedido.statusCode());
        assertEquals(1, envioEmailService.capturados().size());
        String html = envioEmailService.capturados().get(0).html();
        String token = html.replaceAll("(?s).*token=([a-f0-9]{64}).*", "$1");
        assertEquals(64, token.length());

        HttpResponse<String> check = chamarSemLogin("GET", "/api/auth/redefinir-senha?token=" + token, null);
        assertEquals(200, check.statusCode());
        assertTrue(json.readTree(check.body()).get("ok").asBoolean());

        HttpResponse<String> reset = chamarSemLogin("POST", "/api/auth/redefinir-senha",
                "{\"token\":\"" + token + "\",\"senha\":\"novaSenha\"}");
        assertEquals(200, reset.statusCode());

        HttpResponse<String> loginVelho = chamarSemLogin("POST", "/api/auth/login",
                "{\"email\":\"" + email + "\",\"senha\":\"antiga1\"}");
        assertEquals(401, loginVelho.statusCode());

        HttpResponse<String> loginNovo = chamarSemLogin("POST", "/api/auth/login",
                "{\"email\":\"" + email + "\",\"senha\":\"novaSenha\"}");
        assertEquals(200, loginNovo.statusCode());

        HttpResponse<String> reuso = chamarSemLogin("POST", "/api/auth/redefinir-senha",
                "{\"token\":\"" + token + "\",\"senha\":\"outraSenha\"}");
        assertEquals(400, reuso.statusCode());
    }

    @Test
    void contaGoogleRecebeAvisoSemLinkDeSenha() throws Exception {
        String email = "google-" + UUID.randomUUID() + "@reidapelada.app";
        Usuario u = new Usuario(email, "Google", null);
        u.setGoogleId("gid-" + UUID.randomUUID());
        usuarios.save(u);

        HttpResponse<String> pedido = chamarSemLogin("POST", "/api/auth/esqueci-senha",
                "{\"email\":\"" + email + "\"}");
        assertEquals(200, pedido.statusCode());
        assertEquals(1, envioEmailService.capturados().size());
        assertTrue(envioEmailService.capturados().get(0).assunto().contains("Google"));
        assertFalse(envioEmailService.capturados().get(0).html().contains("token="));
    }

    @Test
    void descadastroDesligaOResumoSemanal() throws Exception {
        Usuario u = usuarios.save(new Usuario("semanal-" + UUID.randomUUID() + "@reidapelada.app", "Dono", "hash"));
        emailContaService.garantirTokenDescadastro(u);
        String token = usuarios.findById(u.getId()).orElseThrow().getTokenDescadastro();

        HttpResponse<String> r = chamarSemLogin("POST", "/api/public/email/descadastrar?token=" + token, "");
        assertEquals(200, r.statusCode());
        assertFalse(usuarios.findById(u.getId()).orElseThrow().isEmailsSemanais());
    }

    @Test
    void hashDoTokenNaoGuardaOValorAberto() {
        String token = TokenSeguro.gerar();
        assertEquals(64, token.length());
        assertEquals(64, TokenSeguro.hash(token).length());
        assertFalse(token.equals(TokenSeguro.hash(token)));
    }

    private HttpResponse<String> chamarSemLogin(String metodo, String caminho, String corpo) throws Exception {
        var builder = java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://127.0.0.1:" + porta + caminho))
                .header("Content-Type", "application/json");
        if ("GET".equals(metodo)) builder.GET();
        else builder.method(metodo, corpo == null
                ? java.net.http.HttpRequest.BodyPublishers.noBody()
                : java.net.http.HttpRequest.BodyPublishers.ofString(corpo));
        return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
