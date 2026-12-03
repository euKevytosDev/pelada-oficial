/**
 * Celebrações leves na tela de partida (gol, gol contra, cartões).
 * Só visual — não mexe no placar nem no sync.
 */
(function (global) {
  const DURACAO_MS = {
    GOL: 1600,
    GOL_CONTRA: 1400,
    CARTAO_AMARELO: 1200,
    CARTAO_VERMELHO: 1300,
  };

  let layer = null;
  let limparTimer = null;
  let placarTimer = null;

  function prefersReducedMotion() {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_) {
      return false;
    }
  }

  function garantirLayer() {
    if (layer && document.body.contains(layer)) return layer;
    layer = document.getElementById("celebracao-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "celebracao-layer";
      layer.className = "celebracao-layer";
      layer.setAttribute("aria-hidden", "true");
      document.body.appendChild(layer);
    }
    return layer;
  }

  function limpar() {
    if (limparTimer) {
      clearTimeout(limparTimer);
      limparTimer = null;
    }
    const el = garantirLayer();
    el.innerHTML = "";
    el.className = "celebracao-layer";
  }

  function rotuloDoTipo(tipo) {
    if (tipo === "GOL") return "GOOOL!";
    if (tipo === "GOL_CONTRA") return "Gol contra";
    if (tipo === "CARTAO_AMARELO") return "Amarelo";
    if (tipo === "CARTAO_VERMELHO") return "Vermelho";
    return "";
  }

  function classeDoTipo(tipo) {
    if (tipo === "GOL") return "celebracao--gol";
    if (tipo === "GOL_CONTRA") return "celebracao--contra";
    if (tipo === "CARTAO_AMARELO") return "celebracao--amarelo";
    if (tipo === "CARTAO_VERMELHO") return "celebracao--vermelho";
    return "";
  }

  /** Resposta tátil leve — Android (VIBRATE já no manifest) e mobile web. Desktop ignora. */
  function vibrarLeve(tipo) {
    try {
      if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
      if (tipo === "GOL") navigator.vibrate([28, 45, 42]);
      else if (tipo === "GOL_CONTRA") navigator.vibrate(22);
    } catch (_) {
      /* ignore */
    }
  }

  /** Centro do número do placar que aumentou (lado A/B). Sem lado, cai no centro da tela. */
  function resolverOrigem(lado) {
    const id = lado === "B" ? "gols-b" : lado === "A" ? "gols-a" : null;
    const el = id ? document.getElementById(id) : null;
    if (!el) return { x: window.innerWidth / 2, y: 150, el: null };
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return { x: window.innerWidth / 2, y: 150, el };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, el };
  }

  const BOLA_SRC = "soccer-ball-svgrepo-com.svg"; // mesma bola dos pênaltis

  function criarBola(i, total, origem) {
    const bola = document.createElement("span");
    bola.className = "celebracao-bola";
    const img = document.createElement("img");
    img.className = "celebracao-bola-img";
    img.src = BOLA_SRC;
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.draggable = false;
    bola.appendChild(img);
    // Espalha em leque a partir do número: -1 (esquerda) .. +1 (direita)
    const spread = total > 1 ? (i / (total - 1)) * 2 - 1 : 0;
    const vx = spread * (55 + Math.random() * 75) + (Math.random() * 24 - 12);
    const vyUp = -(55 + Math.random() * 100);
    const vyDown = 175 + Math.random() * 175;
    const delay = i * 0.028 + Math.random() * 0.05;
    const dur = 1.05 + Math.random() * 0.4;
    const tam = 15 + Math.random() * 11;
    bola.style.left = `${origem.x}px`;
    bola.style.top = `${origem.y}px`;
    bola.style.setProperty("--tam-bola", `${tam}px`);
    bola.style.setProperty("--vx", `${vx}px`);
    bola.style.setProperty("--vy-up", `${vyUp}px`);
    bola.style.setProperty("--vy-down", `${vyDown}px`);
    bola.style.setProperty("--delay", `${delay}s`);
    bola.style.setProperty("--dur", `${dur}s`);
    bola.style.setProperty("--spin", `${(vx >= 0 ? 1 : -1) * (260 + Math.random() * 380)}deg`);
    return bola;
  }

  function criarFaísca(i, total, tom, origem) {
    const s = document.createElement("span");
    s.className = `celebracao-faisca celebracao-faisca--${tom}`;
    if (origem) {
      s.style.left = `${origem.x}px`;
      s.style.top = `${origem.y}px`;
    }
    const ang = (i / total) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 48 + Math.random() * 95;
    s.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
    s.style.setProperty("--dy", `${Math.sin(ang) * dist - 30}px`);
    s.style.setProperty("--delay", `${Math.random() * 0.1}s`);
    s.style.setProperty("--tam", `${4 + Math.random() * 5}px`);
    return s;
  }

  function criarCartao(tipo) {
    const card = document.createElement("div");
    card.className =
      tipo === "CARTAO_VERMELHO" ? "celebracao-cartao celebracao-cartao--vermelho" : "celebracao-cartao celebracao-cartao--amarelo";
    return card;
  }

  function pulsarPlacar(tipo, origemEl) {
    const placar = document.getElementById("placar");
    if (!placar) return;
    placar.classList.remove("placar-celebra-gol", "placar-celebra-cartao");
    document.querySelectorAll(".gols-celebra").forEach((g) => g.classList.remove("gols-celebra"));
    void placar.offsetWidth;
    const ehGol = tipo === "GOL" || tipo === "GOL_CONTRA";
    placar.classList.add(ehGol ? "placar-celebra-gol" : "placar-celebra-cartao");
    if (ehGol && origemEl) origemEl.classList.add("gols-celebra");
    if (placarTimer) clearTimeout(placarTimer);
    placarTimer = setTimeout(() => {
      placar.classList.remove("placar-celebra-gol", "placar-celebra-cartao");
      document.querySelectorAll(".gols-celebra").forEach((g) => g.classList.remove("gols-celebra"));
      placarTimer = null;
    }, 900);
  }

  function montarConteudo(tipo, jogadorNome, timeNome, origem) {
    const root = document.createElement("div");
    root.className = `celebracao-burst ${classeDoTipo(tipo)}`;

    const headline = document.createElement("div");
    headline.className = "celebracao-headline";
    const titulo = document.createElement("strong");
    titulo.textContent = rotuloDoTipo(tipo);
    headline.appendChild(titulo);
    if (jogadorNome) {
      const sub = document.createElement("span");
      sub.textContent = timeNome ? `${jogadorNome} · ${timeNome}` : jogadorNome;
      headline.appendChild(sub);
    }
    root.appendChild(headline);

    if (prefersReducedMotion()) return root;

    if (tipo === "GOL" || tipo === "GOL_CONTRA") {
      const nBolas = tipo === "GOL" ? 12 : 8;
      for (let i = 0; i < nBolas; i++) root.appendChild(criarBola(i, nBolas, origem));
      const tom = tipo === "GOL" ? "verde" : "cinza";
      for (let i = 0; i < 14; i++) root.appendChild(criarFaísca(i, 14, tom, origem));
    } else if (tipo === "CARTAO_AMARELO" || tipo === "CARTAO_VERMELHO") {
      root.appendChild(criarCartao(tipo));
      const tom = tipo === "CARTAO_VERMELHO" ? "vermelho" : "amarelo";
      for (let i = 0; i < 12; i++) root.appendChild(criarFaísca(i, 12, tom, null));
    }

    return root;
  }

  /**
   * @param {{ tipo: string, jogadorNome?: string, timeNome?: string, ladoGol?: "A"|"B" }} opts
   * ladoGol = lado do placar que aumentou (no gol contra é o time beneficiado).
   */
  function disparar(opts) {
    const tipo = opts && opts.tipo;
    if (!tipo || !DURACAO_MS[tipo]) return;

    vibrarLeve(tipo);
    // Origem antes de montar: o número já foi atualizado pelo renderPartida
    const origem = resolverOrigem(opts.ladoGol || opts.lado || null);

    limpar();
    const el = garantirLayer();
    el.className = `celebracao-layer celebracao-layer--ativa ${classeDoTipo(tipo)}`;
    el.appendChild(montarConteudo(tipo, opts.jogadorNome || "", opts.timeNome || "", origem));
    pulsarPlacar(tipo, origem.el);

    limparTimer = setTimeout(limpar, DURACAO_MS[tipo]);
  }

  global.Celebracao = { disparar, limpar };
})(typeof window !== "undefined" ? window : globalThis);
