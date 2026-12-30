package br.com.peladaoficial.service;

import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.SumulaPublica;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SumulaPublicaSnapshotTest {

    private final SumulaPublicaSnapshot snapshot = new SumulaPublicaSnapshot(90);

    @Test
    void tokenPublicoEhCurtoAleatorioESeguroParaUrl() {
        String a = TokenPublico.novo();
        String b = TokenPublico.novo();
        assertTrue(TokenPublico.valido(a));
        assertTrue(TokenPublico.valido(b));
        assertEquals(22, a.length());
        assertFalse(a.equals(b));
        assertFalse(TokenPublico.valido("curto"));
        assertFalse(TokenPublico.valido("token com espaço!!"));
    }

    @Test
    void sanitizaIdsEmailTelefoneEMantemDestaques() {
        Map<String, Object> publico = snapshot.sanitizar(sumulaComDadoSensivel());

        assertEquals(1, publico.get("versao"));
        @SuppressWarnings("unchecked")
        Map<String, Object> pelada = (Map<String, Object>) publico.get("pelada");
        assertEquals("Terça", pelada.get("nome"));
        assertFalse(pelada.containsKey("id"));
        assertFalse(pelada.containsKey("revisao"));

        @SuppressWarnings("unchecked")
        Map<String, Object> premios = (Map<String, Object>) publico.get("premios");
        assertEquals("Azul", ((Map<?, ?>) premios.get("campeao")).get("nome"));
        assertEquals("Ana", ((Map<?, ?>) premios.get("artilheiro")).get("nome"));
        assertEquals("Bia", ((Map<?, ?>) premios.get("craque")).get("nome"));
        assertEquals("Caio", ((Map<?, ?>) premios.get("garcom")).get("nome"));
        assertEquals("Gil", ((Map<?, ?>) premios.get("luvaDeOuro")).get("nome"));

        String json = snapshot.paraJson(publico);
        assertFalse(json.contains("\"id\""));
        assertFalse(json.contains("jogadorId"));
        assertFalse(json.contains("dono@teste.app"));
        assertFalse(json.contains("99999-0000"));
        assertFalse(json.toLowerCase().contains("whatsapp"));
        assertTrue(json.contains("4 gols"));
        assertTrue(json.contains("Terça"));

        Map<String, Object> lido = snapshot.deJson(json);
        assertEquals(publico.get("versao"), lido.get("versao"));
        assertEquals("Terça", ((Map<?, ?>) lido.get("pelada")).get("nome"));
    }

    @Test
    void observacaoComEmailOuTelefoneSaiOculta() {
        Map<String, Object> publico = snapshot.sanitizar(sumulaComDadoSensivel());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> obs = (List<Map<String, Object>>) publico.get("observacoes");
        assertEquals(1, obs.size());
        assertFalse(obs.get(0).containsKey("id"));
        assertFalse(obs.get(0).containsKey("jogadorId"));
        String texto = String.valueOf(obs.get(0).get("texto"));
        assertTrue(texto.contains("[oculto]"));
        assertFalse(texto.contains("@"));
        assertEquals("Ana", obs.get(0).get("jogadorNome"));
    }

    @Test
    void novoSnapshotGravaPayloadSanitizadoComExpiracao() {
        Pelada pelada = new Pelada();
        pelada.setId(44L);
        pelada.setNome("Terça");
        String token = TokenPublico.novo();
        SumulaPublica snap = snapshot.novo(pelada, sumulaComDadoSensivel(), token);

        assertEquals(token, snap.getTokenPublico());
        assertEquals(pelada, snap.getPelada());
        assertTrue(snap.isAtivo());
        assertEquals(1, snap.getVersao());
        assertTrue(snap.getExpiraEm().isAfter(snap.getCriadoEm()));
        assertFalse(snap.getPayloadJson().contains("dono@teste.app"));
        assertFalse(snap.getPayloadJson().contains("\"id\":44"));
        Map<String, Object> lido = snapshot.deJson(snap.getPayloadJson());
        assertNull(((Map<?, ?>) lido.get("pelada")).get("id"));
    }

    private Map<String, Object> sumulaComDadoSensivel() {
        Map<String, Object> pelada = new LinkedHashMap<>();
        pelada.put("id", 44L);
        pelada.put("nome", "Terça");
        pelada.put("status", "ENCERRADA");
        pelada.put("revisao", 9);
        pelada.put("quantidadeTimes", 2);

        Map<String, Object> time = new LinkedHashMap<>();
        time.put("id", 7L);
        time.put("nome", "Azul");
        time.put("pontos", 7);

        Map<String, Object> partida = new LinkedHashMap<>();
        partida.put("id", 12L);
        partida.put("numero", 1);
        partida.put("timeA", "Azul");
        partida.put("timeB", "Verde");
        partida.put("golsA", 3);
        partida.put("golsB", 1);

        Map<String, Object> obs = new LinkedHashMap<>();
        obs.put("id", 3L);
        obs.put("jogadorId", 8L);
        obs.put("jogadorNome", "Ana");
        obs.put("texto", "avisar dono@teste.app ou 11 99999-0000");

        Map<String, Object> premios = new LinkedHashMap<>();
        premios.put("campeao", Map.of("nome", "Azul", "detalhe", "7 pts"));
        premios.put("artilheiro", Map.of("nome", "Ana", "detalhe", "4 gols"));
        premios.put("craque", Map.of("nome", "Bia", "detalhe", "12 pts"));
        premios.put("garcom", Map.of("nome", "Caio", "detalhe", "3 assistências"));
        premios.put("luvaDeOuro", Map.of("nome", "Gil", "detalhe", "2 sofridos"));

        Map<String, Object> sumula = new LinkedHashMap<>();
        sumula.put("pelada", pelada);
        sumula.put("classificacao", List.of(time));
        sumula.put("times", List.of(time));
        sumula.put("partidas", List.of(partida));
        sumula.put("observacoes", List.of(obs));
        sumula.put("premios", premios);
        sumula.put("email", "dono@teste.app");
        sumula.put("whatsapp", "11999990000");
        return sumula;
    }
}
