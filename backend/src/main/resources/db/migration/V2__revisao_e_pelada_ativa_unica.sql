-- Controle de revisão do snapshot, dono obrigatório e no máximo uma pelada aberta por conta.
-- Roda em transação: se houver dado fora da regra, nada é alterado e o servidor não inicia.

-- Desiste em vez de ficar parado atrás de uma consulta longa
SET LOCAL lock_timeout = '15s';

ALTER TABLE peladas ADD COLUMN revisao bigint NOT NULL DEFAULT 0;
ALTER TABLE peladas ADD COLUMN revisao_origem varchar(64);
ALTER TABLE partidas ADD COLUMN client_id varchar(80);

ALTER TABLE peladas ALTER COLUMN usuario_id SET NOT NULL;

CREATE UNIQUE INDEX uk_peladas_ativa_por_usuario
    ON peladas (usuario_id)
    WHERE status IN ('AGUARDANDO', 'EM_ANDAMENTO');
