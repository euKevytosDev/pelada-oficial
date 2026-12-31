package br.com.peladaoficial.controller;

import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.repository.UsuarioRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/public/email")
public class EmailPublicoController {

    private final UsuarioRepository usuarioRepository;

    public EmailPublicoController(UsuarioRepository usuarioRepository) {
        this.usuarioRepository = usuarioRepository;
    }

    @GetMapping("/descadastrar")
    public Map<String, Object> status(@RequestParam String token) {
        Usuario usuario = buscar(token);
        if (usuario == null) {
            return Map.of("ok", false, "message", "Este link não é mais válido.");
        }
        return Map.of("ok", true, "emailsSemanais", usuario.isEmailsSemanais());
    }

    @PostMapping("/descadastrar")
    public Map<String, Object> descadastrar(@RequestParam String token) {
        Usuario usuario = buscar(token);
        if (usuario == null) {
            return Map.of("ok", false, "message", "Este link não é mais válido.");
        }
        usuario.setEmailsSemanais(false);
        usuarioRepository.save(usuario);
        return Map.of("ok", true, "message", "Pronto. Você não recebe mais os convites do Pro.");
    }

    private Usuario buscar(String token) {
        if (token == null || token.isBlank()) return null;
        return usuarioRepository.findByTokenDescadastro(token.trim()).orElse(null);
    }
}
