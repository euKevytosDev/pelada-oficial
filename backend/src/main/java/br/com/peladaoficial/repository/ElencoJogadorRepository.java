package br.com.peladaoficial.repository;

import br.com.peladaoficial.model.ElencoJogador;
import br.com.peladaoficial.model.Usuario;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ElencoJogadorRepository extends JpaRepository<ElencoJogador, Long> {
    List<ElencoJogador> findByUsuarioOrderByGoleiroAscNomeAsc(Usuario usuario);

    /** DELETE em lote num comando só — sem carregar entidades nem checagem otimista por linha. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM ElencoJogador e WHERE e.usuario.id = :usuarioId")
    int apagarTodosDoUsuario(@Param("usuarioId") Long usuarioId);
}
