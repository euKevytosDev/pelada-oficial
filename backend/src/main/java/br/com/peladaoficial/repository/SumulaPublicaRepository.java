package br.com.peladaoficial.repository;

import br.com.peladaoficial.model.Pelada;
import br.com.peladaoficial.model.SumulaPublica;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface SumulaPublicaRepository extends JpaRepository<SumulaPublica, Long> {

    Optional<SumulaPublica> findByTokenPublico(String tokenPublico);

    boolean existsByTokenPublico(String tokenPublico);

    List<SumulaPublica> findByPeladaOrderByCriadoEmDesc(Pelada pelada);

    @Query("""
            select s from SumulaPublica s
            where s.pelada.id = :peladaId
              and s.pelada.usuario.id = :usuarioId
            order by s.criadoEm desc
            """)
    List<SumulaPublica> findDoDono(@Param("peladaId") Long peladaId, @Param("usuarioId") Long usuarioId);
}
