package br.com.peladaoficial.repository;

import br.com.peladaoficial.model.RecuperacaoSenha;
import br.com.peladaoficial.model.Usuario;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.Optional;

public interface RecuperacaoSenhaRepository extends JpaRepository<RecuperacaoSenha, Long> {
    Optional<RecuperacaoSenha> findByTokenHash(String tokenHash);

    @Modifying
    @Query("update RecuperacaoSenha r set r.usadoEm = :agora where r.usuario = :usuario and r.usadoEm is null")
    int invalidarAbertos(@Param("usuario") Usuario usuario, @Param("agora") LocalDateTime agora);
}
