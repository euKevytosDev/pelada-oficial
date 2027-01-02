/**
 * Página pública da súmula: só leitura do snapshot sanitizado.
 * Token vem de ?token= ou do hash #/sumula/{token} combinado no Passo 2.
 */
const SumulaPublica = (() => {
  const TOKEN_RE = /^[A-Za-z0-9_-]{16,32}$/;
  const API_PROD = "https://147.15.38.121.sslip.io/api";
  const APP_WEB = "./index.html";
  const APP_PLAY = "https://play.google.com/store/apps/details?id=com.rkds.reidapelada";
  const APP_SCHEME = "reidapelada";
  const BLOQUEIOS = [
    { id: "historico", titulo: "Histórico", texto: "Veja as peladas anteriores e retome o que ainda está aberto." },
    { id: "estatisticas", titulo: "Estatísticas completas", texto: "Artilharia, cartões, assistências e o relatório do mês." },
    { id: "favoritos", titulo: "Favoritos", texto: "Guarde os destaques e volte neles depois da pelada." },
    { id: "gestao", titulo: "Gestão de pelada", texto: "Monte o elenco, sorteie os times e marque o jogo ao vivo." },
  ];
  const MARCA = "PELADA OFICIAL";
  const CTA_BAIXE = "BAIXE O APP";
  const CTA_LOJA = "na Google Play";
  const LARGURA = 1080;
  const ALTURA = 1920;
  let iconeApp = null;
  const CHAVES_PROIBIDAS = new Set([
    "id", "jogadorid", "usuarioid", "usuario", "email", "telefone", "whatsapp",
    "phone", "celular", "senha", "senhahash", "token", "revisao", "revisaoorigem",
    "chaveidempotencia", "googleid", "peladaid",
  ]);
  const CATEGORIAS = [
    { id: "geral", titulo: "Resumo Geral" },
    { id: "artilheiro", titulo: "Artilheiro" },
    { id: "craque", titulo: "Craque" },
    { id: "garcom", titulo: "Garçom" },
    { id: "luva", titulo: "Luva de Ouro" },
    { id: "campeao", titulo: "Campeão" },
  ];

  function apiBase(hostname) {
    const host = hostname || (typeof location !== "undefined" ? location.hostname : "");
    if (typeof localStorage !== "undefined") {
      const salvo = localStorage.getItem("pelada_api");
      if (salvo) return salvo;
    }
    if (["localhost", "127.0.0.1"].includes(host)) return "http://localhost:8080/api";
    return API_PROD;
  }

  function tokenDaLocalizacao(loc) {
    const alvo = loc || (typeof location !== "undefined" ? location : {});
    const busca = String(alvo.search || "");
    const hash = String(alvo.hash || "");
    const query = new URLSearchParams(busca.startsWith("?") ? busca.slice(1) : busca);
    const doQuery = String(query.get("token") || "").trim();
    if (TOKEN_RE.test(doQuery)) return doQuery;
    const m = hash.match(/#\/sumula\/([A-Za-z0-9_-]{16,32})/);
    return m ? m[1] : "";
  }

  function mensagemErro(status) {
    if (Number(status) === 410) {
      return {
        titulo: "Este link não está mais disponível",
        texto: "A súmula saiu do ar. Peça um link novo ao organizador.",
      };
    }
    return {
      titulo: "Súmula não encontrada",
      texto: "Confira o link ou peça ao organizador para publicar de novo.",
    };
  }

  function chaveProibida(chave) {
    return CHAVES_PROIBIDAS.has(String(chave || "").replace(/_/g, "").toLowerCase());
  }

  function limpar(valor) {
    if (valor == null) return valor;
    if (Array.isArray(valor)) return valor.map(limpar);
    if (typeof valor === "object") {
      const saida = {};
      Object.keys(valor).forEach((k) => {
        if (chaveProibida(k)) return;
        saida[k] = limpar(valor[k]);
      });
      return saida;
    }
    if (typeof valor === "string") {
      return valor
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[oculto]")
        .replace(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9\s*)?\d{4}[-\s]?\d{4}/g, "[oculto]");
    }
    return valor;
  }

  function parseSnapshot(bruto) {
    const origem = typeof bruto === "string" ? JSON.parse(bruto) : bruto || {};
    const limpo = limpar(origem);
    const pelada = limpo.pelada && typeof limpo.pelada === "object" ? limpo.pelada : {};
    return {
      versao: Number(limpo.versao) || 1,
      pelada: {
        nome: String(pelada.nome || "Pelada").trim() || "Pelada",
        status: String(pelada.status || "").trim(),
        criadaEm: pelada.criadaEm || null,
        encerradaEm: pelada.encerradaEm || null,
        quantidadeTimes: pelada.quantidadeTimes || null,
      },
      organizador: String(limpo.organizador || pelada.organizador || "").trim(),
      classificacao: Array.isArray(limpo.classificacao) ? limpo.classificacao : [],
      times: Array.isArray(limpo.times) ? limpo.times : [],
      partidas: Array.isArray(limpo.partidas) ? limpo.partidas : [],
      artilharia: Array.isArray(limpo.artilharia) ? limpo.artilharia : [],
      golsSofridos: Array.isArray(limpo.golsSofridos) ? limpo.golsSofridos : [],
      premios: limpo.premios && typeof limpo.premios === "object" ? limpo.premios : {},
      observacoes: Array.isArray(limpo.observacoes) ? limpo.observacoes : [],
      penaltis: limpo.penaltis || null,
      pdf: limpo.pdf && typeof limpo.pdf === "object" ? limpo.pdf : {},
    };
  }

  function escapar(texto) {
    return String(texto ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function dataBr(iso) {
    if (!iso) return "";
    const s = String(iso);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s.slice(0, 10);
  }

  function nomePremio(premio) {
    return String(premio?.nome || "").trim();
  }

  function detalhePremio(premio) {
    return String(premio?.detalhe || "").trim();
  }

  function luva(premios) {
    return premios?.goleiroCampeaoPenaltis?.nome ? premios.goleiroCampeaoPenaltis : premios?.luvaDeOuro;
  }

  function pdfDisponivel(snap) {
    const pdf = snap?.pdf || {};
    return !!(pdf.url || pdf.temFotos || (pdf.paginas != null && Number(pdf.paginas) > 0));
  }

  function iniciais(nome) {
    const partes = String(nome || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!partes.length) return "RP";
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
  }

  function premioDaCategoria(snap, id) {
    const p = snap?.premios || {};
    if (id === "artilheiro") return p.artilheiro || p.bolaDeOuro || null;
    if (id === "craque") return p.craque || null;
    if (id === "garcom") return p.garcom || null;
    if (id === "luva") return luva(p);
    if (id === "campeao") return p.campeao || null;
    return null;
  }

  function categoriasDisponiveis(snap) {
    return CATEGORIAS.filter((c) => {
      if (c.id === "geral") return true;
      return !!nomePremio(premioDaCategoria(snap, c.id));
    }).map((c) => ({
      ...c,
      nome: c.id === "geral" ? snap?.pelada?.nome || "Pelada" : nomePremio(premioDaCategoria(snap, c.id)),
      detalhe: c.id === "geral" ? "" : detalhePremio(premioDaCategoria(snap, c.id)),
    }));
  }

  function htmlErro(status) {
    const m = mensagemErro(status);
    return `
      <section class="sp-estado" role="alert">
        <p class="sp-kicker">Súmula pública</p>
        <h2>${escapar(m.titulo)}</h2>
        <p>${escapar(m.texto)}</p>
        <a class="sp-cta" href="${APP_WEB}">Abrir o Pelada Oficial</a>
      </section>`;
  }

  function htmlPlacar(snap) {
    const linhas = snap.classificacao || [];
    if (!linhas.length) return `<p class="sp-vazio">Sem classificação nesta súmula.</p>`;
    return `
      <div class="sp-tabela-wrap">
        <table class="sp-tabela">
          <thead><tr><th>#</th><th>Time</th><th>P</th><th>J</th><th>SG</th></tr></thead>
          <tbody>
            ${linhas
              .map(
                (t, i) => `<tr class="${i === 0 ? "lider" : ""}">
                  <td>${escapar(t.posicao ?? i + 1)}</td>
                  <td><span class="sp-cor" style="background:${escapar(t.cor || "#1faa6c")}"></span>${escapar(t.nome)}</td>
                  <td>${escapar(t.pontos ?? 0)}</td>
                  <td>${escapar(t.jogos ?? 0)}</td>
                  <td>${escapar(t.saldo ?? 0)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
  }

  function htmlRodadas(snap) {
    const partidas = snap.partidas || [];
    if (!partidas.length) return `<p class="sp-vazio">Nenhuma rodada registrada.</p>`;
    return partidas
      .map((p) => {
        const detalhe = String(p.detalhe || "")
          .split(/\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        return `<article class="sp-rodada">
          <header>
            <span>Rodada ${escapar(p.numero || "")}</span>
            <strong>${escapar(p.timeA)} ${escapar(p.golsA ?? 0)} × ${escapar(p.golsB ?? 0)} ${escapar(p.timeB)}</strong>
          </header>
          ${detalhe.length ? `<ul>${detalhe.map((l) => `<li>${escapar(l)}</li>`).join("")}</ul>` : ""}
        </article>`;
      })
      .join("");
  }

  function htmlDestaques(snap) {
    const itens = [
      ["Campeão", snap.premios?.campeao],
      ["Artilheiro", snap.premios?.artilheiro || snap.premios?.bolaDeOuro],
      ["Craque", snap.premios?.craque],
      ["Garçom", snap.premios?.garcom],
      ["Luva de Ouro", luva(snap.premios)],
    ];
    return `<div class="sp-destaques">${itens
      .map(([titulo, premio]) => {
        const nome = nomePremio(premio) || "—";
        const detalhe = detalhePremio(premio);
        return `<article class="sp-premio">
          <p>${escapar(titulo)}</p>
          <strong>${escapar(nome)}</strong>
          ${detalhe ? `<span>${escapar(detalhe)}</span>` : ""}
        </article>`;
      })
      .join("")}</div>`;
  }

  function htmlBloqueioSuave() {
    return `
      <section class="sp-bloco sp-bloqueio" id="sp-bloqueio">
        <div class="sp-app-cabeca">
          <div class="sp-app-linha">
            <img class="sp-app-icone" src="icone-app.png" width="72" height="72" alt="Ícone do Pelada Oficial" />
            <div>
              <p class="sp-app-selo">Google Play</p>
              <h3>No app fica completo</h3>
              <p class="sp-app-nome">Pelada Oficial</p>
            </div>
          </div>
          <p class="sp-ajuda">A leitura desta súmula e o Story simples continuam livres. Histórico, estatísticas, favoritos e gestão da pelada abrem no Pelada Oficial.</p>
        </div>
        <div class="sp-bloqueios">
          ${BLOQUEIOS.map(
            (b, i) => `<article class="sp-lock" data-bloqueio="${b.id}" style="--i:${i}">
              <p>${escapar(b.titulo)}</p>
              <span>${escapar(b.texto)}</span>
            </article>`
          ).join("")}
        </div>
        <a class="sp-cta sp-cta-play" href="${APP_PLAY}" rel="noopener">
          <img src="icone-app.png" width="28" height="28" alt="" />
          Abrir no Google Play
        </a>
      </section>`;
  }

  function htmlLeitura(snap) {
    const data = dataBr(snap.pelada.encerradaEm || snap.pelada.criadaEm);
    const org = snap.organizador ? `<p class="sp-org">Organizador · ${escapar(snap.organizador)}</p>` : "";
    const pdfBtn = pdfDisponivel(snap)
      ? `<button type="button" class="sp-cta sp-cta-sec" id="sp-pdf">Abrir PDF da súmula</button>`
      : "";
    return `
      <header class="sp-hero">
        <p class="sp-kicker">Súmula pública</p>
        <h2>${escapar(snap.pelada.nome)}</h2>
        ${org}
        ${data ? `<p class="sp-data">${escapar(data)}</p>` : ""}
      </header>
      <section class="sp-bloco">
        <h3>Destaques</h3>
        ${htmlDestaques(snap)}
      </section>
      <section class="sp-bloco">
        <h3>Placar</h3>
        ${htmlPlacar(snap)}
      </section>
      <section class="sp-bloco">
        <h3>Rodadas</h3>
        ${htmlRodadas(snap)}
      </section>
      <section class="sp-bloco" id="sp-estudio">
        <h3>Story 9:16</h3>
        <p class="sp-ajuda">Escolha o destaque, coloque sua foto ou use as iniciais, e salve o PNG. Escreva seu nome para aparecer na foto; os destaques da pelada continuam embaixo.</p>
        <div class="sp-cats" id="sp-cats"></div>
        <label class="sp-nome-campo">Seu nome
          <input type="text" id="sp-nome" maxlength="40" placeholder="Ex.: zagueiro, coloque seu nome" autocomplete="name" />
        </label>
        <label class="sp-foto-btn">Escolher foto<input type="file" id="sp-foto" accept="image/*" hidden /></label>
        <canvas id="sp-canvas" class="sp-canvas" width="${LARGURA}" height="${ALTURA}" aria-label="Prévia do Story"></canvas>
        <button type="button" class="sp-cta" id="sp-exportar">Salvar PNG 9:16</button>
      </section>
      ${htmlBloqueioSuave()}
      <section class="sp-bloco sp-acoes">
        <a class="sp-cta" href="${APP_PLAY}" rel="noopener">Baixar o app Pelada Oficial</a>
        <a class="sp-cta sp-cta-sec" href="${APP_WEB}">Abrir no navegador</a>
        ${pdfBtn}
      </section>
      <p class="sp-marca">${MARCA}</p>`;
  }

  function cortar(ctx, texto, max) {
    const t = String(texto || "");
    if (ctx.measureText(t).width <= max) return t;
    let corte = t;
    while (corte.length > 1 && ctx.measureText(`${corte}…`).width > max) corte = corte.slice(0, -1);
    return `${corte}…`;
  }

  function desenharCover(ctx, img, x, y, w, h) {
    const ir = img.width / Math.max(1, img.height);
    const r = w / Math.max(1, h);
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (ir > r) {
      sw = img.height * r;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / r;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function molduraPublica(snap) {
    return {
      campeao: nomePremio(snap?.premios?.campeao) || "—",
      artilheiro: nomePremio(snap?.premios?.artilheiro || snap?.premios?.bolaDeOuro) || "—",
      craque: nomePremio(snap?.premios?.craque) || "—",
      garcom: nomePremio(snap?.premios?.garcom) || "—",
      goleiro: nomePremio(luva(snap?.premios)) || "—",
      pelada: String(snap?.pelada?.nome || "Pelada").trim() || "Pelada",
      marca: MARCA,
    };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const raio = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + raio, y);
    ctx.arcTo(x + w, y, x + w, y + h, raio);
    ctx.arcTo(x + w, y + h, x, y + h, raio);
    ctx.arcTo(x, y + h, x, y, raio);
    ctx.arcTo(x, y, x + w, y, raio);
    ctx.closePath();
  }

  function molduraVerde(ctx) {
    ctx.save();
    ctx.strokeStyle = "#1faa6c";
    ctx.lineWidth = 8;
    roundRect(ctx, 28, 28, LARGURA - 56, ALTURA - 56, 36);
    ctx.stroke();
    ctx.strokeStyle = "rgba(216, 245, 231, 0.38)";
    ctx.lineWidth = 2;
    roundRect(ctx, 44, 44, LARGURA - 88, ALTURA - 88, 28);
    ctx.stroke();
    ctx.restore();
  }

  function faixa(ctx, y, h, de, para) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, de);
    g.addColorStop(1, para);
    ctx.fillStyle = g;
    ctx.fillRect(0, y, LARGURA, h);
  }

  function easeOut(t) {
    const x = Math.max(0, Math.min(1, Number(t) || 0));
    return 1 - (1 - x) ** 3;
  }

  function progressoItem(progresso, indice, total) {
    const atraso = total <= 1 ? 0 : indice * 0.07;
    return easeOut((Number(progresso) - atraso) / Math.max(0.2, 1 - atraso));
  }

  function valorAnimado(valor, progresso) {
    const n = Number(valor);
    if (!Number.isFinite(n) || n < 0) return String(valor);
    return String(Math.round(n * progresso));
  }

  function sombraTexto(ctx) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 2;
  }

  function iconePronto(img) {
    return !!(img && img.complete && (img.naturalWidth || img.width));
  }

  function carregarIconeApp(aoPronto) {
    if (iconePronto(iconeApp)) {
      if (typeof aoPronto === "function") aoPronto(iconeApp);
      return iconeApp;
    }
    if (typeof Image === "undefined") return null;
    if (!iconeApp) {
      iconeApp = new Image();
      iconeApp.decoding = "async";
      iconeApp.src = "icone-app.png";
    }
    if (typeof aoPronto === "function") {
      iconeApp.addEventListener("load", () => aoPronto(iconeApp), { once: true });
    }
    return iconeApp;
  }

  function desenharCtaBaixe(ctx, progresso) {
    const t = easeOut(progresso);
    const caixaW = 760;
    const caixaH = 148;
    const caixaX = (LARGURA - caixaW) / 2;
    const caixaY = 1668 + (1 - t) * 16;
    const icone = 104;
    const iconeX = caixaX + 28;
    const iconeY = caixaY + (caixaH - icone) / 2;

    ctx.save();
    ctx.globalAlpha = t;
    ctx.shadowColor = "rgba(245, 197, 24, 0.38)";
    ctx.shadowBlur = 28;
    roundRect(ctx, caixaX, caixaY, caixaW, caixaH, 36);
    ctx.fillStyle = "rgba(7, 26, 20, 0.88)";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#f5c518";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.save();
    roundRect(ctx, iconeX, iconeY, icone, icone, 24);
    ctx.clip();
    if (iconePronto(iconeApp)) {
      ctx.drawImage(iconeApp, iconeX, iconeY, icone, icone);
    } else {
      ctx.fillStyle = "#0b3d2e";
      ctx.fillRect(iconeX, iconeY, icone, icone);
    }
    ctx.restore();

    ctx.textAlign = "left";
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 46px 'Barlow Condensed', sans-serif";
    ctx.fillText(CTA_BAIXE, iconeX + icone + 24, caixaY + 66);
    ctx.fillStyle = "rgba(232, 255, 241, 0.92)";
    ctx.font = "600 26px 'DM Sans', sans-serif";
    ctx.fillText(CTA_LOJA, iconeX + icone + 24, caixaY + 104);
    ctx.restore();
  }

  function desenharRodapeSolto(ctx, itens, progresso) {
    const lista = Array.isArray(itens) ? itens : [];
    if (!lista.length) return;
    const margem = 52;
    const largura = (LARGURA - margem * 2) / lista.length;
    const base = 1518;
    ctx.save();
    ctx.strokeStyle = "rgba(245, 197, 24, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(margem + 24, base - 58);
    ctx.lineTo(LARGURA - margem - 24, base - 58);
    ctx.stroke();
    ctx.restore();

    lista.forEach((item, i) => {
      const t = progressoItem(progresso, i, lista.length);
      const cx = margem + largura * i + largura / 2;
      const sobe = (1 - t) * 18;
      ctx.save();
      ctx.globalAlpha = t;
      ctx.textAlign = "center";
      sombraTexto(ctx);
      if (i > 0) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(216, 245, 231, 0.28)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(margem + largura * i, base - 18);
        ctx.lineTo(margem + largura * i, base + 92);
        ctx.stroke();
        sombraTexto(ctx);
      }
      if (item.tipo === "numero") {
        ctx.fillStyle = "#f5c518";
        ctx.font = "700 92px 'Barlow Condensed', sans-serif";
        ctx.fillText(valorAnimado(item.valor, t), cx, base + 28 + sobe);
        ctx.fillStyle = "rgba(232, 255, 241, 0.9)";
        ctx.font = "700 22px 'DM Sans', sans-serif";
        ctx.fillText(String(item.titulo || "").toUpperCase(), cx, base + 72 + sobe);
      } else {
        ctx.fillStyle = "#f5c518";
        ctx.font = "700 22px 'Barlow Condensed', sans-serif";
        ctx.fillText(String(item.titulo || "").toUpperCase(), cx, base + 8 + sobe);
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 34px 'DM Sans', sans-serif";
        ctx.fillText(cortar(ctx, item.valor, largura - 18), cx, base + 56 + sobe);
      }
      ctx.restore();
    });
  }

  function fundoSemFoto(ctx, iniciaisTexto) {
    const g = ctx.createLinearGradient(0, 0, 0, ALTURA);
    g.addColorStop(0, "#0b3d2e");
    g.addColorStop(0.42, "#146b4a");
    g.addColorStop(1, "#071a14");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LARGURA, ALTURA);
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = "#d8f5e7";
    ctx.beginPath();
    ctx.arc(LARGURA / 2, 860, 280, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 160px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(iniciaisTexto, LARGURA / 2, 860);
    ctx.textBaseline = "alphabetic";
  }

  function mesmoNome(a, b) {
    return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  }

  function numero(valor) {
    const n = Number(valor);
    return Number.isFinite(n) ? n : 0;
  }

  function statsDoJogador(snap, nome) {
    const alvo = String(nome || "").trim();
    if (!alvo) return null;
    for (const time of snap?.times || []) {
      const gk = time?.goleiro;
      if (gk && mesmoNome(gk.nome, alvo)) {
        return {
          nome: String(gk.nome || alvo).trim(),
          goleiro: true,
          golsSofridos: numero(gk.golsSofridos),
          gols: 0,
          assistencias: 0,
          pontos: 0,
        };
      }
      for (const j of time?.jogadores || []) {
        if (!mesmoNome(j.nome, alvo)) continue;
        const gols = numero(j.gols);
        const assistencias = numero(j.assistencias);
        const amarelos = numero(j.amarelos);
        const vermelhos = numero(j.vermelhos);
        return {
          nome: String(j.nome || alvo).trim(),
          goleiro: false,
          gols,
          assistencias,
          amarelos,
          vermelhos,
          pontos: gols * 2 + assistencias - amarelos - vermelhos * 2,
        };
      }
    }
    const sofridos = (snap?.golsSofridos || []).find((g) => mesmoNome(g.nome, alvo));
    if (sofridos) {
      return {
        nome: alvo,
        goleiro: true,
        golsSofridos: numero(sofridos.golsSofridos ?? sofridos.quantidade),
        gols: 0,
        assistencias: 0,
        pontos: 0,
      };
    }
    return { nome: alvo, goleiro: false, gols: 0, assistencias: 0, pontos: 0, amarelos: 0, vermelhos: 0 };
  }

  function completarStatsComPremio(stats, premio, goleiro) {
    const detalhe = detalhePremio(premio);
    const n = (re) => {
      const m = detalhe.match(re);
      return m ? Number(m[1]) : null;
    };
    if (goleiro) {
      const sofridos = n(/(\d+)\s*sofr/i);
      if (sofridos != null && !stats.golsSofridos) stats.golsSofridos = sofridos;
      return stats;
    }
    const pts = n(/(\d+)\s*pts?/i);
    const gols = n(/(\d+)\s*gol/i);
    const ass = n(/(\d+)\s*assist/i);
    if (pts != null && !stats.pontos) stats.pontos = pts;
    if (gols != null && !stats.gols) stats.gols = gols;
    if (ass != null && !stats.assistencias) stats.assistencias = ass;
    return stats;
  }

  function nomeLivre(valor) {
    return String(valor || "").trim();
  }

  function layoutDoStory(snap, categoria, nomeDigitado) {
    const livre = nomeLivre(nomeDigitado);
    const cat = categoriasDisponiveis(snap).find((c) => c.id === categoria) || categoriasDisponiveis(snap)[0];
    const dados = molduraPublica(snap);
    const premios = {
      artilheiro: dados.artilheiro,
      craque: dados.craque,
      garcom: dados.garcom,
      goleiro: dados.goleiro,
    };
    if (livre) {
      return {
        titulo: "CAMPEÃO",
        nome: livre,
        linha: dados.pelada,
        iniciais: iniciais(livre),
        modo: "premios",
        stats: null,
        premios,
      };
    }
    if (cat.id === "geral" || cat.id === "campeao") {
      return {
        titulo: "TIME CAMPEÃO",
        nome: dados.campeao,
        linha: dados.pelada,
        iniciais: iniciais(dados.campeao),
        modo: "premios",
        stats: null,
        premios,
      };
    }
    const stats = completarStatsComPremio(
      statsDoJogador(snap, cat.nome),
      premioDaCategoria(snap, cat.id),
      cat.id === "luva"
    );
    if (cat.id === "luva") stats.goleiro = true;
    return {
      titulo: cat.id === "luva" ? "LUVA DE OURO" : String(cat.titulo || "").toUpperCase(),
      nome: cat.nome,
      linha: dados.pelada,
      iniciais: iniciais(cat.nome),
      modo: cat.id === "luva" ? "goleiro" : "jogador",
      stats,
    };
  }

  function cardsDoRodape(layout) {
    if (layout.modo === "premios" || layout.modo === "time") {
      const p = layout.premios || {};
      return [
        { tipo: "nome", titulo: "Artilheiro", valor: p.artilheiro || "—" },
        { tipo: "nome", titulo: "Craque", valor: p.craque || "—" },
        { tipo: "nome", titulo: "Garçom", valor: p.garcom || "—" },
        { tipo: "nome", titulo: "Goleiro", valor: p.goleiro || "—" },
      ];
    }
    if (layout.modo === "goleiro") {
      const qtd = numero(layout.stats?.golsSofridos);
      return [{ tipo: "numero", titulo: "Menos Gols Sofridos", valor: String(qtd) }];
    }
    const s = layout.stats || {};
    return [
      { tipo: "numero", titulo: "Pontos", valor: String(numero(s.pontos)) },
      { tipo: "numero", titulo: "Gols", valor: String(numero(s.gols)) },
      { tipo: "numero", titulo: "Assistências", valor: String(numero(s.assistencias)) },
    ];
  }

  function desenharStory(ctx, snap, categoria, foto, nomeDigitado, progresso) {
    const layout = layoutDoStory(snap, categoria, nomeDigitado);
    const passo = progresso == null ? 1 : Math.max(0, Math.min(1, Number(progresso) || 0));
    if (foto) desenharCover(ctx, foto, 0, 0, LARGURA, ALTURA);
    else fundoSemFoto(ctx, layout.iniciais);

    faixa(ctx, 0, 520, "rgba(7, 26, 20, 0.78)", "rgba(7, 26, 20, 0)");
    faixa(ctx, 1180, 740, "rgba(7, 26, 20, 0)", "rgba(7, 26, 20, 0.92)");
    molduraVerde(ctx);

    const meio = LARGURA / 2;
    ctx.textAlign = "center";
    sombraTexto(ctx);
    ctx.fillStyle = "rgba(245, 197, 24, 0.92)";
    ctx.font = "700 26px 'Barlow Condensed', sans-serif";
    ctx.fillText(MARCA, meio, 128);
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 34px 'Barlow Condensed', sans-serif";
    ctx.fillText(layout.titulo, meio, 176);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 88px 'Barlow Condensed', sans-serif";
    ctx.fillText(cortar(ctx, String(layout.nome || "").toUpperCase(), 900), meio, 268);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(245, 197, 24, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(meio - 86, 290);
    ctx.lineTo(meio + 86, 290);
    ctx.stroke();
    sombraTexto(ctx);
    ctx.fillStyle = "rgba(232, 255, 241, 0.92)";
    ctx.font = "500 30px 'DM Sans', sans-serif";
    ctx.fillText(cortar(ctx, layout.linha, 860), meio, 342);
    ctx.shadowBlur = 0;

    desenharRodapeSolto(ctx, cardsDoRodape(layout), passo);
    desenharCtaBaixe(ctx, passo);
  }

  async function buscar(token, fetchFn = fetch, hostname) {
    const r = await fetchFn(`${apiBase(hostname)}/public/sumulas/${encodeURIComponent(token)}`);
    if (r.status === 200) return { ok: true, snap: parseSnapshot(await r.json()) };
    return { ok: false, status: r.status === 410 ? 410 : 404 };
  }

  async function iniciar() {
    const raiz = document.getElementById("sumula-publica-app");
    if (!raiz) return;
    const token = tokenDaLocalizacao(location);
    if (!token) {
      raiz.innerHTML = htmlErro(404);
      return;
    }
    try {
      const resultado = await buscar(token);
      if (!resultado.ok) {
        raiz.innerHTML = htmlErro(resultado.status);
        return;
      }
      montarPagina(raiz, resultado.snap);
    } catch (_) {
      raiz.innerHTML = htmlErro(404);
    }
  }

  function montarPagina(raiz, snap) {
    raiz.innerHTML = htmlLeitura(snap);
    const catsEl = document.getElementById("sp-cats");
    const canvas = document.getElementById("sp-canvas");
    const ctx = canvas.getContext("2d");
    const hashCat = String(location.hash || "").replace(/^#/, "");
    let categoria = categoriasDisponiveis(snap).some((c) => c.id === hashCat) ? hashCat : "geral";
    if (hashCat === "goleiro") categoria = categoriasDisponiveis(snap).some((c) => c.id === "luva") ? "luva" : categoria;
    let foto = null;
    let quadro = 0;
    const nomeEl = document.getElementById("sp-nome");
    const reduzirMovimento = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const catsBloqueadas = () => String(nomeEl?.value || "").length > 0;
    const pintarCats = () => {
      const bloqueadas = catsBloqueadas();
      catsEl.classList.toggle("bloqueadas", bloqueadas);
      catsEl.setAttribute("aria-disabled", bloqueadas ? "true" : "false");
      catsEl.innerHTML = categoriasDisponiveis(snap)
        .map(
          (c) =>
            `<button type="button" class="sp-cat${c.id === categoria ? " ativa" : ""}" data-cat="${c.id}"${bloqueadas ? " disabled" : ""}>${escapar(c.titulo)}</button>`
        )
        .join("");
    };
    const pintar = (animar) => {
      if (quadro) cancelAnimationFrame(quadro);
      if (!animar || reduzirMovimento) {
        desenharStory(ctx, snap, categoria, foto, nomeEl?.value, 1);
        return;
      }
      const inicio = performance.now();
      const passo = (agora) => {
        const p = Math.min(1, (agora - inicio) / 720);
        desenharStory(ctx, snap, categoria, foto, nomeEl?.value, p);
        if (p < 1) quadro = requestAnimationFrame(passo);
        else quadro = 0;
      };
      quadro = requestAnimationFrame(passo);
    };
    carregarIconeApp(() => pintar(false));
    pintarCats();
    pintar(true);
    catsEl.addEventListener("click", (ev) => {
      if (catsBloqueadas()) return;
      const btn = ev.target.closest("[data-cat]");
      if (!btn || btn.disabled) return;
      categoria = btn.getAttribute("data-cat");
      pintarCats();
      pintar(true);
    });
    nomeEl?.addEventListener("input", () => {
      pintarCats();
      pintar(false);
    });
    document.getElementById("sp-foto")?.addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        foto = img;
        pintar(true);
        URL.revokeObjectURL(url);
      };
      img.src = url;
    });
    document.getElementById("sp-exportar")?.addEventListener("click", () => {
      if (quadro) cancelAnimationFrame(quadro);
      const salvar = () => {
        desenharStory(ctx, snap, categoria, foto, nomeEl?.value, 1);
        canvas.toBlob((blob) => {
          if (!blob) return;
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `Story ${snap.pelada.nome} ${nomeLivre(nomeEl?.value) || categoria}.png`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        }, "image/png");
      };
      const img = carregarIconeApp();
      if (iconePronto(img) || !img) salvar();
      else img.addEventListener("load", salvar, { once: true });
    });
    document.getElementById("sp-pdf")?.addEventListener("click", () => {
      const url = snap.pdf && snap.pdf.url;
      if (url) window.open(url, "_blank", "noopener");
      else window.print();
    });
  }

  return {
    TOKEN_RE,
    LARGURA,
    ALTURA,
    MARCA,
    CTA_BAIXE,
    CTA_LOJA,
    APP_PLAY,
    APP_SCHEME,
    BLOQUEIOS,
    htmlBloqueioSuave,
    apiBase,
    tokenDaLocalizacao,
    mensagemErro,
    parseSnapshot,
    htmlLeitura,
    htmlErro,
    iniciais,
    categoriasDisponiveis,
    pdfDisponivel,
    desenharStory,
    molduraPublica,
    layoutDoStory,
    statsDoJogador,
    cardsDoRodape,
    buscar,
    iniciar,
  };
})();

if (typeof document !== "undefined" && document.body) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => SumulaPublica.iniciar());
  else SumulaPublica.iniciar();
}
