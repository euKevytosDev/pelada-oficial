package br.com.peladaoficial.service;

import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.SumulaPublica;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Monta o JSON público da súmula: placar, rodadas e destaques, sem IDs internos nem contato.
 */
@Service
public class SumulaPublicaSnapshot {

    public static final int VERSAO = 1;

    private static final Set<String> CHAVES_PROIBIDAS = Set.of(
            "id", "jogadorid", "usuarioid", "usuario", "email", "telefone", "whatsapp",
            "phone", "celular", "senha", "senhahash", "token", "revisao", "revisaoorigem",
            "chaveidempotencia", "googleid"
    );

    private static final Pattern EMAIL = Pattern.compile("[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}", Pattern.CASE_INSENSITIVE);
    private static final Pattern TELEFONE = Pattern.compile("(?:\\+?55\\s*)?(?:\\(?\\d{2}\\)?\\s*)?(?:9\\s*)?\\d{4}[-\\s]?\\d{4}");

    private final ObjectMapper json = new ObjectMapper();
    private final int expiraDias;

    public SumulaPublicaSnapshot(
            @Value("${app.sumula-publica.expira-dias:90}") int expiraDias) {
        this.expiraDias = expiraDias;
    }

    public Map<String, Object> sanitizar(Map<String, Object> sumula) {
        Map<String, Object> origem = sumula == null ? Map.of() : sumula;
        Map<String, Object> publico = new LinkedHashMap<>();
        publico.put("versao", VERSAO);
        publico.put("pelada", peladaPublica(origem.get("pelada")));
        publico.put("classificacao", limpar(origem.get("classificacao")));
        publico.put("times", limpar(origem.get("times")));
        publico.put("partidas", limpar(origem.get("partidas")));
        publico.put("artilharia", limpar(origem.get("artilharia")));
        publico.put("golsSofridos", limpar(origem.get("golsSofridos")));
        publico.put("cartoesAmarelos", limpar(origem.get("cartoesAmarelos")));
        publico.put("cartoesVermelhos", limpar(origem.get("cartoesVermelhos")));
        publico.put("totalAmarelos", origem.getOrDefault("totalAmarelos", 0));
        publico.put("totalVermelhos", origem.getOrDefault("totalVermelhos", 0));
        publico.put("golsContra", limpar(origem.get("golsContra")));
        publico.put("observacoes", limpar(origem.get("observacoes")));
        publico.put("premios", premiosPublicos(origem.get("premios")));
        publico.put("penaltis", limpar(origem.get("penaltis")));
        publico.put("pdf", pdfPublico(origem.get("pdf")));
        return publico;
    }

    public String paraJson(Map<String, Object> payload) {
        try {
            return json.writeValueAsString(payload);
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível gravar o snapshot da súmula", e);
        }
    }

    public Map<String, Object> deJson(String payloadJson) {
        try {
            return json.readValue(payloadJson, new TypeReference<>() {});
        } catch (Exception e) {
            throw new IllegalStateException("Snapshot da súmula ilegível", e);
        }
    }

    public SumulaPublica novo(Pelada pelada, Map<String, Object> sumula, String token) {
        if (pelada == null) throw new IllegalArgumentException("Pelada obrigatória");
        if (!TokenPublico.valido(token)) throw new IllegalArgumentException("Token público inválido");
        LocalDateTime agora = LocalDateTime.now();
        Map<String, Object> payload = sanitizar(sumula);
        SumulaPublica snap = new SumulaPublica();
        snap.setTokenPublico(token);
        snap.setPelada(pelada);
        snap.setPayloadJson(paraJson(payload));
        snap.setVersao(VERSAO);
        snap.setAtivo(true);
        snap.setCriadoEm(agora);
        snap.setAtualizadoEm(agora);
        if (expiraDias > 0) snap.setExpiraEm(agora.plusDays(expiraDias));
        return snap;
    }

    private Map<String, Object> peladaPublica(Object bruto) {
        Map<String, Object> origem = mapa(bruto);
        Map<String, Object> pelada = new LinkedHashMap<>();
        pelada.put("nome", origem.get("nome"));
        pelada.put("status", origem.get("status"));
        pelada.put("criadaEm", origem.get("criadaEm"));
        pelada.put("encerradaEm", origem.get("encerradaEm"));
        pelada.put("quantidadeTimes", origem.get("quantidadeTimes"));
        return pelada;
    }

    private Map<String, Object> premiosPublicos(Object bruto) {
        Map<String, Object> origem = mapa(bruto);
        Map<String, Object> premios = new LinkedHashMap<>();
        for (String chave : List.of(
                "campeao", "artilheiro", "bolaDeOuro", "craque", "garcom", "luvaDeOuro", "goleiroCampeaoPenaltis")) {
            premios.put(chave, limpar(origem.get(chave)));
        }
        return premios;
    }

    private Map<String, Object> pdfPublico(Object bruto) {
        Map<String, Object> origem = mapa(bruto);
        Map<String, Object> pdf = new LinkedHashMap<>();
        pdf.put("temFotos", Boolean.TRUE.equals(origem.get("temFotos")));
        pdf.put("paginas", origem.get("paginas"));
        return pdf;
    }

    @SuppressWarnings("unchecked")
    private Object limpar(Object valor) {
        if (valor == null) return null;
        if (valor instanceof Map<?, ?> mapa) {
            Map<String, Object> saida = new LinkedHashMap<>();
            mapa.forEach((k, v) -> {
                String chave = String.valueOf(k);
                if (proibida(chave)) return;
                saida.put(chave, limpar(v));
            });
            return saida;
        }
        if (valor instanceof List<?> lista) {
            List<Object> saida = new ArrayList<>();
            for (Object item : lista) saida.add(limpar(item));
            return saida;
        }
        if (valor instanceof String texto) return limparTexto(texto);
        return valor;
    }

    private boolean proibida(String chave) {
        String n = chave == null ? "" : chave.replace("_", "").toLowerCase(Locale.ROOT);
        return CHAVES_PROIBIDAS.contains(n);
    }

    private String limparTexto(String texto) {
        String semEmail = EMAIL.matcher(texto).replaceAll("[oculto]");
        return TELEFONE.matcher(semEmail).replaceAll("[oculto]");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> mapa(Object bruto) {
        if (bruto instanceof Map<?, ?> m) return (Map<String, Object>) m;
        return Map.of();
    }
}
