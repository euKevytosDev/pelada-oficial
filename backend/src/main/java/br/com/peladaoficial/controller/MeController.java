package br.com.peladaoficial.controller;

import br.com.peladaoficial.dto.AlterarSenhaRequest;
import br.com.peladaoficial.dto.EmailPrefsRequest;
import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.repository.UsuarioRepository;
import br.com.peladaoficial.security.AuthSupport;
import br.com.peladaoficial.security.JwtService;
import br.com.peladaoficial.service.AssinaturaService;
import br.com.peladaoficial.service.RecuperacaoSenhaService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class MeController {

    private final AuthSupport authSupport;
    private final JwtService jwtService;
    private final AssinaturaService assinaturaService;
    private final UsuarioRepository usuarioRepository;
    private final RecuperacaoSenhaService recuperacaoSenhaService;

    public MeController(AuthSupport authSupport,
                        JwtService jwtService,
                        AssinaturaService assinaturaService,
                        UsuarioRepository usuarioRepository,
                        RecuperacaoSenhaService recuperacaoSenhaService) {
        this.authSupport = authSupport;
        this.jwtService = jwtService;
        this.assinaturaService = assinaturaService;
        this.usuarioRepository = usuarioRepository;
        this.recuperacaoSenhaService = recuperacaoSenhaService;
    }

    @GetMapping("/me")
    public Map<String, Object> me() {
        Usuario u = authSupport.usuarioAtual();
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", u.getId());
        map.put("nome", u.getNome());
        map.put("email", u.getEmail());
        map.put("temSenha", u.getSenhaHash() != null && !u.getSenhaHash().isBlank() && !"!".equals(u.getSenhaHash()));
        map.put("emailsSemanais", u.isEmailsSemanais());
        map.put("assinatura", assinaturaService.garantirTrialEMap(u));
        return map;
    }

    @PostMapping("/me/senha")
    public Map<String, Object> alterarSenha(@Valid @RequestBody AlterarSenhaRequest request) {
        return recuperacaoSenhaService.alterarLogado(
                authSupport.usuarioAtual(), request.getSenhaAtual(), request.getSenhaNova());
    }

    @PostMapping("/me/email-prefs")
    public Map<String, Object> emailPrefs(@RequestBody EmailPrefsRequest request) {
        Usuario atual = authSupport.usuarioAtual();
        Usuario u = usuarioRepository.findById(atual.getId()).orElse(atual);
        if (request != null && request.getEmailsSemanais() != null) {
            u.setEmailsSemanais(request.getEmailsSemanais());
            usuarioRepository.save(u);
        }
        return Map.of("ok", true, "emailsSemanais", u.isEmailsSemanais());
    }

    /** Diagnóstico: o que o servidor vê no token (sem exigir login). */
    @GetMapping("/debug-auth")
    public Map<String, Object> debugAuth(HttpServletRequest request) {
        Map<String, Object> map = new LinkedHashMap<>();
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        map.put("hasAuthorizationHeader", header != null);
        map.put("authorizationPrefix", header != null && header.length() > 12 ? header.substring(0, 12) : header);

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        map.put("securityAuth", auth != null ? auth.getClass().getSimpleName() : null);
        map.put("principalType", auth != null && auth.getPrincipal() != null
                ? auth.getPrincipal().getClass().getSimpleName() : null);

        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            map.put("tokenLength", token.length());
            map.put("jwtValido", jwtService.valido(token));
            try {
                map.put("usuarioId", jwtService.extrairUsuarioId(token));
            } catch (Exception e) {
                map.put("jwtErro", e.getClass().getSimpleName() + ": " + e.getMessage());
            }
        }
        return map;
    }
}
