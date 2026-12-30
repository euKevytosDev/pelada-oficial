package br.com.peladaoficial.controller;

import br.com.peladaoficial.service.SumulaPublicaService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Súmula pública: o dono publica/revoga; a leitura pelo token não pede login.
 */
@RestController
public class SumulaPublicaController {

    private final SumulaPublicaService sumulaPublicaService;

    public SumulaPublicaController(SumulaPublicaService sumulaPublicaService) {
        this.sumulaPublicaService = sumulaPublicaService;
    }

    @PostMapping("/api/peladas/{peladaId}/sumula-publica")
    public Map<String, Object> publicar(@PathVariable Long peladaId) {
        return sumulaPublicaService.publicar(peladaId);
    }

    @PostMapping("/api/peladas/{peladaId}/sumula-publica/revogar")
    public Map<String, Object> revogar(@PathVariable Long peladaId) {
        return sumulaPublicaService.revogar(peladaId);
    }

    @GetMapping("/api/public/sumulas/{token}")
    public Map<String, Object> ler(@PathVariable String token) {
        return sumulaPublicaService.lerPublica(token);
    }
}
