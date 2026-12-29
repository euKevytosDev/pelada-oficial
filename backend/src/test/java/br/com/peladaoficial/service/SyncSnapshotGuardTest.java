package br.com.peladaoficial.service;

import org.junit.jupiter.api.Test;

import static br.com.peladaoficial.service.SyncSnapshotGuard.Revisao.ATRASADA;
import static br.com.peladaoficial.service.SyncSnapshotGuard.Revisao.CONFLITO;
import static br.com.peladaoficial.service.SyncSnapshotGuard.Revisao.NOVA;
import static br.com.peladaoficial.service.SyncSnapshotGuard.Revisao.REPETIDA;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SyncSnapshotGuardTest {

    @Test
    void rejeitaSyncVazioQuandoJaHaPartidas() {
        assertTrue(SyncSnapshotGuard.maisPobreQueSalvo(5, 4, 20, 0, 0, 0));
    }

    @Test
    void rejeitaSyncComMenosPartidas() {
        assertTrue(SyncSnapshotGuard.maisPobreQueSalvo(5, 4, 20, 2, 4, 20));
    }

    @Test
    void rejeitaSyncSemTimesNemPartidasQuandoJaHaTimes() {
        assertTrue(SyncSnapshotGuard.maisPobreQueSalvo(0, 4, 20, 0, 0, 20));
    }

    @Test
    void rejeitaSyncComMenosTimesSemPartidas() {
        assertTrue(SyncSnapshotGuard.maisPobreQueSalvo(0, 4, 20, 0, 2, 20));
    }

    @Test
    void rejeitaSyncSemJogadoresNemPartidasQuandoJaHaJogadores() {
        assertTrue(SyncSnapshotGuard.maisPobreQueSalvo(0, 0, 15, 0, 0, 0));
    }

    @Test
    void aceitaPrimeiroSnapshotCompleto() {
        assertFalse(SyncSnapshotGuard.maisPobreQueSalvo(0, 0, 0, 3, 4, 16));
    }

    @Test
    void aceitaSnapshotIgualOuMaisRico() {
        assertFalse(SyncSnapshotGuard.maisPobreQueSalvo(3, 4, 16, 3, 4, 16));
        assertFalse(SyncSnapshotGuard.maisPobreQueSalvo(3, 4, 16, 4, 4, 16));
    }

    @Test
    void aceitaAtualizarElencoSemPartidasQuandoNaoHaPartidasSalvas() {
        assertFalse(SyncSnapshotGuard.maisPobreQueSalvo(0, 0, 10, 0, 0, 12));
    }

    @Test
    void bloqueiaEncerrarVazioQuandoBancoAindaNaoTemSumula() {
        assertTrue(SyncSnapshotGuard.encerrarSemSumula(0, 0, 0, 0));
    }

    @Test
    void permiteEncerrarVazioQuandoBancoJaTemSumula() {
        assertFalse(SyncSnapshotGuard.encerrarSemSumula(4, 12, 0, 0));
        assertFalse(SyncSnapshotGuard.encerrarSemSumula(4, 0, 0, 0));
    }

    @Test
    void permiteEncerrarComPayloadCompleto() {
        assertFalse(SyncSnapshotGuard.encerrarSemSumula(0, 0, 4, 12));
    }

    // ---------- revisão ----------

    private static SyncSnapshotGuard.Revisao avaliar(long atual, String origemAtual, Long nova, Long base, String origem) {
        return SyncSnapshotGuard.avaliarRevisao(atual, origemAtual, nova, base, origem);
    }

    @Test
    void semRevisaoDeUmDosLadosSegueParaAContagem() {
        assertEquals(NOVA, avaliar(0, null, 7L, 0L, "a"));
        assertEquals(NOVA, avaliar(9, "a", null, null, null));
    }

    @Test
    void mesmaCopiaVaiPelaOrdemDosEnvios() {
        // A base não conta: a resposta do envio anterior pode ter se perdido
        assertEquals(NOVA, avaliar(9, "a", 10L, 0L, "a"));
        assertEquals(REPETIDA, avaliar(9, "a", 9L, 0L, "a"));
        assertEquals(ATRASADA, avaliar(9, "a", 8L, 9L, "a"));
    }

    @Test
    void outraCopiaSoSubstituiSePartiuDoEstadoAtual() {
        assertEquals(NOVA, avaliar(9, "a", 10L, 9L, "b"));
        assertEquals(CONFLITO, avaliar(9, "a", 10L, 8L, "b"));
        // Contador maior não prova que é mais novo
        assertEquals(CONFLITO, avaliar(9, "a", 500L, 0L, "b"));
        assertEquals(CONFLITO, avaliar(9, "a", 500L, null, "b"));
        assertEquals(CONFLITO, avaliar(9, null, 500L, 8L, null));
    }

    // ---------- cancelamento ----------

    @Test
    void menosRodadasSoComOsCancelamentosAvisados() {
        assertTrue(SyncSnapshotGuard.faltamDados(3, 0, 2, 10, 2, 2, 10));
        assertFalse(SyncSnapshotGuard.faltamDados(3, 1, 2, 10, 2, 2, 10));
        assertTrue(SyncSnapshotGuard.faltamDados(3, 1, 2, 10, 1, 2, 10));
        assertFalse(SyncSnapshotGuard.faltamDados(1, 1, 2, 10, 0, 2, 10));
    }

    @Test
    void cancelarTudoNaoAutorizaApagarTimesEJogadores() {
        assertTrue(SyncSnapshotGuard.faltamDados(1, 1, 2, 10, 0, 0, 10));
        assertTrue(SyncSnapshotGuard.faltamDados(1, 1, 2, 10, 0, 2, 0));
    }

    @Test
    void appAntigoNaoSubstituiEmpateDePeladaComRevisao() {
        assertTrue(SyncSnapshotGuard.empateSemRevisao(4, null, 2, 2));
        assertFalse(SyncSnapshotGuard.empateSemRevisao(4, null, 2, 3));
        assertFalse(SyncSnapshotGuard.empateSemRevisao(0, null, 2, 2));
        assertFalse(SyncSnapshotGuard.empateSemRevisao(4, 5L, 2, 2));
    }
}
