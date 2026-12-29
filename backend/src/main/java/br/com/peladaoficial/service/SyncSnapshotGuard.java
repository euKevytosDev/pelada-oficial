package br.com.peladaoficial.service;

/**
 * Decide se um snapshot do celular pode substituir o que a conta já tem.
 * Quem chama segura a trava da pelada: os números lidos não mudam até o commit.
 */
public final class SyncSnapshotGuard {

    private SyncSnapshotGuard() {
    }

    public enum Revisao {
        /** Partiu do estado atual da conta: pode substituir. */
        NOVA,
        /** Já é o que está na conta: nada a gravar. */
        REPETIDA,
        /** Envio atrasado da mesma cópia: a conta já tem um mais novo dela. */
        ATRASADA,
        /** Outra cópia gravou depois que esta leu a conta: substituir apagaria o trabalho dela. */
        CONFLITO
    }

    /**
     * @param atual  revisão gravada (0 = pelada sem controle de revisão ainda)
     * @param nova   revisão do snapshot; nula em versões antigas do app, que seguem pela contagem
     * @param base   revisão da conta que o celular conhecia
     */
    public static Revisao avaliarRevisao(long atual, String origemAtual, Long nova, Long base, String origem) {
        if (nova == null || atual == 0) return Revisao.NOVA;
        if (origem != null && origem.equals(origemAtual)) {
            // Mesma cópia: a resposta anterior pode ter se perdido, então a base não importa
            if (nova == atual) return Revisao.REPETIDA;
            return nova > atual ? Revisao.NOVA : Revisao.ATRASADA;
        }
        if (base == null || base != atual) return Revisao.CONFLITO;
        return nova > atual ? Revisao.NOVA : Revisao.REPETIDA;
    }

    /** Snapshot com revisão: só perde rodada quem disse qual cancelou. */
    public static boolean faltamDados(
            int partidasAtuais,
            int canceladas,
            int timesAtuais,
            int jogadoresAtuais,
            int novasPartidas,
            int novosTimes,
            int novosJogadores) {
        if (novasPartidas < partidasAtuais - canceladas) return true;
        return novasPartidas == 0
                && ((timesAtuais > 0 && novosTimes == 0) || (jogadoresAtuais > 0 && novosJogadores == 0));
    }

    /**
     * App antigo (sem revisão) numa pelada que já tem revisão: com a mesma quantidade de rodadas
     * não dá para saber qual é mais novo, então fica o da conta.
     */
    public static boolean empateSemRevisao(long atual, Long nova, int partidasAtuais, int novasPartidas) {
        return nova == null && atual > 0 && novasPartidas == partidasAtuais;
    }

    /** Regra das versões do app sem revisão: menos rodadas, times ou jogadores não substitui. */
    public static boolean maisPobreQueSalvo(
            int partidasAtuais,
            int timesAtuais,
            int jogadoresAtuais,
            int novasPartidas,
            int novosTimes,
            int novosJogadores) {
        if (partidasAtuais > 0 && novasPartidas < partidasAtuais) {
            return true;
        }
        // Times já salvos (ex.: "Salvar times") não podem sumir com sync vazio/parcial
        if (timesAtuais > 0 && novasPartidas == 0 && novosTimes < timesAtuais) {
            return true;
        }
        return jogadoresAtuais > 0 && novosJogadores == 0 && novasPartidas == 0;
    }

    /**
     * Encerrar sem times/partidas no payload E sem nada gravado no banco
     * fecharia uma súmula vazia (o jogo ainda está só no celular).
     */
    public static boolean encerrarSemSumula(
            int timesAtuais,
            int partidasAtuais,
            int novosTimes,
            int novasPartidas) {
        return novosTimes == 0 && novasPartidas == 0 && timesAtuais == 0 && partidasAtuais == 0;
    }
}
