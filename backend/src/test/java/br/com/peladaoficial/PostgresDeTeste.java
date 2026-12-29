package br.com.peladaoficial;

import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistry;

/**
 * Banco Postgres só de teste, com o schema das migrações e o validate de produção. O conteúdo é apagado.
 *
 * <pre>TEST_POSTGRES_URL=jdbc:postgresql://localhost:5432/pelada_test TEST_POSTGRES_USER=pelada mvn test</pre>
 */
@TestConfiguration
class PostgresDeTeste {

    static final String URL = "TEST_POSTGRES_URL";

    static void configurar(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", () -> System.getenv(URL));
        p.add("spring.datasource.username", () -> System.getenv().getOrDefault("TEST_POSTGRES_USER", "pelada"));
        p.add("spring.datasource.password", () -> System.getenv().getOrDefault("TEST_POSTGRES_PASSWORD", ""));
        p.add("spring.flyway.clean-disabled", () -> "false");
    }

    @Bean
    FlywayMigrationStrategy bancoLimpo() {
        return flyway -> {
            flyway.clean();
            flyway.migrate();
        };
    }
}
