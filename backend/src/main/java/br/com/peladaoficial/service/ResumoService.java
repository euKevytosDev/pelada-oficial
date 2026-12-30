package br.com.peladaoficial.service;

import br.com.peladaoficial.model.*;
import br.com.peladaoficial.repository.EventoPartidaRepository;
import br.com.peladaoficial.repository.JogadorRepository;
import br.com.peladaoficial.repository.ObservacaoPeladaRepository;
import br.com.peladaoficial.repository.PartidaRepository;
import br.com.peladaoficial.repository.PeladaRepository;
import br.com.peladaoficial.repository.TimeRepository;
import br.com.peladaoficial.security.AuthSupport;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Monta o resumo final da pelada (estilo súmula profissional).
 */
@Service
public class ResumoService {

    private final PeladaRepository peladaRepository;
    private final TimeRepository timeRepository;
    private final JogadorRepository jogadorRepository;
    private final PartidaRepository partidaRepository;
    private final EventoPartidaRepository eventoRepository;
    private final ObservacaoPeladaRepository observacaoRepository;
    private final AuthSupport authSupport;

    public ResumoService(PeladaRepository peladaRepository,
                         TimeRepository timeRepository,
                         JogadorRepository jogadorRepository,
                         PartidaRepository partidaRepository,
                         EventoPartidaRepository eventoRepository,
                         ObservacaoPeladaRepository observacaoRepository,
                         AuthSupport authSupport) {
        this.peladaRepository = peladaRepository;
        this.timeRepository = timeRepository;
        this.jogadorRepository = jogadorRepository;
        this.partidaRepository = partidaRepository;
        this.eventoRepository = eventoRepository;
        this.observacaoRepository = observacaoRepository;
        this.authSupport = authSupport;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> montar(Long peladaId) {
        Pelada pelada = peladaRepository.findByIdAndUsuario(peladaId, authSupport.usuarioAtual())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pelada não encontrada"));

        List<Time> times = timeRepository.findByPeladaIdOrderByPontosDescIdAsc(peladaId);
        times.forEach(t -> t.getJogadores().size());

        List<Jogador> jogadores = jogadorRepository.findByPeladaIdOrderByNomeAsc(peladaId);
        jogadores.forEach(j -> {
            if (j.getTime() != null) {
                j.getTime().getId();
            }
        });
        // Inapto não entra na súmula / premiação (não jogou)
        List<Jogador> aptos = jogadores.stream().filter(this::isApto).collect(Collectors.toList());

        List<Partida> partidas = partidaRepository.findByPeladaIdOrderByNumeroRodadaDesc(peladaId);
        // ordem cronológica para o histórico
        List<Partida> partidasAsc = new ArrayList<>(partidas);
        Collections.reverse(partidasAsc);
        partidasAsc.forEach(p -> {
            p.getTimeA().getNome();
            p.getTimeB().getNome();
        });

        List<Map<String, Object>> classificacao = montarClassificacao(times);
        List<Map<String, Object>> timesDetalhe = times.stream().map(this::toTimeResumo).collect(Collectors.toList());
        List<Map<String, Object>> historico = partidasAsc.stream().map(this::toPartidaResumo).collect(Collectors.toList());

        List<Map<String, Object>> amarelos = aptos.stream()
                .filter(j -> j.getCartoesAmarelos() != null && j.getCartoesAmarelos() > 0)
                .sorted((a, b) -> Integer.compare(b.getCartoesAmarelos(), a.getCartoesAmarelos()))
                .map(j -> cartaoMap(j, j.getCartoesAmarelos()))
                .collect(Collectors.toList());

        List<Map<String, Object>> vermelhos = aptos.stream()
                .filter(j -> j.getCartoesVermelhos() != null && j.getCartoesVermelhos() > 0)
                .sorted((a, b) -> Integer.compare(b.getCartoesVermelhos(), a.getCartoesVermelhos()))
                .map(j -> cartaoMap(j, j.getCartoesVermelhos()))
                .collect(Collectors.toList());

        List<Map<String, Object>> golsContra = aptos.stream()
                .filter(j -> j.getGolsContra() != null && j.getGolsContra() > 0)
                .sorted((a, b) -> Integer.compare(b.getGolsContra(), a.getGolsContra()))
                .map(j -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("nome", j.getNome());
                    m.put("quantidade", j.getGolsContra());
                    m.put("time", j.getTime() != null ? j.getTime().getNome() : "-");
                    return m;
                })
                .collect(Collectors.toList());

        List<Map<String, Object>> artilhariaCompleta = aptos.stream()
                .filter(j -> !Boolean.TRUE.equals(j.getGoleiro()) && j.getGols() > 0)
                .sorted((a, b) -> Integer.compare(b.getGols(), a.getGols()))
                .map(j -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("nome", j.getNome());
                    m.put("gols", j.getGols());
                    m.put("quantidade", j.getGols());
                    m.put("time", j.getTime() != null ? j.getTime().getNome() : "-");
                    return m;
                })
                .collect(Collectors.toList());

        // Só o artilheiro (ou empatados na liderança)
        List<Map<String, Object>> artilharia = new ArrayList<>();
        if (!artilhariaCompleta.isEmpty()) {
            int maxGols = (Integer) artilhariaCompleta.get(0).get("gols");
            for (Map<String, Object> a : artilhariaCompleta) {
                if (Objects.equals(a.get("gols"), maxGols)) {
                    artilharia.add(a);
                }
            }
        }

        List<Map<String, Object>> golsSofridos = aptos.stream()
                .filter(j -> Boolean.TRUE.equals(j.getGoleiro()))
                .sorted((a, b) -> Integer.compare(a.getGolsSofridos(), b.getGolsSofridos()))
                .map(j -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("nome", j.getNome());
                    m.put("quantidade", j.getGolsSofridos());
                    m.put("golsSofridos", j.getGolsSofridos());
                    m.put("time", j.getTime() != null ? j.getTime().getNome() : "-");
                    return m;
                })
                .collect(Collectors.toList());

        List<ObservacaoPelada> obs = observacaoRepository.findByPeladaIdOrderByCriadaEmAsc(peladaId);
        obs.forEach(o -> {
            if (o.getJogador() != null) {
                o.getJogador().getNome();
            }
        });
        List<Map<String, Object>> observacoes = obs.stream().map(this::toObservacaoMap).collect(Collectors.toList());

        Map<String, Object> body = new LinkedHashMap<>();
        // criadaEm/encerradaEm podem ser null — Map.of não aceita
        Map<String, Object> peladaMap = new LinkedHashMap<>();
        peladaMap.put("id", pelada.getId());
        peladaMap.put("nome", pelada.getNome());
        peladaMap.put("status", pelada.getStatus() != null ? pelada.getStatus().name() : null);
        peladaMap.put("criadaEm", pelada.getCriadaEm() != null ? pelada.getCriadaEm().toString() : null);
        peladaMap.put("encerradaEm", pelada.getEncerradaEm() != null ? pelada.getEncerradaEm().toString() : null);
        peladaMap.put("quantidadeTimes", pelada.getQuantidadeTimes());
        peladaMap.put("revisao", pelada.getRevisao());
        body.put("pelada", peladaMap);
        body.put("classificacao", classificacao);
        body.put("times", timesDetalhe);
        body.put("partidas", historico);
        body.put("artilharia", artilharia);
        body.put("golsSofridos", golsSofridos);
        body.put("cartoesAmarelos", amarelos);
        body.put("cartoesVermelhos", vermelhos);
        body.put("totalAmarelos", amarelos.stream().mapToInt(m -> (Integer) m.get("quantidade")).sum());
        body.put("totalVermelhos", vermelhos.stream().mapToInt(m -> (Integer) m.get("quantidade")).sum());
        body.put("golsContra", golsContra);
        body.put("observacoes", observacoes);
        Map<String, Object> premios = montarPremios(classificacao, aptos);
        String gkPenaltis = pelada.getGoleiroCampeaoPenaltis();
        if (gkPenaltis != null && !gkPenaltis.isBlank()) {
            Map<String, Object> gk = new LinkedHashMap<>();
            gk.put("nome", gkPenaltis.trim());
            gk.put("nomes", List.of(gkPenaltis.trim()));
            gk.put("empate", false);
            gk.put("detalhe", "campeão nos pênaltis");
            premios.put("goleiroCampeaoPenaltis", gk);
        }
        body.put("premios", premios);
        body.put("penaltis", montarPenaltisSalvos(pelada));
        return body;
    }

    private Map<String, Object> montarPenaltisSalvos(Pelada pelada) {
        String json = pelada.getPenaltisJson();
        if (json != null && !json.isBlank()) {
            try {
                com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                Map<String, Object> lido = mapper.readValue(json, new com.fasterxml.jackson.core.type.TypeReference<>() {});
                if (lido != null && !lido.isEmpty()) return lido;
            } catch (Exception ignored) {
                // cai no goleiro salvo
            }
        }
        String gk = pelada.getGoleiroCampeaoPenaltis();
        if (gk == null || gk.isBlank()) return null;
        Map<String, Object> pen = new LinkedHashMap<>();
        pen.put("goleiroCampeao", gk.trim());
        return pen;
    }

    private boolean isApto(Jogador j) {
        return j != null && !Boolean.FALSE.equals(j.getApto());
    }

    private List<Map<String, Object>> montarClassificacao(List<Time> times) {
        List<Time> ordenados = new ArrayList<>(times);
        ordenados.sort((a, b) -> {
            if (!Objects.equals(b.getPontos(), a.getPontos())) {
                return Integer.compare(b.getPontos(), a.getPontos());
            }
            int sgA = a.getGolsPro() - a.getGolsContra();
            int sgB = b.getGolsPro() - b.getGolsContra();
            if (sgB != sgA) {
                return Integer.compare(sgB, sgA);
            }
            if (!Objects.equals(b.getGolsPro(), a.getGolsPro())) {
                return Integer.compare(b.getGolsPro(), a.getGolsPro());
            }
            return a.getNome().compareToIgnoreCase(b.getNome());
        });

        List<Map<String, Object>> lista = new ArrayList<>();
        int pos = 1;
        for (Time t : ordenados) {
            int jogos = t.getVitorias() + t.getEmpates() + t.getDerrotas();
            int sg = t.getGolsPro() - t.getGolsContra();
            double aproveitamento = jogos == 0 ? 0.0 : (t.getPontos() * 100.0) / (jogos * 3.0);

            Map<String, Object> row = new LinkedHashMap<>();
            row.put("posicao", pos++);
            row.put("id", t.getId());
            row.put("nome", t.getNome());
            row.put("cor", t.getCor());
            row.put("pontos", t.getPontos());
            row.put("jogos", jogos);
            row.put("vitorias", t.getVitorias());
            row.put("empates", t.getEmpates());
            row.put("derrotas", t.getDerrotas());
            row.put("golsPro", t.getGolsPro());
            row.put("golsContra", t.getGolsContra());
            row.put("saldo", sg);
            row.put("aproveitamento", Math.round(aproveitamento * 10.0) / 10.0);
            lista.add(row);
        }
        return lista;
    }

    private Map<String, Object> toTimeResumo(Time time) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", time.getId());
        map.put("nome", time.getNome());
        map.put("cor", time.getCor());

        Optional<Jogador> gk = time.getGoleiroDoTime().filter(this::isApto);
        map.put("goleiro", gk.map(g -> Map.of(
                "nome", g.getNome(),
                "golsSofridos", g.getGolsSofridos()
        )).orElse(null));

        List<Map<String, Object>> jogadores = time.getJogadores().stream()
                .filter(j -> !Boolean.TRUE.equals(j.getGoleiro()))
                .filter(this::isApto)
                .sorted((a, b) -> Integer.compare(b.getGols(), a.getGols()))
                .map(j -> {
                    Map<String, Object> jm = new LinkedHashMap<>();
                    jm.put("nome", j.getNome());
                    jm.put("estrelas", j.getEstrelas());
                    jm.put("gols", j.getGols());
                    jm.put("assistencias", j.getAssistencias());
                    jm.put("golsContra", j.getGolsContra());
                    jm.put("amarelos", j.getCartoesAmarelos());
                    jm.put("vermelhos", j.getCartoesVermelhos());
                    return jm;
                })
                .collect(Collectors.toList());
        map.put("jogadores", jogadores);
        return map;
    }

    private Map<String, Object> toPartidaResumo(Partida p) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", p.getId());
        map.put("numero", p.getNumeroRodada());
        map.put("status", p.getStatus().name());
        map.put("timeA", p.getTimeA().getNome());
        map.put("timeB", p.getTimeB().getNome());
        map.put("golsA", p.getGolsTimeA());
        map.put("golsB", p.getGolsTimeB());
        map.put("corA", p.getTimeA().getCor());
        map.put("corB", p.getTimeB().getCor());

        List<EventoPartida> eventos = eventoRepository.findByPartidaIdOrderByOcorridoEmAsc(p.getId());
        List<Map<String, Object>> lances = eventos.stream().map(e -> {
            Map<String, Object> em = new LinkedHashMap<>();
            em.put("tipo", e.getTipo().name());
            em.put("jogadorNome", e.getJogador() != null ? e.getJogador().getNome() : "?");
            em.put("timeNome", e.getTime() != null ? e.getTime().getNome() : null);
            em.put("assistenciaNome", e.getAssistencia() != null ? e.getAssistencia().getNome() : null);
            return em;
        }).collect(Collectors.toList());
        map.put("eventos", lances);
        map.put("detalhe", montarDetalhePartida(lances));
        return map;
    }

    /**
     * Um lance por linha:
     * Gol: João · Assistência: Pedro
     * Cartão amarelo: Carlos
     */
    private String montarDetalhePartida(List<Map<String, Object>> lances) {
        if (lances == null || lances.isEmpty()) {
            return "";
        }
        List<String> linhas = new ArrayList<>();
        for (Map<String, Object> e : lances) {
            String tipo = String.valueOf(e.get("tipo"));
            String nome = String.valueOf(e.getOrDefault("jogadorNome", "?"));
            String ass = e.get("assistenciaNome") != null ? String.valueOf(e.get("assistenciaNome")) : null;
            boolean temAss = ass != null && !ass.isBlank() && !"null".equals(ass);
            if ("GOL".equals(tipo)) {
                linhas.add(temAss ? "Gol: " + nome + " · Assistência: " + ass : "Gol: " + nome);
            } else if ("GOL_CONTRA".equals(tipo)) {
                linhas.add("Gol contra: " + nome);
            } else if ("CARTAO_AMARELO".equals(tipo)) {
                linhas.add("Cartão amarelo: " + nome);
            } else if ("CARTAO_VERMELHO".equals(tipo)) {
                linhas.add("Cartão vermelho: " + nome);
            }
        }
        return String.join("\n", linhas);
    }

    private String nomesAgrupados(List<String> nomes) {
        LinkedHashMap<String, Integer> contagem = new LinkedHashMap<>();
        for (String n : nomes) {
            contagem.merge(n, 1, Integer::sum);
        }
        return contagem.entrySet().stream()
                .map(e -> e.getValue() > 1 ? e.getKey() + " (" + e.getValue() + ")" : e.getKey())
                .collect(Collectors.joining(", "));
    }

    private Map<String, Object> toObservacaoMap(ObservacaoPelada o) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", o.getId());
        map.put("tipo", o.getTipo());
        map.put("horario", o.getHorario());
        map.put("texto", o.getTexto());
        map.put("jogadorId", o.getJogador() != null ? o.getJogador().getId() : null);
        map.put("jogadorNome", o.getJogador() != null ? o.getJogador().getNome() : null);
        return map;
    }

    private Map<String, Object> cartaoMap(Jogador j, int qtd) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("nome", j.getNome());
        map.put("quantidade", qtd);
        map.put("time", j.getTime() != null ? j.getTime().getNome() : "-");
        return map;
    }

    private Map<String, Object> montarPremios(List<Map<String, Object>> classificacao, List<Jogador> jogadores) {
        Map<String, Object> premios = new LinkedHashMap<>();

        if (!classificacao.isEmpty()) {
            Map<String, Object> top = classificacao.get(0);
            Map<String, Object> campeao = new LinkedHashMap<>();
            campeao.put("nome", top.get("nome"));
            campeao.put("detalhe", top.get("pontos") + " pts");
            premios.put("campeao", campeao);
        } else {
            premios.put("campeao", null);
        }

        List<Jogador> linha = jogadores.stream()
                .filter(j -> !Boolean.TRUE.equals(j.getGoleiro()))
                .collect(Collectors.toList());

        int maxGols = linha.stream().mapToInt(Jogador::getGols).max().orElse(0);
        if (maxGols > 0) {
            List<Jogador> artilheiros = linha.stream()
                    .filter(j -> j.getGols() == maxGols)
                    .sorted(Comparator.comparing(Jogador::getNome, String.CASE_INSENSITIVE_ORDER))
                    .collect(Collectors.toList());
            Map<String, Object> artilheiro = premioEmpate(artilheiros, maxGols + " gol" + (maxGols == 1 ? "" : "s"));
            premios.put("artilheiro", artilheiro);
            premios.put("bolaDeOuro", artilheiro); // compat
        } else {
            premios.put("artilheiro", null);
            premios.put("bolaDeOuro", null);
        }

        // Craque: gol 2 pts, assistência 1, amarelo -1, vermelho -2
        record CraqueScore(Jogador jogador, int pontos) {}
        List<CraqueScore> craques = linha.stream()
                .map(j -> {
                    int pts = (j.getGols() != null ? j.getGols() : 0) * 2
                            + (j.getAssistencias() != null ? j.getAssistencias() : 0)
                            - (j.getCartoesAmarelos() != null ? j.getCartoesAmarelos() : 0)
                            - (j.getCartoesVermelhos() != null ? j.getCartoesVermelhos() : 0) * 2;
                    return new CraqueScore(j, pts);
                })
                .filter(c -> c.pontos() > 0
                        || (c.jogador().getGols() != null && c.jogador().getGols() > 0)
                        || (c.jogador().getAssistencias() != null && c.jogador().getAssistencias() > 0)
                        || (c.jogador().getCartoesAmarelos() != null && c.jogador().getCartoesAmarelos() > 0)
                        || (c.jogador().getCartoesVermelhos() != null && c.jogador().getCartoesVermelhos() > 0))
                .sorted(Comparator.comparingInt(CraqueScore::pontos).reversed()
                        .thenComparing(c -> c.jogador().getNome(), String.CASE_INSENSITIVE_ORDER))
                .collect(Collectors.toList());
        if (!craques.isEmpty()) {
            int maxPts = craques.get(0).pontos();
            List<Jogador> tops = craques.stream()
                    .filter(c -> c.pontos() == maxPts)
                    .map(CraqueScore::jogador)
                    .limit(3)
                    .collect(Collectors.toList());
            premios.put("craque", premioEmpate(tops, maxPts + " pt" + (maxPts == 1 ? "" : "s") + " (gol 2 · assistência 1 · A -1 · V -2)"));
        } else {
            premios.put("craque", null);
        }

        int maxAssist = jogadores.stream()
                .mapToInt(j -> j.getAssistencias() != null ? j.getAssistencias() : 0)
                .max()
                .orElse(0);
        if (maxAssist > 0) {
            List<Jogador> garcons = jogadores.stream()
                    .filter(j -> (j.getAssistencias() != null ? j.getAssistencias() : 0) == maxAssist)
                    .sorted(Comparator.comparing(Jogador::getNome, String.CASE_INSENSITIVE_ORDER))
                    .collect(Collectors.toList());
            premios.put("garcom", premioEmpate(garcons, maxAssist + " assistência" + (maxAssist == 1 ? "" : "s")));
        } else {
            premios.put("garcom", null);
        }
        premios.put("bolaMurcha", null);

        List<Jogador> goleiros = jogadores.stream()
                .filter(j -> Boolean.TRUE.equals(j.getGoleiro()))
                .collect(Collectors.toList());
        if (!goleiros.isEmpty()) {
            int minSofridos = goleiros.stream().mapToInt(Jogador::getGolsSofridos).min().orElse(0);
            List<Jogador> luvas = goleiros.stream()
                    .filter(j -> j.getGolsSofridos() == minSofridos)
                    .sorted(Comparator.comparing(Jogador::getNome, String.CASE_INSENSITIVE_ORDER))
                    .collect(Collectors.toList());
            premios.put("luvaDeOuro", premioEmpate(luvas, minSofridos + " sofrido" + (minSofridos == 1 ? "" : "s")));
        } else {
            premios.put("luvaDeOuro", null);
        }

        return premios;
    }

    /** Monta prêmio com um ou vários nomes em caso de empate. */
    private Map<String, Object> premioEmpate(List<Jogador> vencedores, String detalhe) {
        Map<String, Object> m = new LinkedHashMap<>();
        List<String> nomes = vencedores.stream().map(Jogador::getNome).collect(Collectors.toList());
        m.put("nomes", nomes);
        m.put("nome", String.join(" / ", nomes));
        m.put("empate", nomes.size() > 1);
        m.put("detalhe", detalhe);
        return m;
    }
}
