package br.com.peladaoficial.service;

import br.com.peladaoficial.dto.SyncCompletaRequest;
import br.com.peladaoficial.model.*;
import br.com.peladaoficial.repository.*;
import br.com.peladaoficial.security.AuthSupport;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Recria uma pelada a partir do snapshot local do cliente em uma única transação.
 * Não grava o elenco da conta: isso é só da aba Elenco.
 */
@Service
public class SyncCompletaService {

    private final PeladaRepository peladaRepository;
    private final JogadorRepository jogadorRepository;
    private final TimeRepository timeRepository;
    private final PartidaRepository partidaRepository;
    private final EventoPartidaRepository eventoRepository;
    private final ObservacaoPeladaRepository observacaoRepository;
    private final ResumoService resumoService;
    private final AuthSupport authSupport;
    private final AssinaturaService assinaturaService;

    public SyncCompletaService(PeladaRepository peladaRepository,
                               JogadorRepository jogadorRepository,
                               TimeRepository timeRepository,
                               PartidaRepository partidaRepository,
                               EventoPartidaRepository eventoRepository,
                               ObservacaoPeladaRepository observacaoRepository,
                               ResumoService resumoService,
                               AuthSupport authSupport,
                               AssinaturaService assinaturaService) {
        this.peladaRepository = peladaRepository;
        this.jogadorRepository = jogadorRepository;
        this.timeRepository = timeRepository;
        this.partidaRepository = partidaRepository;
        this.eventoRepository = eventoRepository;
        this.observacaoRepository = observacaoRepository;
        this.resumoService = resumoService;
        this.authSupport = authSupport;
        this.assinaturaService = assinaturaService;
    }

    /** Folga para o contador nunca estourar por um valor inventado. */
    private static final long REVISAO_MAXIMA = 1_000_000_000_000L;
    private static final int TAMANHO_ORIGEM = 64;
    private static final int TAMANHO_CLIENT_ID = 80;

    @Transactional
    public Map<String, Object> sincronizar(Long peladaId, SyncCompletaRequest request) {
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Snapshot da pelada é obrigatório");
        }
        Usuario usuario = authSupport.usuarioAtual();
        // Antes da trava da pelada: pode gravar a conta, e criar() trava conta e depois pelada
        String avisoPro = avisoDeCartaoSemPro(usuario, request);

        // Trava até o commit: reenvio ou exclusão simultânea espera, em vez de misturar os dados
        Pelada pelada = travar(peladaId, usuario);

        List<Partida> partidasSalvas = partidaRepository.findByPeladaIdOrderByNumeroRodadaDesc(peladaId);
        int partidasAtuais = partidasSalvas.size();
        int timesAtuais = (int) timeRepository.countByPeladaId(peladaId);
        int jogadoresAtuais = (int) jogadorRepository.countByPeladaId(peladaId);
        int novasPartidas = lista(request.getPartidas()).size();
        int novosTimes = lista(request.getTimes()).size();
        int novosJogadores = lista(request.getJogadores()).size();
        boolean encerrar = Boolean.TRUE.equals(request.getEncerrar());
        // Sync atrasado do celular NÃO pode reabrir após Finalizar.
        boolean jaEncerrada = pelada.getStatus() == StatusPelada.ENCERRADA;

        // Não encerra pelada vazia: a súmula ainda está só no celular.
        if (encerrar && SyncSnapshotGuard.encerrarSemSumula(timesAtuais, partidasAtuais, novosTimes, novasPartidas)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "A súmula ainda não chegou ao servidor. Abra a pelada no celular que jogou e finalize de novo.");
        }

        Long revisao = request.getRevisao();
        if (revisao != null && (revisao < 1 || revisao > REVISAO_MAXIMA)) {
            throw erro("Revisão inválida");
        }
        String origem = cortarOuNull(request.getOrigem(), TAMANHO_ORIGEM);
        long atual = pelada.getRevisao();

        SyncSnapshotGuard.Revisao situacao = SyncSnapshotGuard.avaliarRevisao(
                atual, pelada.getRevisaoOrigem(), revisao, request.getRevisaoBase(), origem);
        if (situacao == SyncSnapshotGuard.Revisao.CONFLITO
                // Finalizar com um envio atrasado fecharia a pelada sem o que veio depois
                || (situacao == SyncSnapshotGuard.Revisao.ATRASADA && encerrar)) {
            throw new ConflitoRevisaoException("Esta pelada foi alterada em outro aparelho.", atual);
        }
        if (situacao != SyncSnapshotGuard.Revisao.NOVA) {
            return semGravar(pelada, encerrar, avisoPro);
        }

        if (revisao == null) {
            if (SyncSnapshotGuard.maisPobreQueSalvo(
                    partidasAtuais, timesAtuais, jogadoresAtuais, novasPartidas, novosTimes, novosJogadores)
                    || SyncSnapshotGuard.empateSemRevisao(atual, revisao, partidasAtuais, novasPartidas)) {
                return semGravar(pelada, encerrar, avisoPro);
            }
        } else if (SyncSnapshotGuard.faltamDados(
                partidasAtuais, contarCanceladas(partidasSalvas, request), timesAtuais, jogadoresAtuais,
                novasPartidas, novosTimes, novosJogadores)) {
            throw new ConflitoRevisaoException("A sua conta tem rodadas que não estão neste celular.", atual);
        }

        limparSnapshotAnterior(peladaId);
        // DELETE em lote limpa o persistence context — recarrega a pelada pra status gravar de verdade
        pelada = travar(peladaId, usuario);

        Map<String, Jogador> jogadores = criarJogadores(pelada, request.getJogadores());
        Map<String, Time> times = criarTimes(pelada, request.getTimes(), jogadores);
        criarPartidas(pelada, request.getPartidas(), times, jogadores);
        criarObservacoes(pelada, request.getObservacoes(), jogadores);

        jogadorRepository.flush();

        if (revisao != null) {
            pelada.setRevisao(Math.max(atual + 1, revisao));
            pelada.setRevisaoOrigem(origem);
        } else if (atual > 0) {
            // Quem controla revisão precisa perceber que um app antigo gravou por cima
            pelada.setRevisao(atual + 1);
            pelada.setRevisaoOrigem(null);
        }

        if (encerrar || jaEncerrada) {
            pelada.setStatus(StatusPelada.ENCERRADA);
            if (pelada.getEncerradaEm() == null) {
                pelada.setEncerradaEm(LocalDateTime.now());
            }
        } else {
            boolean comecou = !times.isEmpty() || novasPartidas > 0;
            pelada.setStatus(comecou ? StatusPelada.EM_ANDAMENTO : StatusPelada.AGUARDANDO);
            pelada.setEncerradaEm(null);
        }

        peladaRepository.saveAndFlush(pelada);
        return responder(pelada, encerrar, avisoPro);
    }

    private Pelada travar(Long peladaId, Usuario usuario) {
        return peladaRepository.travarPorIdEUsuario(peladaId, usuario)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pelada não encontrada"));
    }

    /** Fica o que a conta já tem; Finalizar ainda fecha a pelada. */
    private Map<String, Object> semGravar(Pelada pelada, boolean encerrar, String avisoPro) {
        if (encerrar && pelada.getStatus() != StatusPelada.ENCERRADA) {
            pelada.setStatus(StatusPelada.ENCERRADA);
            pelada.setEncerradaEm(LocalDateTime.now());
            peladaRepository.flush();
        }
        return responder(pelada, encerrar, avisoPro);
    }

    /** Salvar times / sync durante o jogo: não monta súmula completa (era o maior custo). */
    private Map<String, Object> responder(Pelada pelada, boolean encerrar, String avisoPro) {
        Map<String, Object> out = encerrar
                ? new LinkedHashMap<>(resumoService.montar(pelada.getId()))
                : respostaRapida(pelada);
        out.put("revisao", pelada.getRevisao());
        if (avisoPro != null) out.put("avisoPro", avisoPro);
        return out;
    }

    /**
     * Rodadas gravadas que o celular cancelou de propósito. Reconhece pelo clientId ou, em quem
     * importou da conta, pelo id. Rodada gravada antes de existir clientId aceita qualquer aviso sobrando.
     */
    private int contarCanceladas(List<Partida> salvas, SyncCompletaRequest request) {
        Set<String> enviadas = new HashSet<>();
        for (SyncCompletaRequest.PartidaSync p : lista(request.getPartidas())) enviadas.add(p.getClientId());
        Set<String> avisos = new HashSet<>(lista(request.getPartidasCanceladas()));
        avisos.removeAll(enviadas);

        int reconhecidas = 0;
        int semClientId = 0;
        for (Partida salva : salvas) {
            boolean avisada = avisos.remove(String.valueOf(salva.getId()));
            if (salva.getClientId() != null) avisada |= avisos.remove(salva.getClientId());
            if (avisada) reconhecidas++;
            else if (salva.getClientId() == null) semClientId++;
        }
        return reconhecidas + Math.min(semClientId, avisos.size());
    }

    /**
     * O bloqueio do cartão é na tela. Aqui o lance já aconteceu (ex.: o teste acabou no meio do jogo):
     * recusar perderia a súmula inteira, então grava e só avisa.
     */
    private String avisoDeCartaoSemPro(Usuario usuario, SyncCompletaRequest request) {
        boolean temCartao = lista(request.getPartidas()).stream()
                .flatMap(p -> lista(p.getEventos()).stream())
                .anyMatch(e -> e.getTipo() == TipoEvento.CARTAO_AMARELO || e.getTipo() == TipoEvento.CARTAO_VERMELHO);
        if (!temCartao) return null;
        assinaturaService.garantirTrialEMap(usuario);
        return assinaturaService.proAtivo(usuario) ? null : "Cartões fazem parte do Rei da Pelada Pro";
    }

    private static String cortarOuNull(String valor, int tamanho) {
        if (valor == null || valor.isBlank()) return null;
        String limpo = valor.trim();
        return limpo.length() > tamanho ? limpo.substring(0, tamanho) : limpo;
    }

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
            // Nome automático também vem do celular: recalcular aqui mostraria outro nome na conta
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
            partida.setClientId(cortarOuNull(item.getClientId(), TAMANHO_CLIENT_ID));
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
        // Celulares que importaram cópias antigas as mandam de volta: grava uma de cada
        Set<List<Object>> gravadas = new HashSet<>();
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
            if (!gravadas.add(Arrays.asList(jogador != null ? jogador.getId() : null, tipo, horario, texto))) {
                continue;
            }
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
