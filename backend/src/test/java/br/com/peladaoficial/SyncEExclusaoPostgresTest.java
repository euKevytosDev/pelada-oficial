package br.com.peladaoficial;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * Os mesmos cenários no Postgres, com o perfil de produção (dialeto e lotes).
 * O schema é criado e apagado: use um banco só de teste.
 *
 * <pre>TEST_POSTGRES_URL=jdbc:postgresql://localhost:5432/pelada_test TEST_POSTGRES_USER=pelada mvn test</pre>
 */
@ActiveProfiles("postgres")
@EnabledIfEnvironmentVariable(named = "TEST_POSTGRES_URL", matches = "jdbc:postgresql:.+")
class SyncEExclusaoPostgresTest extends SyncEExclusaoTest {

    @DynamicPropertySource
    static void banco(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", () -> System.getenv("TEST_POSTGRES_URL"));
        p.add("spring.datasource.username", () -> System.getenv().getOrDefault("TEST_POSTGRES_USER", "pelada"));
        p.add("spring.datasource.password", () -> System.getenv().getOrDefault("TEST_POSTGRES_PASSWORD", ""));
        // O perfil não define isto; fixo aqui para nunca herdar o "update" de produção
        p.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
    }
}
