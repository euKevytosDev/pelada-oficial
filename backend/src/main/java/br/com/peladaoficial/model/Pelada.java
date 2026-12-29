package br.com.peladaoficial.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.ColumnDefault;
import org.hibernate.annotations.DynamicUpdate;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Uma sessão de pelada (do cadastro até "Encerrar pelada").
 */
@Entity
// Só as colunas alteradas: quem muda o status sem a trava não regrava uma revisão antiga
@DynamicUpdate
@Table(name = "peladas", indexes = @Index(
        name = "uk_peladas_usuario_chave_idempotencia",
        columnList = "usuario_id, chave_idempotencia",
        unique = true))
@Getter
@Setter
@NoArgsConstructor
public class Pelada {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String nome = "Minha pelada";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StatusPelada status = StatusPelada.AGUARDANDO;

    /** Quantos times serão formados no sorteio. */
    @Column(nullable = false)
    private Integer quantidadeTimes = 2;

    @Column(nullable = false)
    private LocalDateTime criadaEm = LocalDateTime.now();

    private LocalDateTime encerradaEm;

    /** Goleiro escolhido como campeão no desempate de pênaltis (nome na foto da Luva). */
    @Column(length = 80)
    private String goleiroCampeaoPenaltis;

    /** Resultado do desempate (placar, campeão e cobranças) para a súmula. */
    @Column(columnDefinition = "text")
    private String penaltisJson;

    /** Dono da pelada (conta logada). */
    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "usuario_id", nullable = false)
    private Usuario usuario;

    /** Idempotency-Key do POST que criou a pelada: repetir a chave devolve esta mesma pelada. */
    @Column(name = "chave_idempotencia", length = 80)
    private String chaveIdempotencia;

    /** Sobe a cada snapshot gravado. 0 = só recebeu envios de versões do app sem revisão. */
    @Column(nullable = false)
    @ColumnDefault("0")
    private long revisao;

    /** Cópia do jogo (celular + importação) que gravou a revisão atual. */
    @Column(name = "revisao_origem", length = 64)
    private String revisaoOrigem;

    @OneToMany(mappedBy = "pelada", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Jogador> jogadores = new ArrayList<>();

    @OneToMany(mappedBy = "pelada", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Time> times = new ArrayList<>();

    @OneToMany(mappedBy = "pelada", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Partida> partidas = new ArrayList<>();
}
