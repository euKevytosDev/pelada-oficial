package br.com.peladaoficial;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** Mesmos endpoints da súmula pública no Postgres da Oracle. */
@ActiveProfiles("postgres")
@Import(PostgresDeTeste.class)
@EnabledIfEnvironmentVariable(named = PostgresDeTeste.URL, matches = "jdbc:postgresql:.+")
class SumulaPublicaApiPostgresTest extends SumulaPublicaApiTest {

    @DynamicPropertySource
    static void banco(DynamicPropertyRegistry p) {
        PostgresDeTeste.configurar(p);
    }
}
