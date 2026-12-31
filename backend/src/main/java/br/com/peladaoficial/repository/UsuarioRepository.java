package br.com.peladaoficial.repository;

import br.com.peladaoficial.model.Usuario;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface UsuarioRepository extends JpaRepository<Usuario, Long> {
    Optional<Usuario> findByEmailIgnoreCase(String email);
    Optional<Usuario> findByGoogleId(String googleId);
    Optional<Usuario> findByTokenDescadastro(String tokenDescadastro);
    boolean existsByEmailIgnoreCase(String email);
    java.util.List<Usuario> findByEmailsSemanaisTrue();

    /** SELECT ... FOR UPDATE: serializa gravações do elenco da mesma conta. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM Usuario u WHERE u.id = :id")
    Optional<Usuario> travarPorId(@Param("id") Long id);
}
