package br.com.peladaoficial.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GooglePlayEstadoTest {

    @Test
    void ativaQuandoPlayLiberaAcesso() {
        assertTrue(GooglePlayBillingClient.estadoAtivo("SUBSCRIPTION_STATE_ACTIVE"));
        assertTrue(GooglePlayBillingClient.estadoAtivo("SUBSCRIPTION_STATE_IN_GRACE_PERIOD"));
        assertFalse(GooglePlayBillingClient.estadoAtivo("SUBSCRIPTION_STATE_EXPIRED"));
        assertFalse(GooglePlayBillingClient.estadoAtivo("SUBSCRIPTION_STATE_PENDING"));
    }

    @Test
    void pendenteNaoConfundeComCompraCancelada() {
        assertTrue(GooglePlayBillingClient.estadoPendente("SUBSCRIPTION_STATE_PENDING"));
        assertFalse(GooglePlayBillingClient.estadoPendente("SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED"));
        assertFalse(GooglePlayBillingClient.estadoPendente("SUBSCRIPTION_STATE_ACTIVE"));
    }
}
