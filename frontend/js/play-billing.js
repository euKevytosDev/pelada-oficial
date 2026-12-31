/**
 * Google Play Billing (assinaturas) — só no app nativo Android.
 * Produto: reidapelada_pro · planos base: mensal | anual
 */
const PlayBillingApp = (() => {
  const PACKAGE = "com.rkds.reidapelada";
  const PRODUCT_ID = "reidapelada_pro";
  const PLANOS = {
    mensal: { planId: "mensal", label: "Mensal", preco: "R$ 39,90" },
    anual: { planId: "anual", label: "Anual", preco: "R$ 299,90" },
  };

  function plugin() {
    return window.Capacitor?.Plugins?.NativePurchases || null;
  }

  function disponivel() {
    return typeof isAppNativo === "function" && isAppNativo() && !!plugin();
  }

  function compraDoProduto(p) {
    return !!(
      p &&
      (p.productIdentifier === PRODUCT_ID || p.productId === PRODUCT_ID) &&
      p.purchaseToken
    );
  }

  function compraPaga(p) {
    return (
      compraDoProduto(p) &&
      (p.isActive === true || p.purchaseState === "1" || p.purchaseState === 1)
    );
  }

  function dadosCompra(purchaseToken, planId, orderId) {
    return {
      packageName: PACKAGE,
      productId: PRODUCT_ID,
      planId: planId || null,
      purchaseToken,
      orderId: orderId || null,
    };
  }

  async function reconhecer(np, purchaseToken) {
    if (!np || !purchaseToken) return;
    try {
      await np.acknowledgePurchase({ purchaseToken });
    } catch (_) {
      /* backend ou a Play já podem ter reconhecido */
    }
  }

  function erroAmigavel(err) {
    const msg = err?.message || String(err || "");
    if (/cancel|User cancelled|canceled/i.test(msg)) {
      return new Error("Compra cancelada");
    }
    if (/pending|pendente/i.test(msg)) {
      return new Error(
        "A Play ainda está confirmando o pagamento. Espere alguns minutos e toque em Restaurar compras."
      );
    }
    if (/não reconheceu|nao reconheceu|acknowledge|confirmar sua compra/i.test(msg)) {
      return new Error(
        "A compra anterior ficou presa na Play. Toque em Restaurar compras e tente de novo."
      );
    }
    return err instanceof Error ? err : new Error(msg || "Não deu para concluir a compra");
  }

  async function aplicarRecuperacao(np, purchaseToken, planId, orderId) {
    const r = await PeladaAPI.recuperarCompraPlay(dadosCompra(purchaseToken, planId, orderId));
    if (r?.proAtivo) {
      await reconhecer(np, purchaseToken);
      return "ativa";
    }
    if (r?.pendente) return "pendente";
    await reconhecer(np, purchaseToken);
    return "liberada";
  }

  async function recuperarPendentes() {
    if (!disponivel()) return 0;
    if (typeof getToken !== "function" || !getToken()) return 0;
    const np = plugin();
    const { purchases } = await np.getPurchases({ productType: "subs" });
    const lista = Array.isArray(purchases) ? purchases : [];
    let ok = 0;
    for (const p of lista) {
      if (!compraPaga(p)) continue;
      try {
        const estado = await aplicarRecuperacao(np, p.purchaseToken, null, p.transactionId || p.orderId);
        if (estado === "ativa") ok += 1;
      } catch (_) {
        /* tenta a próxima compra da Play */
      }
    }
    return ok;
  }

  async function comprar(planKey) {
    const np = plugin();
    if (!np) throw new Error("Compras na Play indisponíveis neste aparelho");
    const plano = PLANOS[planKey];
    if (!plano) throw new Error("Plano inválido");
    if (!getToken()) {
      mostrarTela("tela-auth");
      throw new Error("Entre na conta para assinar");
    }

    try {
      await recuperarPendentes();
    } catch (_) {
      /* se a Play ainda travar, o fluxo de compra mostra o aviso */
    }

    let tx;
    try {
      tx = await np.purchaseProduct({
        productIdentifier: PRODUCT_ID,
        planIdentifier: plano.planId,
        productType: "subs",
        autoAcknowledgePurchases: false,
      });
    } catch (err) {
      try {
        await recuperarPendentes();
      } catch (_) {
        /* ignore */
      }
      throw erroAmigavel(err);
    }

    const purchaseToken = tx?.purchaseToken || tx?.transactionId;
    if (!purchaseToken) throw new Error("A Play não devolveu o token da compra");

    try {
      await PeladaAPI.verificarCompraPlay(dadosCompra(purchaseToken, plano.planId, tx?.orderId || tx?.transactionId));
      await reconhecer(np, purchaseToken);
      if (typeof PlanoApp !== "undefined") await PlanoApp.sincronizar();
      return tx;
    } catch (err) {
      let estado = "";
      try {
        estado = await aplicarRecuperacao(np, purchaseToken, plano.planId, tx?.orderId || tx?.transactionId);
      } catch (_) {
        throw erroAmigavel(err);
      }
      if (estado === "ativa") return tx;
      if (estado === "pendente") {
        throw new Error(
          "A Play ainda está confirmando o pagamento. Espere alguns minutos e toque em Restaurar compras."
        );
      }
      throw new Error("A Play recusou o pagamento. O plano não foi ativado. Você já pode tentar de novo.");
    }
  }

  async function restaurar() {
    const np = plugin();
    if (!np) throw new Error("Compras na Play indisponíveis neste aparelho");
    if (!getToken()) {
      mostrarTela("tela-auth");
      throw new Error("Entre na conta para restaurar");
    }

    await np.restorePurchases();
    const recuperadas = await recuperarPendentes();
    if (recuperadas) {
      if (typeof PlanoApp !== "undefined") await PlanoApp.sincronizar();
      return recuperadas;
    }

    const { purchases } = await np.getPurchases({ productType: "subs" });
    const lista = Array.isArray(purchases) ? purchases : [];
    const ativas = lista.filter(compraPaga);
    if (!ativas.length) {
      throw new Error("Nenhuma assinatura ativa encontrada nesta conta Google Play");
    }
    throw new Error("Não foi possível validar a assinatura no servidor");
  }

  return {
    PRODUCT_ID,
    PLANOS,
    disponivel,
    comprar,
    restaurar,
    recuperarPendentes,
  };
})();
