/**
 * Pelada Oficial Pro — status na conta + paywall na web.
 * No app nativo (Play) não abre checkout (regra da loja).
 */
const PlanoApp = (() => {
  function assinatura() {
    return getUsuario()?.assinatura || {};
  }

  function temPro() {
    return !!assinatura().proAtivo;
  }

  function pintar() {
    const a = assinatura();
    const pro = !!a.proAtivo;
    document.getElementById("selo-pro")?.classList.toggle("oculto", !pro);
    document.querySelector(".topo")?.classList.toggle("topo-com-pro", pro);
    document.body.classList.toggle("plano-gratis", !pro);
    marcarBadgesPro(!pro);

    const status = document.getElementById("cfg-plano-status");
    const nativo = typeof isAppNativo === "function" && isAppNativo();
    document.querySelectorAll("[data-checkout-web]").forEach((el) => {
      el.classList.toggle("oculto", nativo || !!a.cortesia);
    });
    document.querySelectorAll("[data-checkout-play]").forEach((el) => {
      el.classList.toggle("oculto", !nativo || !!a.cortesia);
    });
    document.getElementById("plano-aviso-android")?.classList.toggle("oculto", !nativo);
    document.getElementById("plano-aviso-cortesia")?.classList.toggle("oculto", !a.cortesia);
    const trialTitulo = document.getElementById("plano-trial-titulo");
    const trialTxt = document.getElementById("plano-trial-txt");
    const trialSelo = document.querySelector("#plano-trial .plano-trial-selo");
    if (trialSelo) trialSelo.textContent = nativo ? "7 dias grátis" : "Pro na compra";
    if (trialTitulo && trialTxt) {
      if (nativo) {
        trialTitulo.textContent = "7 dias grátis na Google Play";
        trialTxt.textContent = "Assine e teste o Pro sem pagar agora. A Play só cobra depois do teste — cancele quando quiser.";
      } else {
        trialTitulo.textContent = "O Pro começa quando você assina";
        trialTxt.textContent = "Entrar na conta não libera o Pro. Assine para usar o kit completo.";
      }
    }

    if (!status) return;
    if (a.proAtivo) {
      if (a.cortesia) {
        status.textContent = "Pelada Oficial Pro ativo nesta conta (desenvolvimento, sem cobrança).";
      } else {
        const tipo = a.trial ? "Teste Pro" : "Pelada Oficial Pro";
        const ate = a.expiraEmTexto ? ` até ${a.expiraEmTexto}` : "";
        status.textContent = `${tipo} ativo${ate}.`;
      }
    } else {
        status.textContent = "Plano grátis — até 3 times, sorteio, placar, gol e ver a súmula.";
    }
  }

  /** Selo dourado PRO no canto dos botões bloqueados (só no plano grátis). */
  function marcarBadgesPro(mostrar) {
    document.querySelectorAll("[data-pro-feature]").forEach((el) => {
      el.classList.toggle("btn-pro-lock", !!mostrar);
      let badge = el.querySelector(":scope > .btn-pro-tag");
      if (!mostrar) {
        badge?.remove();
        return;
      }
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "btn-pro-tag";
        badge.setAttribute("aria-hidden", "true");
        badge.textContent = "PRO";
        el.prepend(badge);
      }
    });
  }

  function abrir(origem) {
    if (typeof estado !== "undefined") {
      estado.telaAntesPlanos = origem || "tela-configuracoes";
    }
    pintar();
    mostrarTela("tela-planos");
  }

  function escaparHtml(texto) {
    return String(texto || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function mostrarPaywallPro(mensagem) {
    const a = assinatura();
    if (a.cortesia) {
      toast("Sua conta já tem o Pelada Oficial Pro liberado.");
      return;
    }

    const nativo = typeof isAppNativo === "function" && isAppNativo();
    const msg = mensagem || "Esse recurso faz parte do Pelada Oficial Pro.";
    const trialFaixa = `<div class="paywall-trial" role="status">
             <p class="paywall-trial-selo">${nativo ? "7 dias grátis" : "Pro na compra"}</p>
             <p class="paywall-trial-titulo">${nativo ? "Teste na Play sem pagar agora" : "O Pro começa quando você assina"}</p>
             <p class="paywall-trial-txt">${nativo
               ? "Ao assinar, a Google Play libera 7 dias. Só cobra se continuar depois do teste."
               : "Entrar na conta não libera o Pro. Assine para usar o kit completo."}</p>
           </div>`;
    const ancora =
      `<p class="paywall-ancora">Menos de <strong>R$ 2 por jogador</strong> no mês · rachado no grupo</p>`;
    const lista = `<ul class="paywall-lista">
             <li>Até 4 times no sorteio</li>
             <li>Cartões amarelo e vermelho</li>
             <li>Desempate nos pênaltis</li>
             <li>PDF da súmula com fotos</li>
             <li>Foto personalizada para stories</li>
             <li>Relatório do mês (artilheiro, cartões, luva…)</li>
           </ul>`;
    const corpo = nativo
      ? `<div class="paywall">
           <p class="paywall-selo">Pelada Oficial Pro</p>
           <p class="paywall-lead">Assine pela Google Play</p>
           ${trialFaixa}
           <p class="paywall-msg">${escaparHtml(msg)}</p>
           ${ancora}
           ${lista}
           <div class="paywall-ofertas">
             <article class="paywall-oferta paywall-oferta-destaque">
               <p class="paywall-tag">Mais vantajoso</p>
               <p class="paywall-trial-chip">7 dias grátis</p>
               <strong>Anual</strong>
               <p class="paywall-preco">R$ 24,99<span>/mês</span></p>
               <p class="paywall-equiv">Esse valor por mês é no pagamento anual</p>
               <button type="button" class="btn btn-principal" id="paywall-btn-play-anual">Começar 7 dias grátis</button>
             </article>
             <article class="paywall-oferta">
               <p class="paywall-trial-chip">7 dias grátis</p>
               <strong>Mensal</strong>
               <p class="paywall-preco">R$ 39,90<span>/mês</span></p>
               <button type="button" class="btn btn-principal" id="paywall-btn-play-mensal">Começar 7 dias grátis</button>
             </article>
           </div>
           <button type="button" class="btn btn-secundario" id="paywall-btn-play-restaurar">Restaurar compras</button>
           <p class="dica">Pagamento pela Google Play · cancele antes do fim do teste e não cobra.</p>
         </div>`
      : `<div class="paywall">
           <p class="paywall-selo">Pelada Oficial Pro</p>
           <p class="paywall-lead">Upgrade do organizador</p>
           ${trialFaixa}
           <p class="paywall-msg">${escaparHtml(msg)}</p>
           ${ancora}
           ${lista}
           <div class="paywall-ofertas">
             <article class="paywall-oferta paywall-oferta-destaque">
               <p class="paywall-tag">Mais vantajoso</p>
               <p class="paywall-trial-chip">Pagamento anual</p>
               <strong>Anual</strong>
               <p class="paywall-preco">R$ 24,99<span>/mês</span></p>
               <p class="paywall-equiv">Esse valor por mês é no pagamento anual</p>
               <button type="button" class="btn btn-principal" id="paywall-btn-anual">Assinar anual</button>
             </article>
             <article class="paywall-oferta">
               <p class="paywall-trial-chip">Pagamento mensal</p>
               <strong>Mensal</strong>
               <p class="paywall-preco">R$ 39,90<span>/mês</span></p>
               <button type="button" class="btn btn-principal" id="paywall-btn-mensal-cartao">Começar no cartão</button>
               <button type="button" class="btn btn-secundario paywall-btn-pix" id="paywall-btn-mensal-pix">Pix</button>
             </article>
           </div>
           <button type="button" class="btn btn-secundario paywall-ver-planos" id="paywall-ver-planos">Ver todos os planos</button>
         </div>`;

    if (typeof abrirModal !== "function") {
      abrir(document.querySelector(".tela.ativa")?.id || "tela-inicio");
      toast(msg);
      return;
    }

    abrirModal("Upgrade para Pro", corpo);
    document.getElementById("modal")?.classList.add("modal-paywall");
    document.getElementById("paywall-btn-anual")?.addEventListener("click", () => {
      if (typeof fecharModal === "function") fecharModal();
      assinar("pro_anual");
    });
    document.getElementById("paywall-btn-mensal-cartao")?.addEventListener("click", () => {
      if (typeof fecharModal === "function") fecharModal();
      assinar("pro_mensal_recorrente");
    });
    document.getElementById("paywall-btn-mensal-pix")?.addEventListener("click", () => {
      if (typeof fecharModal === "function") fecharModal();
      assinar("pro_mensal");
    });
    document.getElementById("paywall-ver-planos")?.addEventListener("click", () => {
      if (typeof fecharModal === "function") fecharModal();
      abrir(document.querySelector(".tela.ativa")?.id || "tela-inicio");
    });
    document.getElementById("paywall-btn-play-mensal")?.addEventListener("click", () => {
      if (typeof fecharModal === "function") fecharModal();
      assinarPlay("mensal");
    });
    document.getElementById("paywall-btn-play-anual")?.addEventListener("click", () => {
      if (typeof fecharModal === "function") fecharModal();
      assinarPlay("anual");
    });
    document.getElementById("paywall-btn-play-restaurar")?.addEventListener("click", () => {
      if (typeof fecharModal === "function") fecharModal();
      restaurarPlay();
    });
  }

  async function assinarPlay(planKey) {
    if (typeof PlayBillingApp === "undefined" || !PlayBillingApp.disponivel()) {
      toast("Compras na Play indisponíveis neste aparelho");
      return;
    }
    try {
      await comLoading(() => PlayBillingApp.comprar(planKey), "Abrindo Google Play...");
      toast("Pro ativado nesta conta");
      mostrarPagamentoOk();
    } catch (err) {
      const msg = err?.message || String(err || "");
      if (/cancel|User cancelled|canceled/i.test(msg)) {
        toast("Compra cancelada");
        return;
      }
      toast(msg || "Não deu para concluir a compra");
    }
  }

  async function restaurarPlay() {
    if (typeof PlayBillingApp === "undefined" || !PlayBillingApp.disponivel()) {
      toast("Compras na Play indisponíveis neste aparelho");
      return;
    }
    try {
      await comLoading(() => PlayBillingApp.restaurar(), "Restaurando compras...");
      toast("Compras restauradas");
      pintar();
    } catch (err) {
      toast(err?.message || "Não foi possível restaurar");
    }
  }

  function exigirPro(mensagem) {
    if (temPro()) return true;
    mostrarPaywallPro(mensagem);
    return false;
  }

  /** Ao escolher 4 ou 5 times sem Pro: abre o modal e volta o select para 3. */
  function protegerSelectQtdTimes(selectEl) {
    if (!selectEl) return;
    selectEl.addEventListener("change", () => {
      const n = Number(selectEl.value) || 2;
      if (n <= 3) return;
      if (temPro()) return;
      selectEl.value = "3";
      mostrarPaywallPro("Esse recurso faz parte do Pelada Oficial Pro.");
    });
  }

  async function sincronizar() {
    if (typeof getToken !== "function" || !getToken()) return;
    try {
      const me = await PeladaAPI.me();
      const atual = getUsuario() || {};
      salvarSessao(getToken(), {
        ...atual,
        id: me.id || atual.id,
        nome: me.nome || atual.nome,
        email: me.email || atual.email,
        temSenha: me.temSenha,
        emailsSemanais: me.emailsSemanais,
        assinatura: me.assinatura || atual.assinatura,
      });
      if (typeof PlayBillingApp !== "undefined" && PlayBillingApp.disponivel()) {
        try {
          await PlayBillingApp.recuperarPendentes();
          const me2 = await PeladaAPI.me();
          const atual2 = getUsuario() || {};
          salvarSessao(getToken(), {
            ...atual2,
            assinatura: me2.assinatura || atual2.assinatura,
          });
        } catch (_) {
          /* Play pode estar indisponível no boot */
        }
      }
      pintar();
    } catch (_) {
      pintar();
    }
  }

  async function assinar(planoId) {
    if (typeof isAppNativo === "function" && isAppNativo()) {
      if (planoId === "pro_anual") return assinarPlay("anual");
      return assinarPlay("mensal");
    }
    if (!getToken()) {
      mostrarTela("tela-auth");
      toast("Entre na conta para assinar");
      return;
    }
    try {
      await comLoading(async () => {
        const r = await PeladaAPI.checkoutAssinatura(planoId);
        if (!r?.initPoint) throw new Error("Não veio o link de pagamento");
        window.location.href = r.initPoint;
      }, "Abrindo pagamento...");
    } catch (err) {
      toast(err.message || "Não deu para abrir o pagamento");
    }
  }

  let retornoPagamentoPendente = null;

  function limparParamsPagamentoUrl() {
    const url = new URL(location.href);
    [
      "pago",
      "status",
      "payment_id",
      "collection_id",
      "collection_status",
      "external_reference",
      "merchant_order_id",
      "preference_id",
      "preapproval_id",
      "site_id",
      "processing_mode",
      "merchant_account_id",
    ].forEach((k) => url.searchParams.delete(k));
    history.replaceState({}, "", url.pathname + url.search + url.hash);
  }

  function pintarTelaPagamentoOk() {
    const a = assinatura();
    const lead = document.getElementById("pago-ok-lead");
    if (!lead) return;
    if (a.proAtivo && a.expiraEmTexto) {
      lead.textContent = `Pelada Oficial Pro ativo até ${a.expiraEmTexto}. Aproveite até 4 times, cartões, pênaltis, PDF, stories com foto e relatório.`;
    } else if (a.proAtivo) {
      lead.textContent = "Sua conta já está com o Pelada Oficial Pro ativo. Aproveite os recursos do organizador.";
    } else {
      lead.textContent =
        "Recebemos o pagamento. Em instantes o Pro libera nesta conta — se ainda não aparecer, entre de novo.";
    }
  }

  function mostrarPagamentoOk() {
    pintar();
    pintarTelaPagamentoOk();
    mostrarTela("tela-pagamento-ok");
  }

  function mostrarPagamentoFalhou() {
    mostrarTela("tela-pagamento-falhou");
  }

  function temRetornoPagamento() {
    return retornoPagamentoPendente === "ok" || retornoPagamentoPendente === "falhou";
  }

  async function aplicarRetornoPagamento() {
    const pago = retornoPagamentoPendente;
    retornoPagamentoPendente = null;
    if (pago === "ok") {
      try {
        await sincronizar();
      } catch (_) {
        /* tela de sucesso mesmo assim */
      }
      mostrarPagamentoOk();
      return true;
    }
    if (pago === "falhou") {
      mostrarPagamentoFalhou();
      return true;
    }
    return false;
  }

  function tratarRetornoUrl() {
    const q = new URLSearchParams(location.search);
    const pago = q.get("pago");
    if (!pago) return;
    limparParamsPagamentoUrl();
    if (pago === "ok" || pago === "falhou") {
      retornoPagamentoPendente = pago;
    }
  }

  function init() {
    tratarRetornoUrl();
    document.getElementById("btn-voltar-planos")?.addEventListener("click", () => {
      mostrarTela(estado.telaAntesPlanos || "tela-configuracoes");
    });
    document.getElementById("btn-abrir-planos")?.addEventListener("click", () => abrir("tela-configuracoes"));
    document.getElementById("btn-plano-mensal-cartao")?.addEventListener("click", () => assinar("pro_mensal_recorrente"));
    document.getElementById("btn-plano-mensal-pix")?.addEventListener("click", () => assinar("pro_mensal"));
    document.getElementById("btn-plano-anual")?.addEventListener("click", () => assinar("pro_anual"));
    document.getElementById("btn-plano-play-mensal")?.addEventListener("click", () => assinarPlay("mensal"));
    document.getElementById("btn-plano-play-anual")?.addEventListener("click", () => assinarPlay("anual"));
    document.getElementById("btn-plano-play-restaurar")?.addEventListener("click", () => restaurarPlay());
    document.getElementById("btn-pago-ok-continuar")?.addEventListener("click", () => {
      if (typeof entrarNaHome === "function") entrarNaHome();
      else mostrarTela("tela-inicio");
    });
    document.getElementById("btn-pago-falhou-planos")?.addEventListener("click", () => abrir("tela-inicio"));
    document.getElementById("btn-pago-falhou-inicio")?.addEventListener("click", () => {
      if (typeof entrarNaHome === "function") entrarNaHome();
      else mostrarTela("tela-inicio");
    });
    protegerSelectQtdTimes(document.getElementById("qtd-times"));
    protegerSelectQtdTimes(document.getElementById("cfg-qtd-times"));
    pintar();
  }

  return {
    temPro,
    exigirPro,
    mostrarPaywallPro,
    pintar,
    abrir,
    sincronizar,
    temRetornoPagamento,
    aplicarRetornoPagamento,
    init,
  };
})();
