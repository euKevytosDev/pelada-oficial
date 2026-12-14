package br.com.peladaoficial.dto;

import jakarta.validation.Valid;
import lombok.Getter;
import lombok.Setter;

import java.util.List;

/**
 * Une jogadores da pelada no elenco da conta sem apagar quem já estava.
 * removidos: nomes que o usuário tirou do elenco e não podem voltar pelo sync.
 */
@Getter
@Setter
public class ElencoMesclarRequest {

    @Valid
    private List<ElencoItemRequest> itens;

    private List<ElencoItemRequest> removidos;
}
