package br.com.peladaoficial.repository;

import br.com.peladaoficial.model.ObservacaoPelada;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ObservacaoPeladaRepository extends JpaRepository<ObservacaoPelada, Long> {
    List<ObservacaoPelada> findByPeladaIdOrderByCriadaEmAsc(Long peladaId);

    Optional<ObservacaoPelada> findByIdAndPeladaId(Long id, Long peladaId);

    /**
     * Direto no banco, como nos outros repositórios. O delete derivado do nome só agenda a remoção,
     * e o clear() do próximo delete em lote a descartava: as observações antigas nunca saíam.
     */
    @Modifying(clearAutomatically = true)
    @Query("DELETE FROM ObservacaoPelada o WHERE o.pelada.id = :peladaId")
    int deleteByPeladaId(@Param("peladaId") Long peladaId);
}
