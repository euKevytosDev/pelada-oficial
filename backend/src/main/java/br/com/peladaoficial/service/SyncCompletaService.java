package br.com.peladaoficial.service;

import br.com.peladaoficial.dto.ElencoItemRequest;
import br.com.peladaoficial.dto.SyncCompletaRequest;
import br.com.peladaoficial.model.*;
import br.com.peladaoficial.repository.*;
import br.com.peladaoficial.security.AuthSupport;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Recria uma pelada a partir do snapshot local do cliente em uma única transação.
 */
@Service
public class SyncCompletaService {

    private static final Logger log = LoggerFactory.getLogger(SyncCompletaService.class);

    private final PeladaRepository peladaRepository;
    private final JogadorRepository jogadorRepository;
    private final TimeRepository timeRepository;
    private final PartidaRepository partidaRepository;
    private final EventoPartidaRepository eventoRepository;
    private final ObservacaoPeladaRepository observacaoRepository;
    private final PeladaService peladaService;
    private final ResumoService resumoService;
    private final AuthSupport authSupport;
    private final AssinaturaService assinaturaService;

    public SyncCompletaService(PeladaRepository peladaRepository,
                               JogadorRepository jogadorRepository,
                               TimeRepository timeRepository,
                               PartidaRepository partidaRepository,
                               EventoPartidaRepository eventoRepository,
                               ObservacaoPeladaRepository observacaoRepository,
                               PeladaService peladaService,
                               ResumoService resumoService,
                               AuthSupport authSupport,
                               AssinaturaService assinaturaService) {
        this.peladaRepository = peladaRepository;
        this.jogadorRepository = jogadorRepository;
        this.timeRepository = timeRepository;
        this.partidaRepository = partidaRepository;
        this.eventoRepository = eventoRepository;
        this.observacaoRepository = observacaoRepository;
        this.peladaService = peladaService;
        this.resumoService = resumoService;
        this.authSupport = authSupport;
        this.assinaturaService = assinaturaService;
    }

    @Transactional
    public Map<String, Object> sincronizar(Long peladaId, SyncCompletaRequest request) {
        Pelada pelada = peladaRepository.findByIdAndUsuario(peladaId, authSupport.usuarioAtual())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pelada não encontrada"));
        // Permite reenviar snapshot mesmo se o cliente já marcou ENCERRADA
        // (encerrar rápido no app para sumir de "Continuar", sync completo depois).
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Snapshot da pelada é obrigatório");
        }

        int partidasAtuais = (int) partidaRepository.countByPeladaId(peladaId);
        int timesAtuais = (int) timeRepository.countByPeladaId(peladaId);
        int jogadoresAtuais = (int) jogadorRepository.countByPeladaId(peladaId);
        int novasPartidas = lista(request.getPartidas()).size();
        int novosTimes = lista(request.getTimes()).size();
        int novosJogadores = lista(request.getJogadores()).size();
        boolean encerrar = Boolean.TRUE.equals(request.getEncerrar());
        boolean jaEncerrada = pelada.getStatus() == StatusPelada.ENCERRADA;

        // Não encerra pelada vazia: a súmula ainda está só no celular.
        if (encerrar && SyncSnapshotGuard.encerrarSemSumula(timesAtuais, partidasAtuais, novosTimes, novasPartidas)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "A súmula ainda não chegou ao servidor. Abra a pelada no celular que jogou e finalize de novo.");
        }

        // Sync mais pobre que o já salvo NÃO pode apagar súmula/partidas.
        boolean maisPobre = SyncSnapshotGuard.maisPobreQueSalvo(
                partidasAtuais, timesAtuais, jogadoresAtuais,
                novasPartidas, novosTimes, novosJogadores);

        if (maisPobre) {
            if (encerrar && !jaEncerrada) {
                pelada.setStatus(StatusPelada.ENCERRADA);
                pelada.setEncerradaEm(LocalDateTime.now());
                peladaRepository.flush();
            }
            return encerrar ? resumoService.montar(peladaId) : respostaRapida(pelada);
        }

        limparSnapshotAnterior(peladaId);
        // DELETE em lote limpa o persistence context — recarrega a pelada pra status gravar de verdade
        pelada = peladaRepository.findByIdAndUsuario(peladaId, authSupport.usuarioAtual())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pelada não encontrada"));

        Map<String, Jogador> jogadores = criarJogadores(pelada, request.getJogadores());
        Map<String, Time> times = criarTimes(pelada, request.getTimes(), jogadores);
        criarPartidas(pelada, request.getPartidas(), times, jogadores);
        criarObservacoes(pelada, request.getObservacoes(), jogadores);

        jogadorRepository.flush();

        // Elenco da conta: une os jogadores da pelada, sem os que o usuário removeu.
        // Roda depois do commit, em transação própria — falha no elenco não derruba a súmula.
        if (!jogadores.isEmpty()) {
            List<ElencoItemRequest> removidos = request.getElencoRemovidos() != null
                    ? new ArrayList<>(request.getElencoRemovidos())
                    : List.of();
            agendarElencoAposCommit(
                    authSupport.usuarioAtual().getId(),
                    PeladaService.itensDeJogadores(jogadores.values()),
                    removidos);
        }

        if (encerrar) {
            pelada.setStatus(StatusPelada.ENCERRADA);
            if (pelada.getEncerradaEm() == null) {
                pelada.setEncerradaEm(LocalDateTime.now());
            }
        } else {
            if (jaEncerrada) {
                // Sync atrasado do celular NÃO pode reabrir após Finalizar.
                pelada.setStatus(StatusPelada.ENCERRADA);
            } else if (!times.isEmpty() || !lista(request.getPartidas()).isEmpty()) {
                pelada.setStatus(StatusPelada.EM_ANDAMENTO);
                pelada.setEncerradaEm(null);
            } else {
                pelada.setStatus(StatusPelada.AGUARDANDO);
                pelada.setEncerradaEm(null);
            }
        }

        peladaRepository.saveAndFlush(pelada);
        // Salvar times / sync durante o jogo: não monta súmula completa (era o maior custo)
        return encerrar ? resumoService.montar(peladaId) : respostaRapida(pelada);
    }

    private void agendarElencoAposCommit(Long usuarioId, List<ElencoItemRequest> itens, List<ElencoItemRequest> removidos) {
        Runnable tarefa = () -> {
            try {
                peladaService.atualizarElencoConta(usuarioId, itens, removidos);
            } catch (Exception e) {
                log.warn("Elenco da conta {} não atualizado após sync: {}", usuarioId, e.toString());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    // Fora da thread da requisição: a resposta do sync não espera o elenco
                    ELENCO_EXECUTOR.execute(tarefa);
                }
            });
        } else {
            ELENCO_EXECUTOR.execute(tarefa);
        }
    }

    private static final ExecutorService ELENCO_EXECUTOR = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "elenco-pos-sync");
        t.setDaemon(true);
        return t;
    });

    private Map<String, Object> respostaRapida(Pelada pelada) {
        Map<String, Object> out = new HashMap<>();
        out.put("ok", true);
        Map<String, Object> p = new HashMap<>();
        p.put("id", pelada.getId());
        p.put("nome", pelada.getNome());
        p.put("status", pelada.getStatus() != null ? pelada.getStatus().name() : null);
        out.put("pelada", p);
        return out;
    }

    private void limparSnapshotAnterior(Long peladaId) {
        observacaoRepository.deleteByPeladaId(peladaId);
        eventoRepository.deleteByPeladaId(peladaId);
        partidaRepository.deleteByPeladaId(peladaId);
        jogadorRepository.clearTimeByPeladaId(peladaId);
        timeRepository.deleteByPeladaId(peladaId);
        jogadorRepository.deleteByPeladaId(peladaId);
        jogadorRepository.flush();
    }

    private Map<String, Jogador> criarJogadores(Pelada pelada, List<SyncCompletaRequest.JogadorSync> snapshot) {
        Map<String, Jogador> jogadores = new LinkedHashMap<>();
        List<Jogador> lote = new ArrayList<>();
        List<String> clientIds = new ArrayList<>();
        for (SyncCompletaRequest.JogadorSync item : lista(snapshot)) {
            String clientId = obrigatorio(item.getClientId(), "clientId do jogador");
            String nome = obrigatorio(item.getNome(), "nome do jogador");
            boolean goleiro = Boolean.TRUE.equals(item.getGoleiro());
            if (!goleiro && item.getEstrelas() == null) {
                throw erro("Informe as estrelas do jogador " + clientId);
            }

            Jogador jogador = new Jogador(nome, goleiro ? 0 : item.getEstrelas(), goleiro, pelada);
            jogador.setApto(!Boolean.FALSE.equals(item.getApto()));
            lote.add(jogador);
            clientIds.add(clientId.trim());
        }
        List<Jogador> salvos = jogadorRepository.saveAll(lote);
        for (int i = 0; i < salvos.size(); i++) {
            adicionarUnico(jogadores, clientIds.get(i), salvos.get(i), "jogador");
        }
        return jogadores;
    }

    private Map<String, Time> criarTimes(Pelada pelada,
                                         List<SyncCompletaRequest.TimeSync> snapshot,
                                         Map<String, Jogador> jogadores) {
        Map<String, Time> times = new LinkedHashMap<>();
        List<SyncCompletaRequest.TimeSync> itens = lista(snapshot);
        List<Time> loteTimes = new ArrayList<>();
        List<String> clientIds = new ArrayList<>();

        for (SyncCompletaRequest.TimeSync item : itens) {
            String clientId = obrigatorio(item.getClientId(), "clientId do time");
            String nome = obrigatorio(item.getNome(), "nome do time");
            Time time = new Time(nome, valorOuPadrao(item.getCor(), "#1B5E20"), pelada);
            time.setNomeManual(Boolean.TRUE.equals(item.getNomeManual()));
            // Não copia pontos/gols do payload: criarPartidas→finalizar() já calcula.
            // Copiar + finalizar duplicava classificação na súmula do servidor.
            loteTimes.add(time);
            clientIds.add(clientId.trim());
        }
        List<Time> salvos = timeRepository.saveAll(loteTimes);
        for (int i = 0; i < salvos.size(); i++) {
            adicionarUnico(times, clientIds.get(i), salvos.get(i), "time");
        }

        List<Jogador> paraAtualizar = new ArrayList<>();
        for (SyncCompletaRequest.TimeSync item : itens) {
            Time time = times.get(item.getClientId().trim());
            for (String jogadorClientId : lista(item.getJogadorClientIds())) {
                Jogador jogador = buscar(jogadores, jogadorClientId, "jogador");
                if (jogador.getTime() != null) {
                    throw erro("Jogador " + jogadorClientId + " foi informado em mais de um time");
                }
                jogador.setTime(time);
                time.getJogadores().add(jogador);
                paraAtualizar.add(jogador);
            }
            if (!Boolean.TRUE.equals(time.getNomeManual())) {
                time.atualizarNomeAutomaticoSePreciso();
            }
        }
        if (!paraAtualizar.isEmpty()) {
            jogadorRepository.saveAll(paraAtualizar);
        }
        return times;
    }

    private void criarPartidas(Pelada pelada,
                               List<SyncCompletaRequest.PartidaSync> snapshot,
                               Map<String, Time> times,
                               Map<String, Jogador> jogadores) {
        List<SyncCompletaRequest.PartidaSync> partidas = new ArrayList<>(lista(snapshot));
        partidas.sort(Comparator.comparing(
                SyncCompletaRequest.PartidaSync::getNumeroRodada,
                Comparator.nullsLast(Comparator.naturalOrder())
        ));

        for (int i = 0; i < partidas.size(); i++) {
            SyncCompletaRequest.PartidaSync item = partidas.get(i);
            Time timeA = buscar(times, item.getTimeAClientId(), "time A");
            Time timeB = buscar(times, item.getTimeBClientId(), "time B");
            if (timeA.getId().equals(timeB.getId())) {
                throw erro("Uma partida precisa ter dois times diferentes");
            }

            Partida partida = new Partida();
            partida.setPelada(pelada);
            partida.setTimeA(timeA);
            partida.setTimeB(timeB);
            partida.setNumeroRodada(item.getNumeroRodada() != null ? item.getNumeroRodada() : i + 1);
            partida.setStatus(StatusPartida.EM_ANDAMENTO);
            partida = partidaRepository.save(partida);

            for (SyncCompletaRequest.EventoSync evento : lista(item.getEventos())) {
                registrarEvento(partida, evento, times, jogadores);
            }

            // O placar do snapshot é a fonte final, inclusive para partidas sem autoria de todos os gols.
            partida.setGolsTimeA(valorOuZero(item.getGolsTimeA()));
            partida.setGolsTimeB(valorOuZero(item.getGolsTimeB()));
            if (item.getStatus() == StatusPartida.FINALIZADA) {
                finalizar(partida);
            }
        }
    }

    private void registrarEvento(Partida partida,
                                 SyncCompletaRequest.EventoSync item,
                                 Map<String, Time> times,
                                 Map<String, Jogador> jogadores) {
        if (item.getTipo() == null) {
            throw erro("Tipo do evento é obrigatório");
        }
        if (item.getTipo() == TipoEvento.CARTAO_AMARELO || item.getTipo() == TipoEvento.CARTAO_VERMELHO) {
            Usuario usuario = authSupport.usuarioAtual();
            assinaturaService.garantirTrialEMap(usuario);
            if (!assinaturaService.proAtivo(usuario)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cartões fazem parte do Rei da Pelada Pro");
            }
        }
        Time time = buscar(times, item.getTimeClientId(), "time do evento");
        if (!time.getId().equals(partida.getTimeA().getId()) && !time.getId().equals(partida.getTimeB().getId())) {
            throw erro("Time do evento não participa da partida");
        }
        Jogador jogador = buscar(jogadores, item.getJogadorClientId(), "jogador do evento");
        Jogador goleiro = null;
        Jogador assistencia = null;

        if (item.getTipo() == TipoEvento.GOL) {
            if (item.getGoleiroClientId() != null && !item.getGoleiroClientId().isBlank()) {
                goleiro = buscar(jogadores, item.getGoleiroClientId(), "goleiro do evento");
                if (!Boolean.TRUE.equals(goleiro.getGoleiro())) {
                    throw erro("Goleiro informado não é goleiro");
                }
                goleiro.setGolsSofridos(goleiro.getGolsSofridos() + 1);
            }
            jogador.setGols(jogador.getGols() + 1);
            if (item.getAssistenciaClientId() != null && !item.getAssistenciaClientId().isBlank()) {
                if (item.getAssistenciaClientId().trim().equals(item.getJogadorClientId().trim())) {
                    throw erro("Assistência não pode ser do mesmo autor do gol");
                }
                assistencia = buscar(jogadores, item.getAssistenciaClientId(), "assistência do evento");
                if (Boolean.TRUE.equals(assistencia.getGoleiro())) {
                    throw erro("Goleiro não pode dar assistência");
                }
                assistencia.setAssistencias(assistencia.getAssistencias() + 1);
            }
        } else if (item.getTipo() == TipoEvento.GOL_CONTRA) {
            jogador.setGolsContra(jogador.getGolsContra() + 1);
        } else if (item.getTipo() == TipoEvento.CARTAO_AMARELO) {
            jogador.setCartoesAmarelos(jogador.getCartoesAmarelos() + 1);
        } else if (item.getTipo() == TipoEvento.CARTAO_VERMELHO) {
            jogador.setCartoesVermelhos(jogador.getCartoesVermelhos() + 1);
        }

        EventoPartida evento = new EventoPartida(item.getTipo(), partida, time, jogador, goleiro, assistencia);
        if (item.getClientLanceId() != null && !item.getClientLanceId().isBlank()) {
            evento.setClientLanceId(item.getClientLanceId().trim());
        }
        partida.getEventos().add(evento);
        eventoRepository.save(evento);
    }

    private void finalizar(Partida partida) {
        Time timeA = partida.getTimeA();
        Time timeB = partida.getTimeB();
        int golsA = partida.getGolsTimeA();
        int golsB = partida.getGolsTimeB();

        timeA.setGolsPro(timeA.getGolsPro() + golsA);
        timeA.setGolsContra(timeA.getGolsContra() + golsB);
        timeB.setGolsPro(timeB.getGolsPro() + golsB);
        timeB.setGolsContra(timeB.getGolsContra() + golsA);

        if (golsA > golsB) {
            aplicarResultado(timeA, timeB, false);
        } else if (golsB > golsA) {
            aplicarResultado(timeB, timeA, false);
        } else {
            aplicarResultado(timeA, timeB, true);
        }
        partida.setStatus(StatusPartida.FINALIZADA);
        partida.setFinalizadaEm(LocalDateTime.now());
    }

    private void aplicarResultado(Time vencedorOuA, Time perdedorOuB, boolean empate) {
        if (empate) {
            vencedorOuA.setEmpates(vencedorOuA.getEmpates() + 1);
            perdedorOuB.setEmpates(perdedorOuB.getEmpates() + 1);
            vencedorOuA.setPontos(vencedorOuA.getPontos() + 1);
            perdedorOuB.setPontos(perdedorOuB.getPontos() + 1);
            somarPontosLinha(vencedorOuA, 1);
            somarPontosLinha(perdedorOuB, 1);
            return;
        }
        vencedorOuA.setVitorias(vencedorOuA.getVitorias() + 1);
        vencedorOuA.setPontos(vencedorOuA.getPontos() + 3);
        perdedorOuB.setDerrotas(perdedorOuB.getDerrotas() + 1);
        somarPontosLinha(vencedorOuA, 3);
    }

    private void somarPontosLinha(Time time, int pontos) {
        for (Jogador jogador : time.getJogadores()) {
            if (!Boolean.TRUE.equals(jogador.getGoleiro())) {
                jogador.setPontos(jogador.getPontos() + pontos);
            }
        }
    }

    private void criarObservacoes(Pelada pelada,
                                  List<SyncCompletaRequest.ObservacaoSync> snapshot,
                                  Map<String, Jogador> jogadores) {
        for (SyncCompletaRequest.ObservacaoSync item : lista(snapshot)) {
            Jogador jogador = item.getJogadorClientId() == null || item.getJogadorClientId().isBlank()
                    ? null
                    : buscar(jogadores, item.getJogadorClientId(), "jogador da observação");
            String horario = textoOuNull(item.getHorario());
            String texto = textoOuNull(item.getTexto());
            if (texto == null) {
                throw erro("Digite o texto da observação");
            }
            String tipo = valorOuPadrao(item.getTipo(), "OBSERVACAO").toUpperCase();
            observacaoRepository.save(new ObservacaoPelada(pelada, jogador, tipo, horario, texto));
        }
    }

    private <T> T buscar(Map<String, T> itens, String clientId, String descricao) {
        String chave = obrigatorio(clientId, descricao);
        T item = itens.get(chave);
        if (item == null) {
            throw erro("Não foi encontrado " + descricao + " com clientId " + chave);
        }
        return item;
    }

    private <T> void adicionarUnico(Map<String, T> itens, String clientId, T item, String descricao) {
        if (itens.putIfAbsent(clientId, item) != null) {
            throw erro("clientId duplicado de " + descricao + ": " + clientId);
        }
    }

    private String obrigatorio(String valor, String campo) {
        String texto = textoOuNull(valor);
        if (texto == null) {
            throw erro(campo + " é obrigatório");
        }
        return texto;
    }

    private String valorOuPadrao(String valor, String padrao) {
        String texto = textoOuNull(valor);
        return texto != null ? texto : padrao;
    }

    private String textoOuNull(String valor) {
        if (valor == null || valor.isBlank()) {
            return null;
        }
        return valor.trim();
    }

    private int valorOuZero(Integer valor) {
        if (valor == null || valor < 0) {
            return 0;
        }
        return valor;
    }

    private ResponseStatusException erro(String mensagem) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, mensagem);
    }

    private <T> List<T> lista(List<T> itens) {
        return itens != null ? itens : List.of();
    }
}
