package br.com.peladaoficial.config;

import br.com.peladaoficial.service.ConflitoRevisaoException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.Map;

/**
 * Devolve mensagens de erro simples para o frontend.
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    /** Índice da migração V2: no máximo uma pelada aberta por conta. */
    private static final String INDICE_ATIVA = "uk_peladas_ativa_por_usuario";

    /** Falha do banco: 500 com mensagem clara. O app mantém os dados na fila e tenta de novo. */
    @ExceptionHandler({DataAccessException.class, TransactionException.class})
    public ResponseEntity<Map<String, Object>> handleBanco(RuntimeException ex) {
        if (ex instanceof DataIntegrityViolationException && String.valueOf(ex.getMessage()).contains(INDICE_ATIVA)) {
            return handleStatus(new ResponseStatusException(HttpStatus.CONFLICT,
                    "Você já tem uma pelada em andamento. Continue e finalize antes de começar outra."));
        }
        log.error("Falha no banco", ex);
        Map<String, Object> body = new HashMap<>();
        body.put("message", "O servidor não conseguiu concluir agora. Tente de novo.");
        body.put("status", HttpStatus.INTERNAL_SERVER_ERROR.value());
        return ResponseEntity.internalServerError().body(body);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleStatus(ResponseStatusException ex) {
        Map<String, Object> body = new HashMap<>();
        body.put("message", ex.getReason() != null ? ex.getReason() : ex.getMessage());
        body.put("status", ex.getStatusCode().value());
        if (ex instanceof ConflitoRevisaoException conflito) {
            body.put("codigo", ConflitoRevisaoException.CODIGO);
            body.put("revisao", conflito.getRevisaoAtual());
        }
        return ResponseEntity.status(ex.getStatusCode()).body(body);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleValidacao(MethodArgumentNotValidException ex) {
        Map<String, Object> body = new HashMap<>();
        String mensagem = ex.getBindingResult().getFieldErrors().stream()
                .findFirst()
                .map(err -> err.getField() + ": " + err.getDefaultMessage())
                .orElse("Dados inválidos");
        body.put("message", mensagem);
        body.put("status", HttpStatus.BAD_REQUEST.value());
        return ResponseEntity.badRequest().body(body);
    }
}
