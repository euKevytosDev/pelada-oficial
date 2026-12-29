package br.com.peladaoficial.service;

import lombok.Getter;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 409 que o app distingue dos outros pelo código, para oferecer a escolha entre as duas versões. */
@Getter
public class ConflitoRevisaoException extends ResponseStatusException {

    public static final String CODIGO = "REVISAO_CONFLITO";

    private final long revisaoAtual;

    public ConflitoRevisaoException(String mensagem, long revisaoAtual) {
        super(HttpStatus.CONFLICT, mensagem);
        this.revisaoAtual = revisaoAtual;
    }
}
