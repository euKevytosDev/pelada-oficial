package br.com.peladaoficial.service;

import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.repository.PeladaRepository;
import br.com.peladaoficial.repository.UsuarioRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/** Monta e dispara os e-mails da conta: boas-vindas, senha, plano e resumo semanal. */
@Service
public class EmailContaService {

    private static final DateTimeFormatter DIA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final Locale PT = Locale.forLanguageTag("pt-BR");

    private final EnvioEmailService envio;
    private final UsuarioRepository usuarioRepository;
    private final PeladaRepository peladaRepository;
    private final String frontUrl;
    private final String resetUrl;
    private final String descadastroUrl;

    public EmailContaService(
            EnvioEmailService envio,
            UsuarioRepository usuarioRepository,
            PeladaRepository peladaRepository,
            @Value("${app.email.front-url:${app.assinatura.front-url:https://eukevytosdev.github.io/pelada-oficial/}}") String frontUrl,
            @Value("${app.email.reset-url:}") String resetUrl,
            @Value("${app.email.descadastro-url:}") String descadastroUrl) {
        this.envio = envio;
        this.usuarioRepository = usuarioRepository;
        this.peladaRepository = peladaRepository;
        this.frontUrl = barra(frontUrl);
        this.resetUrl = resetUrl == null || resetUrl.isBlank()
                ? this.frontUrl + "redefinir-senha.html"
                : resetUrl;
        this.descadastroUrl = descadastroUrl == null || descadastroUrl.isBlank()
                ? this.frontUrl + "descadastrar-email.html"
                : descadastroUrl;
    }

    public void boasVindas(Usuario usuario) {
        if (ignorar(usuario)) return;
        String nome = primeiroNome(usuario);
        String html = EmailLayout.pagina(
                "Conta criada",
                "<p>Olá, " + EmailLayout.escapar(nome) + ".</p>"
                        + "<p>Sua conta no app Pelada Oficial está pronta. Dá para montar o elenco, sortear os times e acompanhar o placar no celular.</p>"
                        + "<p>O jogo continua grátis com até 3 times. O Pro libera 4 e 5 times, cartões, pênaltis, PDF da súmula e o relatório do mês.</p>"
                        + EmailLayout.botao(frontUrl, "Abrir o Pelada Oficial"),
                rodapePadrao()
        );
        String texto = "Olá, " + nome + ".\n\nSua conta no app Pelada Oficial está pronta.\n" + frontUrl;
        envio.enviar(usuario.getEmail(), "Bem-vindo ao Pelada Oficial", html, texto);
    }

    public void recuperarSenha(Usuario usuario, String token) {
        if (ignorar(usuario) || token == null) return;
        String link = resetUrl + (resetUrl.contains("?") ? "&" : "?") + "token=" + token;
        String html = EmailLayout.pagina(
                "Redefinir senha",
                "<p>Olá, " + EmailLayout.escapar(primeiroNome(usuario)) + ".</p>"
                        + "<p>Recebemos um pedido para criar uma senha nova. O link vale por 1 hora e só pode ser usado uma vez.</p>"
                        + EmailLayout.botao(link, "Criar senha nova")
                        + "<p style=\"font-size:13px;color:#5b6d64;\">Se você não pediu isso, ignore este e-mail. A senha atual continua valendo.</p>",
                rodapePadrao()
        );
        String texto = "Para criar uma senha nova, abra este link (vale 1 hora):\n" + link
                + "\n\nSe você não pediu isso, ignore este e-mail.";
        envio.enviar(usuario.getEmail(), "Redefinir senha — Pelada Oficial", html, texto);
    }

    public void contaGoogle(Usuario usuario) {
        if (ignorar(usuario)) return;
        String html = EmailLayout.pagina(
                "Entrar com Google",
                "<p>Olá, " + EmailLayout.escapar(primeiroNome(usuario)) + ".</p>"
                        + "<p>Esta conta entra com o Google. Não há senha para redefinir.</p>"
                        + "<p>Abra o Pelada Oficial e toque em entrar com Google, usando o mesmo e-mail.</p>"
                        + EmailLayout.botao(frontUrl, "Abrir o Pelada Oficial"),
                rodapePadrao()
        );
        envio.enviar(usuario.getEmail(), "Sua conta entra com Google — Pelada Oficial", html,
                "Esta conta entra com o Google. Abra o app e use o mesmo e-mail:\n" + frontUrl);
    }

    public void senhaAlterada(Usuario usuario) {
        if (ignorar(usuario)) return;
        String html = EmailLayout.pagina(
                "Senha atualizada",
                "<p>Olá, " + EmailLayout.escapar(primeiroNome(usuario)) + ".</p>"
                        + "<p>A senha da sua conta no app Pelada Oficial foi alterada agora.</p>"
                        + "<p>Se não foi você, use Esqueci minha senha no app e fale com o suporte.</p>"
                        + EmailLayout.botao(frontUrl, "Abrir o Pelada Oficial"),
                rodapePadrao()
        );
        envio.enviar(usuario.getEmail(), "Senha atualizada — Pelada Oficial", html,
                "A senha da sua conta no app Pelada Oficial foi alterada.\nSe não foi você, redefina a senha no app.");
    }

    public void proAtivado(Usuario usuario) {
        if (ignorar(usuario)) return;
        String ate = textoExpira(usuario);
        String prazo = ate.isBlank() ? "" : " Vale até " + ate + ".";
        String html = EmailLayout.pagina(
                "Pro ativado",
                "<p>Olá, " + EmailLayout.escapar(primeiroNome(usuario)) + ".</p>"
                        + "<p>O Pelada Oficial Pro está ativo nesta conta." + EmailLayout.escapar(prazo) + "</p>"
                        + "<p>Já dá para usar 4 e 5 times, cartões, pênaltis, PDF da súmula com fotos e o relatório do mês.</p>"
                        + EmailLayout.botao(frontUrl, "Abrir o Pelada Oficial"),
                rodapePadrao()
        );
        envio.enviar(usuario.getEmail(), "Pelada Oficial Pro ativado", html,
                "O Pelada Oficial Pro está ativo nesta conta." + prazo);
    }

    public void trialAcabando(Usuario usuario) {
        if (ignorar(usuario)) return;
        String ate = textoExpira(usuario);
        String html = EmailLayout.pagina(
                "Seu teste Pro termina em breve",
                "<p>Olá, " + EmailLayout.escapar(primeiroNome(usuario)) + ".</p>"
                        + "<p>O teste do Pelada Oficial Pro termina em " + EmailLayout.escapar(ate) + ".</p>"
                        + "<p>Depois disso a pelada continua no plano grátis: até 3 times, placar, gol e súmula na tela. O kit completo fica no Pro, a partir de R$ 39,90 por mês.</p>"
                        + EmailLayout.botao(frontUrl, "Ver planos"),
                rodapePadrao()
        );
        envio.enviar(usuario.getEmail(), "Seu teste Pro termina em " + ate, html,
                "O teste do Pelada Oficial Pro termina em " + ate + ". Planos: " + frontUrl);
    }

    @Transactional
    public void enviarResumoSemanal(Usuario usuario) {
        if (ignorar(usuario) || !usuario.isEmailsSemanais()) return;
        garantirTokenDescadastro(usuario);
        LocalDateTime agora = LocalDateTime.now();
        List<Pelada> semana = peladaRepository.findByUsuarioNoPeriodo(usuario, agora.minusDays(7), agora.plusMinutes(1));
        String status = textoPlano(usuario);
        int qtd = semana.size();
        String peladas = qtd == 0
                ? "Nenhuma pelada foi registrada nesta conta nos últimos 7 dias."
                : (qtd == 1 ? "1 pelada foi registrada" : qtd + " peladas foram registradas")
                + " nesta conta nos últimos 7 dias.";
        String desc = descadastroUrl + (descadastroUrl.contains("?") ? "&" : "?") + "token=" + usuario.getTokenDescadastro();
        String html = EmailLayout.pagina(
                "Seu plano nesta semana",
                "<p>Olá, " + EmailLayout.escapar(primeiroNome(usuario)) + ".</p>"
                        + "<p><strong>" + EmailLayout.escapar(status) + "</strong></p>"
                        + "<p>" + EmailLayout.escapar(peladas) + "</p>"
                        + blocoBeneficios(usuario)
                        + EmailLayout.botao(frontUrl, "Abrir o Pelada Oficial"),
                "Você recebe este resumo uma vez por semana. "
                        + "<a href=\"" + EmailLayout.escapar(desc) + "\" style=\"color:#0b3d2e;\">Parar o resumo semanal</a>."
                        + "<br>" + rodapePadrao()
        );
        String texto = status + "\n" + peladas + "\n" + frontUrl + "\nParar o resumo: " + desc;
        envio.enviar(usuario.getEmail(), "Seu plano no Pelada Oficial", html, texto);
        usuario.setUltimoEmailSemanalEm(agora);
        usuarioRepository.save(usuario);
    }

    @Transactional
    public void garantirTokenDescadastro(Usuario usuario) {
        if (usuario.getTokenDescadastro() != null && !usuario.getTokenDescadastro().isBlank()) return;
        usuario.setTokenDescadastro(TokenSeguro.gerar());
        usuarioRepository.save(usuario);
    }

    private String blocoBeneficios(Usuario usuario) {
        if (proAtivo(usuario)) {
            return "<p>No Pro você segue com 4 e 5 times, cartões, pênaltis, PDF com fotos e relatório do mês.</p>";
        }
        return "<p>No grátis: elenco, sorteio até 3 times, placar, gol e súmula na tela. "
                + "O Pro custa R$ 39,90 por mês ou R$ 299,90 por ano e libera o kit completo do organizador.</p>";
    }

    private String textoPlano(Usuario usuario) {
        if ("CORTESIA".equalsIgnoreCase(nvl(usuario.getPagamentoOrigem()))) {
            return "Pelada Oficial Pro ativo nesta conta.";
        }
        if (proAtivo(usuario)) {
            String ate = textoExpira(usuario);
            if ("TRIAL".equalsIgnoreCase(nvl(usuario.getPagamentoOrigem()))) {
                return ate.isBlank() ? "Teste Pro ativo." : "Teste Pro ativo até " + ate + ".";
            }
            return ate.isBlank() ? "Pelada Oficial Pro ativo." : "Pelada Oficial Pro ativo até " + ate + ".";
        }
        return "Plano grátis ativo.";
    }

    private boolean proAtivo(Usuario usuario) {
        if (usuario == null) return false;
        if ("CORTESIA".equalsIgnoreCase(nvl(usuario.getPagamentoOrigem()))) return true;
        if (!"PRO".equalsIgnoreCase(nvl(usuario.getPlano()))) return false;
        return usuario.getPlanoExpiraEm() != null && usuario.getPlanoExpiraEm().isAfter(LocalDateTime.now());
    }

    private String textoExpira(Usuario usuario) {
        if (usuario == null || usuario.getPlanoExpiraEm() == null) return "";
        if ("CORTESIA".equalsIgnoreCase(nvl(usuario.getPagamentoOrigem()))) return "";
        return DIA.format(usuario.getPlanoExpiraEm());
    }

    private static String nvl(String v) {
        return v == null ? "" : v;
    }

    private boolean ignorar(Usuario usuario) {
        if (usuario == null || usuario.getEmail() == null) return true;
        String email = usuario.getEmail().trim().toLowerCase(PT);
        return email.endsWith("@teste.app")
                || email.endsWith("@teste.invalid.com")
                || email.equals("teste.gratis.play@reidapelada.app");
    }

    private static String primeiroNome(Usuario usuario) {
        String nome = usuario.getNome() == null ? "" : usuario.getNome().trim();
        if (nome.isBlank()) return "organizador";
        int esp = nome.indexOf(' ');
        return esp > 0 ? nome.substring(0, esp) : nome;
    }

    private static String barra(String url) {
        if (url == null || url.isBlank()) return "https://eukevytosdev.github.io/pelada-oficial/";
        return url.endsWith("/") ? url : url + "/";
    }

    private static String rodapePadrao() {
        return "Pelada Oficial · e-mail automático, não responda esta mensagem.";
    }
}
