package br.com.peladaoficial.controller;

import br.com.peladaoficial.dto.CadastroRequest;
import br.com.peladaoficial.dto.EsqueciSenhaRequest;
import br.com.peladaoficial.dto.GoogleLoginRequest;
import br.com.peladaoficial.dto.LoginRequest;
import br.com.peladaoficial.dto.RedefinirSenhaRequest;
import br.com.peladaoficial.service.AuthService;
import br.com.peladaoficial.service.RecuperacaoSenhaService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final RecuperacaoSenhaService recuperacaoSenhaService;

    public AuthController(AuthService authService, RecuperacaoSenhaService recuperacaoSenhaService) {
        this.authService = authService;
        this.recuperacaoSenhaService = recuperacaoSenhaService;
    }

    @PostMapping("/cadastro")
    public Map<String, Object> cadastrar(@Valid @RequestBody CadastroRequest request) {
        return authService.cadastrar(request);
    }

    @PostMapping("/login")
    public Map<String, Object> login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request);
    }

    @PostMapping("/google")
    public Map<String, Object> loginGoogle(@Valid @RequestBody GoogleLoginRequest request) {
        return authService.loginGoogle(request);
    }

    @PostMapping("/esqueci-senha")
    public Map<String, Object> esqueciSenha(@Valid @RequestBody EsqueciSenhaRequest request,
                                            HttpServletRequest http) {
        return recuperacaoSenhaService.pedir(request.getEmail(), ip(http));
    }

    @GetMapping("/redefinir-senha")
    public Map<String, Object> tokenRedefinicao(@RequestParam String token) {
        return recuperacaoSenhaService.tokenValido(token);
    }

    @PostMapping("/redefinir-senha")
    public Map<String, Object> redefinirSenha(@Valid @RequestBody RedefinirSenhaRequest request) {
        return recuperacaoSenhaService.redefinir(request.getToken(), request.getSenha());
    }

    private static String ip(HttpServletRequest http) {
        String encaminhado = http.getHeader("X-Forwarded-For");
        if (encaminhado != null && !encaminhado.isBlank()) {
            return encaminhado.split(",")[0].trim();
        }
        return http.getRemoteAddr();
    }
}
