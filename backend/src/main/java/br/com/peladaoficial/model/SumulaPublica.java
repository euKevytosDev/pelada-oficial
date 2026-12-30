package br.com.peladaoficial.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;

/**
 * Cópia pública e imutável da súmula. O token abre a leitura; a pelada só serve ao dono.
 */
@Entity
@Table(name = "sumula_publica", indexes = {
        @Index(name = "uk_sumula_publica_token", columnList = "token_publico", unique = true),
        @Index(name = "idx_sumula_publica_pelada", columnList = "pelada_id")
})
@Getter
@Setter
@NoArgsConstructor
public class SumulaPublica {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Código curto, aleatório e seguro para URL. */
    @Column(name = "token_publico", nullable = false, unique = true, length = 32)
    private String tokenPublico;

    /** Origem do snapshot. Não entra no payload público. */
    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "pelada_id", nullable = false)
    private Pelada pelada;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "payload_json", nullable = false, columnDefinition = "jsonb")
    private String payloadJson;

    @Column(nullable = false)
    private int versao = 1;

    @Column(nullable = false)
    private boolean ativo = true;

    private LocalDateTime expiraEm;

    @Column(nullable = false)
    private LocalDateTime criadoEm = LocalDateTime.now();

    @Column(nullable = false)
    private LocalDateTime atualizadoEm = LocalDateTime.now();

    private LocalDateTime revogadoEm;

    public boolean vigente(LocalDateTime agora) {
        if (!ativo || revogadoEm != null) return false;
        return expiraEm == null || expiraEm.isAfter(agora);
    }
}
