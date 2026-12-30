package br.com.peladaoficial;

import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.SumulaPublica;
import br.com.peladaoficial.repository.SumulaPublicaRepository;
import br.com.peladaoficial.service.SumulaPublicaSnapshot;
import br.com.peladaoficial.service.TokenPublico;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SumulaPublicaRepositoryTest extends ApiTestBase {

    @Autowired SumulaPublicaRepository snapshots;
    @Autowired SumulaPublicaSnapshot fabrica;

    @Test
    void gravaLePeloTokenENaoVazaDadoSensivel() throws Exception {
        long id = criarPelada();
        Pelada pelada = peladas.findById(id).orElseThrow();
        Map<String, Object> sumula = json.readValue(sumula(id).toString(), Map.class);
        String token = TokenPublico.novo();

        SumulaPublica salvo = snapshots.save(fabrica.novo(pelada, sumula, token));
        SumulaPublica lido = snapshots.findByTokenPublico(token).orElseThrow();

        assertEquals(salvo.getId(), lido.getId());
        assertEquals(id, lido.getPelada().getId());
        assertTrue(lido.isAtivo());
        assertTrue(lido.vigente(LocalDateTime.now()));
        Map<String, Object> payload = fabrica.deJson(lido.getPayloadJson());
        assertEquals("Terça", ((Map<?, ?>) payload.get("pelada")).get("nome"));
        assertFalse(((Map<?, ?>) payload.get("pelada")).containsKey("id"));
        assertFalse(lido.getPayloadJson().contains(dono.getEmail()));
        assertEquals(1, snapshots.findDoDono(id, dono.getId()).size());
        assertTrue(snapshots.findDoDono(id, dono.getId() + 99).isEmpty());
    }

    @Test
    void tokenPublicoNaoPodeRepetir() throws Exception {
        long id = criarPelada();
        Pelada pelada = peladas.findById(id).orElseThrow();
        Map<String, Object> sumula = json.readValue(sumula(id).toString(), Map.class);
        String token = TokenPublico.novo();
        snapshots.saveAndFlush(fabrica.novo(pelada, sumula, token));

        SumulaPublica repetido = fabrica.novo(pelada, sumula, token);
        assertThrows(DataIntegrityViolationException.class, () -> snapshots.saveAndFlush(repetido));
    }

    @Test
    void revogarTiraOLinkDeCirculacao() throws Exception {
        long id = criarPelada();
        Pelada pelada = peladas.findById(id).orElseThrow();
        Map<String, Object> sumula = json.readValue(sumula(id).toString(), Map.class);
        SumulaPublica snap = snapshots.save(fabrica.novo(pelada, sumula, TokenPublico.novo()));

        snap.setAtivo(false);
        snap.setRevogadoEm(LocalDateTime.now());
        snap.setAtualizadoEm(LocalDateTime.now());
        snapshots.save(snap);

        SumulaPublica lido = snapshots.findByTokenPublico(snap.getTokenPublico()).orElseThrow();
        assertFalse(lido.isAtivo());
        assertFalse(lido.vigente(LocalDateTime.now()));
        List<SumulaPublica> doDono = snapshots.findByPeladaOrderByCriadoEmDesc(pelada);
        assertEquals(1, doDono.size());
    }
}
