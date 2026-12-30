package br.com.peladaoficial.service;

import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.StatusPelada;
import br.com.peladaoficial.model.SumulaPublica;
import br.com.peladaoficial.repository.PeladaRepository;
import br.com.peladaoficial.repository.SumulaPublicaRepository;
import br.com.peladaoficial.security.AuthSupport;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Publica, lê e revoga o snapshot sanitizado da súmula.
 * O token abre a leitura pública; a pelada só entra na autorização do dono.
 */
@Service
public class SumulaPublicaService {

    private static final int MAX_TENTATIVAS_TOKEN = 8;

    private final PeladaRepository peladas;
    private final SumulaPublicaRepository snapshots;
    private final ResumoService resumoService;
    private final SumulaPublicaSnapshot fabrica;
    private final AuthSupport authSupport;
    private final TransactionTemplate isolada;
    private final String urlLeituraBase;

    public SumulaPublicaService(PeladaRepository peladas,
                                SumulaPublicaRepository snapshots,
                                ResumoService resumoService,
                                SumulaPublicaSnapshot fabrica,
                                AuthSupport authSupport,
                                PlatformTransactionManager transacoes,
                                @Value("${app.sumula-publica.url-leitura:https://eukevytosdev.github.io/pelada-oficial/#/sumula/}")
                                String urlLeituraBase) {
        this.peladas = peladas;
        this.snapshots = snapshots;
        this.resumoService = resumoService;
        this.fabrica = fabrica;
        this.authSupport = authSupport;
        this.isolada = new TransactionTemplate(transacoes);
        this.isolada.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.urlLeituraBase = urlLeituraBase.endsWith("/") ? urlLeituraBase : urlLeituraBase + "/";
    }

    @Transactional
    public Map<String, Object> publicar(Long peladaId) {
        Pelada pelada = peladaDoDono(peladaId);
        if (pelada.getStatus() != StatusPelada.ENCERRADA) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Encerre a pelada antes de publicar a súmula");
        }
        Map<String, Object> sumula = resumoService.montar(peladaId);
        LocalDateTime agora = LocalDateTime.now();
        SumulaPublica vigente = vigenteDoDono(peladaId, agora);
        if (vigente != null) {
            vigente.setPayloadJson(fabrica.paraJson(fabrica.sanitizar(sumula)));
            vigente.setVersao(SumulaPublicaSnapshot.VERSAO);
            vigente.setAtualizadoEm(agora);
            snapshots.save(vigente);
            return statusPublicacao(vigente, "ATUALIZADA");
        }
        return statusPublicacao(gravarNovo(pelada.getId(), sumula), "PUBLICADA");
    }

    @Transactional(readOnly = true)
    public Map<String, Object> lerPublica(String token) {
        if (!TokenPublico.valido(token)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Súmula pública não encontrada");
        }
        SumulaPublica snap = snapshots.findByTokenPublico(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Súmula pública não encontrada"));
        LocalDateTime agora = LocalDateTime.now();
        if (!snap.vigente(agora)) {
            if (!snap.isAtivo() || snap.getRevogadoEm() != null) {
                throw new ResponseStatusException(HttpStatus.GONE, "Esta súmula foi revogada");
            }
            throw new ResponseStatusException(HttpStatus.GONE, "Esta súmula expirou");
        }
        return fabrica.sanitizar(fabrica.deJson(snap.getPayloadJson()));
    }

    @Transactional
    public Map<String, Object> revogar(Long peladaId) {
        peladaDoDono(peladaId);
        LocalDateTime agora = LocalDateTime.now();
        List<SumulaPublica> doDono = snapshots.findDoDono(peladaId, authSupport.usuarioAtual().getId());
        boolean revogou = false;
        String token = null;
        for (SumulaPublica snap : doDono) {
            if (!snap.isAtivo() && snap.getRevogadoEm() != null) continue;
            snap.setAtivo(false);
            snap.setRevogadoEm(agora);
            snap.setAtualizadoEm(agora);
            snapshots.save(snap);
            revogou = true;
            if (token == null) token = snap.getTokenPublico();
        }
        if (!revogou) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Súmula pública não encontrada");
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("tokenPublico", token);
        body.put("status", "REVOGADA");
        body.put("ativo", false);
        return body;
    }

    private SumulaPublica gravarNovo(Long peladaId, Map<String, Object> sumula) {
        DataIntegrityViolationException ultima = null;
        for (int i = 0; i < MAX_TENTATIVAS_TOKEN; i++) {
            String token = TokenPublico.novo();
            if (snapshots.existsByTokenPublico(token)) continue;
            try {
                return isolada.execute(status -> {
                    Pelada pelada = peladas.findById(peladaId)
                            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pelada não encontrada"));
                    return snapshots.saveAndFlush(fabrica.novo(pelada, sumula, token));
                });
            } catch (DataIntegrityViolationException e) {
                ultima = e;
            }
        }
        throw ultima != null ? ultima
                : new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Não foi possível gerar o link público");
    }

    private Pelada peladaDoDono(Long peladaId) {
        Pelada pelada = peladas.findById(peladaId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pelada não encontrada"));
        pelada.getUsuario().getId();
        Long donoId = pelada.getUsuario().getId();
        if (!donoId.equals(authSupport.usuarioAtual().getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Esta pelada pertence a outra conta");
        }
        return pelada;
    }

    private SumulaPublica vigenteDoDono(Long peladaId, LocalDateTime agora) {
        for (SumulaPublica snap : snapshots.findDoDono(peladaId, authSupport.usuarioAtual().getId())) {
            if (snap.vigente(agora)) return snap;
        }
        return null;
    }

    private Map<String, Object> statusPublicacao(SumulaPublica snap, String status) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("tokenPublico", snap.getTokenPublico());
        body.put("urlLeitura", urlLeituraBase + snap.getTokenPublico());
        body.put("status", status);
        body.put("ativo", snap.isAtivo());
        body.put("expiraEm", snap.getExpiraEm() != null ? snap.getExpiraEm().toString() : null);
        return body;
    }
}
