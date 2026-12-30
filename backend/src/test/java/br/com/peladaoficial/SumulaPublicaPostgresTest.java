package br.com.peladaoficial;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** Mesmos cenários no Postgres da Oracle, com JSONB e a migration V3. */
@ActiveProfiles("postgres")
@Import(PostgresDeTeste.class)
@EnabledIfEnvironmentVariable(named = PostgresDeTeste.URL, matches = "jdbc:postgresql:.+")
class SumulaPublicaPostgresTest extends SumulaPublicaRepositoryTest {

    @DynamicPropertySource
    static void banco(DynamicPropertyRegistry p) {
        PostgresDeTeste.configurar(p);
    }
}
