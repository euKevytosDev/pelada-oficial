package br.com.peladaoficial.security;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.support.PropertiesLoaderUtils;
import org.springframework.mock.env.MockEnvironment;

import java.util.Properties;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** O servidor não pode iniciar em produção com um segredo que qualquer um conhece. */
class JwtSegredoTest {

    private static final String BOM = "um-segredo-qualquer-so-deste-teste-0123456789";

    private static JwtService iniciar(String segredo, String... perfis) {
        MockEnvironment ambiente = new MockEnvironment();
        ambiente.setActiveProfiles(perfis);
        return new JwtService(segredo, 60_000, ambiente);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "", "   ", "curto-demais",
            // Os dois valores que já estiveram no repositório público
            "pelada-oficial-segredo-dev-mude-em-producao-1234567890",
            "pelada-oficial-segredo-dev-mude-em-producao-123456"
    })
    void producaoNaoIniciaComSegredoInseguro(String segredo) {
        IllegalStateException e = assertThrows(IllegalStateException.class, () -> iniciar(segredo, "postgres"));
        assertTrue(e.getMessage().contains("APP_JWT_SECRET"));
    }

    @Test
    void semPerfilOuComOsDoisTambemNaoInicia() throws Exception {
        String dev = propriedades("application-local.properties").getProperty("app.jwt.secret");
        assertThrows(IllegalStateException.class, () -> iniciar(dev));
        assertThrows(IllegalStateException.class, () -> iniciar(dev, "local", "postgres"));
        assertDoesNotThrow(() -> iniciar(dev, "local"));
    }

    @Test
    void segredoProprioFunciona() {
        JwtService jwt = iniciar(BOM, "postgres");
        assertEquals(7L, jwt.extrairUsuarioId(jwt.gerarToken(7L, "a@b.c")));
    }

    @Test
    void configuracaoNaoTemValorPadrao() throws Exception {
        // O application.properties dos testes cobre o de produção no classpath: lê do disco
        Properties p = PropertiesLoaderUtils.loadProperties(
                new FileSystemResource("src/main/resources/application.properties"));
        assertEquals("${APP_JWT_SECRET:}", p.getProperty("app.jwt.secret"));
    }

    private static Properties propriedades(String arquivo) throws Exception {
        return PropertiesLoaderUtils.loadProperties(new ClassPathResource(arquivo));
    }
}
