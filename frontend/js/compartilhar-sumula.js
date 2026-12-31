/**
 * Publica o link da súmula e monta o WhatsApp assistido.
 * O envio só acontece quando a pessoa toca no botão e escolhe o contato.
 */
const CompartilharSumula = (() => {
  const CHAVE = "pelada_sumula_publica";
  const APP_PLAY = "https://play.google.com/store/apps/details?id=com.rkds.reidapelada";
  const APP_SCHEME = "reidapelada";
  const TOKEN_RE = /^[A-Za-z0-9_-]{16,32}$/;
  const PAGINA_PUBLICA = "https://eukevytosdev.github.io/pelada-oficial";

  function chaveLocal(peladaId, usuarioId) {
    const uid = usuarioId != null ? String(usuarioId) : "anon";
    return `${CHAVE}_u_${uid}_${peladaId}`;
  }

  function lerPublicacao(peladaId, storage = localStorage, usuarioId) {
    if (peladaId == null || peladaId === "") return null;
    try {
      const raw = storage.getItem(chaveLocal(peladaId, usuarioId));
      if (!raw) return null;
      const lido = JSON.parse(raw);
      return lido && lido.tokenPublico ? lido : null;
    } catch (_) {
      return null;
    }
  }

  function gravarPublicacao(peladaId, dados, storage = localStorage, usuarioId) {
    storage.setItem(chaveLocal(peladaId, usuarioId), JSON.stringify(dados));
    return dados;
  }

  function limparPublicacao(peladaId, storage = localStorage, usuarioId) {
    storage.removeItem(chaveLocal(peladaId, usuarioId));
  }

  function appNativo() {
    try {
      const cap = typeof window !== "undefined" ? window.Capacitor : null;
      return !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
    } catch (_) {
      return false;
    }
  }

  function hostLocal(host) {
    return host === "localhost" || host === "127.0.0.1";
  }

  function portaDaOrigem(base) {
    const direta = String(base.port || "");
    if (direta) return direta;
    const origin = String(base.origin || "");
    const m = origin.match(/:(\d+)$/);
    return m ? m[1] : "";
  }

  function desenvolvimentoLocal(base) {
    if (!hostLocal(String(base.hostname || ""))) return false;
    const porta = portaDaOrigem(base);
    return porta !== "" && porta !== "80" && porta !== "443";
  }

  function origemDoAplicativo(base) {
    if (appNativo()) return true;
    const protocol = String(base.protocol || "");
    const origin = String(base.origin || "");
    if (/^(capacitor|ionic):/.test(protocol) || /^(capacitor|ionic):/.test(origin)) return true;
    // No Android o Capacitor abre o app em https://localhost, sem porta de desenvolvimento.
    return hostLocal(String(base.hostname || "")) && !!origin && !desenvolvimentoLocal(base);
  }

  function urlPublica(token) {
    return `${PAGINA_PUBLICA}/sumula.html?token=${encodeURIComponent(token)}`;
  }

  function urlLeitura(token, origem) {
    if (!token) return "";
    const base = origem || (typeof location !== "undefined" ? location : {});
    if (origemDoAplicativo(base)) return urlPublica(token);
    const host = String(base.hostname || "");
    const origin = String(base.origin || "");
    const path = String(base.pathname || "/");
    const pasta = path.endsWith("/") ? path : path.replace(/[^/]+$/, "");
    if (origin && (!hostLocal(host) || desenvolvimentoLocal(base))) {
      return `${origin}${pasta}sumula.html?token=${encodeURIComponent(token)}`;
    }
    if (hostLocal(host)) {
      return `http://${host}:5599/sumula.html?token=${encodeURIComponent(token)}`;
    }
    return urlPublica(token);
  }

  function urlDaPublicacao(pub, origem) {
    return urlLeitura(pub && pub.tokenPublico, origem);
  }

  function nomePremio(premio) {
    return String(premio?.nome || "").trim();
  }

  function luva(premios) {
    return premios?.goleiroCampeaoPenaltis?.nome ? premios.goleiroCampeaoPenaltis : premios?.luvaDeOuro;
  }

  function destaquesDoResumo(resumo) {
    const p = resumo?.premios || {};
    return [
      { id: "campeao", titulo: "Time Campeão", nome: nomePremio(p.campeao) },
      { id: "artilheiro", titulo: "Artilheiro", nome: nomePremio(p.artilheiro || p.bolaDeOuro) },
      { id: "garcom", titulo: "Garçom", nome: nomePremio(p.garcom) },
      { id: "goleiro", titulo: "Melhor Goleiro", nome: nomePremio(luva(p)) },
    ].filter((d) => d.nome);
  }

  function tokenDoDeepLink(url) {
    const bruto = String(url || "").trim();
    if (!bruto) return "";
    try {
      const u = new URL(bruto, `${PAGINA_PUBLICA}/`);
      const query = String(u.searchParams.get("token") || u.searchParams.get("sumula") || "").trim();
      if (TOKEN_RE.test(query)) return query;
      const hash = String(u.hash || "");
      const doHash = hash.match(/#\/sumula\/([A-Za-z0-9_-]{16,32})/);
      if (doHash) return doHash[1];
      if (u.protocol === `${APP_SCHEME}:`) {
        const partes = [u.hostname, ...String(u.pathname || "").split("/")].filter(Boolean);
        const token = partes[0] === "sumula" ? partes[1] : partes[0];
        if (TOKEN_RE.test(String(token || ""))) return token;
      }
      const path = String(u.pathname || "");
      const noPath = path.match(/\/sumula\/([A-Za-z0-9_-]{16,32})/);
      if (noPath) return noPath[1];
    } catch (_) {
      const m = bruto.match(/([A-Za-z0-9_-]{16,32})/);
      return m && TOKEN_RE.test(m[1]) ? m[1] : "";
    }
    return "";
  }

  function urlApp(token) {
    return TOKEN_RE.test(String(token || "")) ? `${APP_SCHEME}://sumula/${token}` : "";
  }

  function urlFallbackWeb(token, origem) {
    return urlLeitura(token, origem);
  }

  function abrirDeepLink(url, loc = typeof location !== "undefined" ? location : null) {
    const token = tokenDoDeepLink(url);
    if (!token || !loc) return false;
    const destino = `sumula.html?token=${encodeURIComponent(token)}`;
    if (typeof loc.replace === "function") loc.replace(destino);
    else loc.href = destino;
    return true;
  }

  function ligarDeepLink(capApp = typeof window !== "undefined" ? window.Capacitor?.Plugins?.App : null) {
    if (!capApp) return false;
    const tratar = (url) => abrirDeepLink(url);
    if (typeof capApp.addListener === "function") {
      capApp.addListener("appUrlOpen", (ev) => tratar(ev?.url || ev));
    }
    if (typeof capApp.getLaunchUrl === "function") {
      Promise.resolve(capApp.getLaunchUrl())
        .then((r) => tratar(r?.url || r))
        .catch(() => {});
    }
    return true;
  }

  function emojiDestaque(id) {
    if (id === "campeao") return "👑";
    if (id === "artilheiro") return "⚽";
    if (id === "garcom") return "🎯";
    if (id === "goleiro") return "🧤";
    return "🏆";
  }

  function rotuloDestaque(item) {
    return item?.id === "campeao" ? "Campeão" : item?.titulo || "Destaque";
  }

  function mensagemGeral(resumo, url, token) {
    const nome = String(resumo?.pelada?.nome || "Pelada").trim() || "Pelada";
    const linhas = [`🏆 ${nome} — Pelada Oficial`, ""];
    destaquesDoResumo(resumo).forEach((d) => {
      linhas.push(`${emojiDestaque(d.id)} ${rotuloDestaque(d)}: ${d.nome}`);
    });
    linhas.push("", "Veja a súmula e faça seu Story:");
    if (url) linhas.push(url);
    const app = urlApp(token || tokenDoDeepLink(url));
    if (app) linhas.push("", `Já tem o app? ${app}`);
    linhas.push(`Não tem? ${APP_PLAY}`);
    return linhas.join("\n");
  }

  function mensagemCurta(resumo, url) {
    const nome = String(resumo?.pelada?.nome || "Pelada").trim() || "Pelada";
    const linhas = [`⚽ ${nome} saiu no Pelada Oficial!`, "Confira o placar e monte seu Story:"];
    if (url) linhas.push(url);
    linhas.push("", `App Android: ${APP_PLAY}`);
    return linhas.join("\n");
  }

  function mensagemDestaque(resumo, destaqueId, url, token) {
    const nomePelada = String(resumo?.pelada?.nome || "Pelada").trim() || "Pelada";
    const item = destaquesDoResumo(resumo).find((d) => d.id === destaqueId);
    if (!item) return mensagemGeral(resumo, url, token);
    const atalho = url ? `${url}${url.includes("#") ? "" : `#${item.id}`}` : "";
    const linhas = [
      `${emojiDestaque(item.id)} ${item.nome} levou ${rotuloDestaque(item)} na ${nomePelada}!`,
      "Coloque sua foto e poste o Story:",
    ];
    if (atalho) linhas.push(atalho);
    linhas.push("", `App no Google Play: ${APP_PLAY}`);
    return linhas.join("\n");
  }

  function linkWaMe(texto) {
    return `https://wa.me/?text=${encodeURIComponent(String(texto || ""))}`;
  }

  async function publicar(peladaId, api = typeof PeladaAPI !== "undefined" ? PeladaAPI : null) {
    if (!api || typeof api.publicarSumulaPublica !== "function") {
      throw new Error("Não foi possível publicar a súmula agora");
    }
    return api.publicarSumulaPublica(peladaId);
  }

  async function revogar(peladaId, api = typeof PeladaAPI !== "undefined" ? PeladaAPI : null) {
    if (!api || typeof api.revogarSumulaPublica !== "function") {
      throw new Error("Não foi possível revogar o link agora");
    }
    return api.revogarSumulaPublica(peladaId);
  }

  function usuarioId() {
    try {
      return typeof getUsuario === "function" ? getUsuario()?.id : null;
    } catch (_) {
      return null;
    }
  }

  function pintar() {
    const box = document.getElementById("box-sumula-publica");
    if (!box) return;
    const manual = typeof estado !== "undefined" && estado.sumulaManual;
    const peladaId = typeof estado !== "undefined" ? estado.peladaId : null;
    box.classList.toggle("oculto", !!manual || !peladaId);
    if (manual || !peladaId) return;

    const pub = lerPublicacao(peladaId, localStorage, usuarioId());
    const status = document.getElementById("sumula-publica-status");
    const btnPub = document.getElementById("btn-publicar-sumula");
    const acoes = document.getElementById("sumula-publica-acoes");
    if (btnPub) btnPub.textContent = pub ? "Atualizar link da súmula" : "Publicar link da súmula";
    if (status) {
      status.textContent = pub
        ? "Link público ativo. Quem receber vê só a súmula, sem login."
        : "Publique para gerar o link de leitura.";
    }
    acoes?.classList.toggle("oculto", !pub);
    const lista = document.getElementById("wa-destaques");
    if (lista && pub) {
      const resumo = typeof estado !== "undefined" ? estado.resumoAtual : null;
      lista.innerHTML = destaquesDoResumo(resumo)
        .map(
          (d) =>
            `<button type="button" class="btn btn-secundario" data-wa-destaque="${d.id}">WhatsApp · ${d.titulo}</button>`
        )
        .join("");
    }
  }

  function abrirWhatsApp(texto) {
    const href = linkWaMe(texto);
    window.open(href, "_blank", "noopener");
  }

  async function aoPublicar() {
    const peladaId = typeof estado !== "undefined" ? estado.peladaId : null;
    if (!peladaId) {
      if (typeof toast === "function") toast("Espere a súmula chegar na conta para publicar o link");
      return;
    }
    try {
      const r = await publicar(peladaId);
      const url = urlLeitura(r.tokenPublico, location);
      gravarPublicacao(peladaId, { tokenPublico: r.tokenPublico, urlLeitura: url, status: r.status }, localStorage, usuarioId());
      pintar();
      if (typeof toast === "function") toast(r.status === "ATUALIZADA" ? "Link da súmula atualizado" : "Link da súmula publicado");
    } catch (err) {
      if (typeof toast === "function") toast(err.message || "Não foi possível publicar a súmula");
    }
  }

  async function aoRevogar() {
    const peladaId = typeof estado !== "undefined" ? estado.peladaId : null;
    if (!peladaId) return;
    try {
      await revogar(peladaId);
      limparPublicacao(peladaId, localStorage, usuarioId());
      pintar();
      if (typeof toast === "function") toast("Link da súmula revogado");
    } catch (err) {
      if (typeof toast === "function") toast(err.message || "Não foi possível revogar o link");
    }
  }

  function ligar() {
    ligarDeepLink();
    document.getElementById("btn-publicar-sumula")?.addEventListener("click", () => {
      aoPublicar();
    });
    document.getElementById("btn-revogar-sumula")?.addEventListener("click", () => {
      aoRevogar();
    });
    document.getElementById("btn-wa-sumula")?.addEventListener("click", () => {
      const peladaId = typeof estado !== "undefined" ? estado.peladaId : null;
      const pub = lerPublicacao(peladaId, localStorage, usuarioId());
      if (!pub) return;
      const url = urlDaPublicacao(pub, location);
      abrirWhatsApp(mensagemGeral(estado.resumoAtual, url, pub.tokenPublico));
    });
    document.getElementById("btn-wa-sumula-curta")?.addEventListener("click", () => {
      const peladaId = typeof estado !== "undefined" ? estado.peladaId : null;
      const pub = lerPublicacao(peladaId, localStorage, usuarioId());
      if (!pub) return;
      const url = urlDaPublicacao(pub, location);
      abrirWhatsApp(mensagemCurta(estado.resumoAtual, url));
    });
    document.getElementById("wa-destaques")?.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-wa-destaque]");
      if (!btn) return;
      const peladaId = typeof estado !== "undefined" ? estado.peladaId : null;
      const pub = lerPublicacao(peladaId, localStorage, usuarioId());
      if (!pub) return;
      const url = urlDaPublicacao(pub, location);
      abrirWhatsApp(mensagemDestaque(estado.resumoAtual, btn.getAttribute("data-wa-destaque"), url, pub.tokenPublico));
    });
  }

  return {
    chaveLocal,
    lerPublicacao,
    gravarPublicacao,
    limparPublicacao,
    urlLeitura,
    urlDaPublicacao,
    urlApp,
    urlFallbackWeb,
    tokenDoDeepLink,
    abrirDeepLink,
    ligarDeepLink,
    destaquesDoResumo,
    mensagemGeral,
    mensagemCurta,
    mensagemDestaque,
    linkWaMe,
    APP_PLAY,
    publicar,
    revogar,
    pintar,
    ligar,
  };
})();

if (typeof document !== "undefined" && document.body) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => CompartilharSumula.ligar());
  else CompartilharSumula.ligar();
}
