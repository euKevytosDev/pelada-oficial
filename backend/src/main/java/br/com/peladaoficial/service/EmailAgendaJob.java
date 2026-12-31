package br.com.peladaoficial.service;

import br.com.peladaoficial.model.Usuario;
import br.com.peladaoficial.repository.UsuarioRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/** Agenda os e-mails de plano: convite ao Pro e aviso de fim do teste. */
@Component
public class EmailAgendaJob {

    private static final Logger log = LoggerFactory.getLogger(EmailAgendaJob.class);

    private final boolean jobsAtivos;
    private final UsuarioRepository usuarioRepository;
    private final AssinaturaService assinaturaService;
    private final EmailContaService emailContaService;

    public EmailAgendaJob(
            @Value("${app.email.jobs:true}") boolean jobsAtivos,
            UsuarioRepository usuarioRepository,
            AssinaturaService assinaturaService,
            EmailContaService emailContaService) {
        this.jobsAtivos = jobsAtivos;
        this.usuarioRepository = usuarioRepository;
        this.assinaturaService = assinaturaService;
        this.emailContaService = emailContaService;
    }

    /** Dia 1 e 15, 9h no horário de Brasília: convite só para quem ainda não é Pro. */
    @Scheduled(cron = "0 0 9 1,15 * *", zone = "America/Sao_Paulo")
    @Transactional
    public void convitePro() {
        if (!jobsAtivos) return;
        LocalDateTime agora = LocalDateTime.now();
        List<Usuario> contas = usuarioRepository.findByEmailsSemanaisTrue();
        int enviados = 0;
        for (Usuario usuario : contas) {
            if (usuario.getCriadoEm() != null && usuario.getCriadoEm().isAfter(agora.minusDays(2))) continue;
            if (assinaturaService.proAtivo(usuario)) continue;
            if (usuario.getUltimoEmailSemanalEm() != null
                    && usuario.getUltimoEmailSemanalEm().isAfter(agora.minusDays(12))) {
                continue;
            }
            try {
                emailContaService.enviarConvitePro(usuario);
                enviados++;
            } catch (Exception e) {
                log.error("Falha no convite Pro da conta {}", usuario.getId(), e);
            }
        }
        log.info("Convites do Pro: {} e-mails", enviados);
    }

    /** Todo dia 9h15: avisa quem está no último dia do teste Pro. */
    @Scheduled(cron = "0 15 9 * * *", zone = "America/Sao_Paulo")
    @Transactional
    public void avisoFimTrial() {
        if (!jobsAtivos) return;
        LocalDateTime agora = LocalDateTime.now();
        for (Usuario usuario : usuarioRepository.findAll()) {
            if (!"TRIAL".equalsIgnoreCase(usuario.getPagamentoOrigem())) continue;
            if (!assinaturaService.proAtivo(usuario)) continue;
            LocalDateTime expira = usuario.getPlanoExpiraEm();
            if (expira == null || expira.isBefore(agora) || expira.isAfter(agora.plusHours(36))) continue;
            if (usuario.getUltimoAvisoTrialEm() != null
                    && usuario.getUltimoAvisoTrialEm().isAfter(agora.minusDays(2))) {
                continue;
            }
            try {
                emailContaService.trialAcabando(usuario);
                usuario.setUltimoAvisoTrialEm(agora);
                usuarioRepository.save(usuario);
            } catch (Exception e) {
                log.error("Falha no aviso de trial da conta {}", usuario.getId(), e);
            }
        }
    }
}
