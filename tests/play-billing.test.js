const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { js } = require("./apoio");

function carregarPlayBilling({ verificar, recuperar, purchases = [] } = {}) {
  const acks = [];
  const contexto = {
    window: {
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: {
          NativePurchases: {
            purchaseProduct: async () => ({
              purchaseToken: "tok-1",
              transactionId: "tok-1",
              orderId: "GPA.1",
            }),
            acknowledgePurchase: async ({ purchaseToken }) => {
              acks.push(purchaseToken);
            },
            restorePurchases: async () => {},
            getPurchases: async () => ({ purchases }),
          },
        },
      },
    },
    isAppNativo: () => true,
    getToken: () => "jwt",
    mostrarTela() {},
    PlanoApp: { sincronizar: async () => {} },
    PeladaAPI: {
      verificarCompraPlay: verificar || (async () => ({ proAtivo: true })),
      recuperarCompraPlay: recuperar || (async () => ({ proAtivo: false, pendente: false })),
    },
  };
  vm.createContext(contexto);
  vm.runInContext(js("play-billing.js"), contexto);
  return { PlayBillingApp: vm.runInContext("PlayBillingApp", contexto), acks, contexto };
}

describe("Play Billing", () => {
  it("ativa o Pro e reconhece a compra quando o pagamento passa", async () => {
    const { PlayBillingApp, acks } = carregarPlayBilling();
    await PlayBillingApp.comprar("mensal");
    assert.deepEqual(acks, ["tok-1"]);
  });

  it("não ativa o Pro e reconhece a compra recusada para liberar nova tentativa", async () => {
    const { PlayBillingApp, acks } = carregarPlayBilling({
      verificar: async () => {
        const err = new Error("Assinatura Play não está ativa (SUBSCRIPTION_STATE_EXPIRED)");
        err.status = 402;
        throw err;
      },
      recuperar: async () => ({ proAtivo: false, pendente: false, liberadoParaNovaCompra: true }),
    });
    await assert.rejects(() => PlayBillingApp.comprar("mensal"), /já pode tentar de novo/);
    assert.deepEqual(acks, ["tok-1"]);
  });

  it("recupera compra presa da Play ao abrir o app", async () => {
    const { PlayBillingApp, acks } = carregarPlayBilling({
      purchases: [
        {
          productIdentifier: "reidapelada_pro",
          purchaseToken: "tok-preso",
          purchaseState: "1",
        },
      ],
      recuperar: async () => ({ proAtivo: false, pendente: false, liberadoParaNovaCompra: true }),
    });
    const n = await PlayBillingApp.recuperarPendentes();
    assert.equal(n, 0);
    assert.deepEqual(acks, ["tok-preso"]);
  });
});
