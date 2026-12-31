package br.com.peladaoficial.service;

import br.com.peladaoficial.model.RecuperacaoSenha;
import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.repository.RecuperacaoSenhaRepository;
import br.com.peladaoficial.repository.UsuarioRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class RecuperacaoSenhaService {

    static final String RESPOSTA_PUBLICA =
            "Se existir uma conta com esse e-mail, enviamos as instruções.";

    private final UsuarioRepository usuarioRepository;
    private final RecuperacaoSenhaRepository recuperacaoRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailContaService emailContaService;
    private final ConcurrentHashMap<String, Janela> limites = new ConcurrentHashMap<>();

    public RecuperacaoSenhaService(UsuarioRepository usuarioRepository,
                                   RecuperacaoSenhaRepository recuperacaoRepository,
                                   PasswordEncoder passwordEncoder,
                                   EmailContaService emailContaService) {
        this.usuarioRepository = usuarioRepository;
        this.recuperacaoRepository = recuperacaoRepository;
        this.passwordEncoder = passwordEncoder;
        this.emailContaService = emailContaService;
    }

    @Transactional
    public Map<String, Object> pedir(String emailBruto, String ip) {
        String email = emailBruto == null ? "" : emailBruto.trim().toLowerCase();
        if (!cabe("email:" + email, 3) || !cabe("ip:" + nvl(ip), 10)) {
            return Map.of("ok", true, "message", RESPOSTA_PUBLICA);
        }
        usuarioRepository.findByEmailIgnoreCase(email).ifPresent(this::enviarPedido);
        return Map.of("ok", true, "message", RESPOSTA_PUBLICA);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> tokenValido(String token) {
        RecuperacaoSenha rec = buscarAberto(token);
        return Map.of("ok", rec != null);
    }

    @Transactional
    public Map<String, Object> redefinir(String token, String senhaNova) {
        if (senhaNova == null || senhaNova.length() < 6) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A senha precisa ter pelo menos 6 caracteres");
        }
        RecuperacaoSenha rec = buscarAberto(token);
        if (rec == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Este link expirou ou já foi usado. Peça outro.");
        }
        Usuario usuario = rec.getUsuario();
        usuario.setSenhaHash(passwordEncoder.encode(senhaNova));
        usuarioRepository.save(usuario);
        rec.setUsadoEm(LocalDateTime.now());
        recuperacaoRepository.save(rec);
        recuperacaoRepository.invalidarAbertos(usuario, LocalDateTime.now());
        emailContaService.senhaAlterada(usuario);
        return Map.of("ok", true, "message", "Senha atualizada. Entre de novo com a senha nova.");
    }

    @Transactional
    public Map<String, Object> alterarLogado(Usuario usuario, String senhaAtual, String senhaNova) {
        if (usuario == null || usuario.getId() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Faça login para continuar");
        }
        if (senhaNova == null || senhaNova.length() < 6) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A senha precisa ter pelo menos 6 caracteres");
        }
        Usuario atual = usuarioRepository.findById(usuario.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Faça login para continuar"));
        boolean temSenha = atual.getSenhaHash() != null && !atual.getSenhaHash().isBlank();
        if (temSenha) {
            if (senhaAtual == null || !passwordEncoder.matches(senhaAtual, atual.getSenhaHash())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Senha atual incorreta");
            }
        }
        atual.setSenhaHash(passwordEncoder.encode(senhaNova));
        usuarioRepository.save(atual);
        recuperacaoRepository.invalidarAbertos(atual, LocalDateTime.now());
        emailContaService.senhaAlterada(atual);
        return Map.of("ok", true, "message", "Senha atualizada.");
    }

    private void enviarPedido(Usuario usuario) {
        boolean temSenha = usuario.getSenhaHash() != null && !usuario.getSenhaHash().isBlank();
        if (!temSenha) {
            emailContaService.contaGoogle(usuario);
            return;
        }
        recuperacaoRepository.invalidarAbertos(usuario, LocalDateTime.now());
        String token = TokenSeguro.gerar();
        RecuperacaoSenha rec = new RecuperacaoSenha();
        rec.setUsuario(usuario);
        rec.setTokenHash(TokenSeguro.hash(token));
        rec.setCriadoEm(LocalDateTime.now());
        rec.setExpiraEm(LocalDateTime.now().plusHours(1));
        recuperacaoRepository.save(rec);
        emailContaService.recuperarSenha(usuario, token);
    }

    private RecuperacaoSenha buscarAberto(String token) {
        if (token == null || token.isBlank()) return null;
        RecuperacaoSenha rec = recuperacaoRepository.findByTokenHash(TokenSeguro.hash(token.trim())).orElse(null);
        if (rec == null || rec.getUsadoEm() != null) return null;
        if (rec.getExpiraEm() == null || rec.getExpiraEm().isBefore(LocalDateTime.now())) return null;
        return rec;
    }

    private boolean cabe(String chave, int max) {
        long agora = System.currentTimeMillis();
        Janela janela = limites.compute(chave, (k, atual) -> {
            if (atual == null || agora - atual.inicioMs > 3_600_000L) {
                return new Janela(agora, 1);
            }
            atual.qtd++;
            return atual;
        });
        return janela.qtd <= max;
    }

    private static String nvl(String v) {
        return v == null || v.isBlank() ? "sem-ip" : v;
    }

    private static final class Janela {
        final long inicioMs;
        int qtd;

        Janela(long inicioMs, int qtd) {
            this.inicioMs = inicioMs;
            this.qtd = qtd;
        }
    }
}
