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

  function criarBola(i, total) {
    const bola = document.createElement("span");
    bola.className = "celebracao-bola";
    const lado = i % 2 === 0 ? -1 : 1;
    const x = 12 + Math.random() * 76;
    const delay = (i / total) * 0.22 + Math.random() * 0.08;
    const dur = 1.05 + Math.random() * 0.45;
    const escala = 0.7 + Math.random() * 0.55;
    const drift = lado * (40 + Math.random() * 90);
    bola.style.setProperty("--cx", `${x}vw`);
    bola.style.setProperty("--delay", `${delay}s`);
    bola.style.setProperty("--dur", `${dur}s`);
    bola.style.setProperty("--escala", String(escala));
    bola.style.setProperty("--drift", `${drift}px`);
    bola.style.setProperty("--spin", `${lado * (280 + Math.random() * 420)}deg`);
    return bola;
  }

  function criarFaísca(i, total, tom) {
    const s = document.createElement("span");
    s.className = `celebracao-faisca celebracao-faisca--${tom}`;
    const ang = (i / total) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 60 + Math.random() * 120;
    s.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
    s.style.setProperty("--dy", `${Math.sin(ang) * dist - 40}px`);
    s.style.setProperty("--delay", `${Math.random() * 0.12}s`);
    s.style.setProperty("--tam", `${4 + Math.random() * 6}px`);
    return s;
  }

  function criarCartao(tipo) {
    const card = document.createElement("div");
    card.className =
      tipo === "CARTAO_VERMELHO" ? "celebracao-cartao celebracao-cartao--vermelho" : "celebracao-cartao celebracao-cartao--amarelo";
    return card;
  }

  function pulsarPlacar(tipo) {
    const placar = document.getElementById("placar");
    if (!placar) return;
    placar.classList.remove("placar-celebra-gol", "placar-celebra-cartao");
    void placar.offsetWidth;
    placar.classList.add(tipo === "GOL" || tipo === "GOL_CONTRA" ? "placar-celebra-gol" : "placar-celebra-cartao");
    if (placarTimer) clearTimeout(placarTimer);
    placarTimer = setTimeout(() => {
      placar.classList.remove("placar-celebra-gol", "placar-celebra-cartao");
      placarTimer = null;
    }, 900);
  }

  function montarConteudo(tipo, jogadorNome, timeNome) {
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
      const nBolas = tipo === "GOL" ? 14 : 9;
      for (let i = 0; i < nBolas; i++) root.appendChild(criarBola(i, nBolas));
      const tom = tipo === "GOL" ? "verde" : "cinza";
      for (let i = 0; i < 16; i++) root.appendChild(criarFaísca(i, 16, tom));
    } else if (tipo === "CARTAO_AMARELO" || tipo === "CARTAO_VERMELHO") {
      root.appendChild(criarCartao(tipo));
      const tom = tipo === "CARTAO_VERMELHO" ? "vermelho" : "amarelo";
      for (let i = 0; i < 12; i++) root.appendChild(criarFaísca(i, 12, tom));
    }

    return root;
  }

  /**
   * @param {{ tipo: string, jogadorNome?: string, timeNome?: string }} opts
   */
  function disparar(opts) {
    const tipo = opts && opts.tipo;
    if (!tipo || !DURACAO_MS[tipo]) return;

    limpar();
    const el = garantirLayer();
    el.className = `celebracao-layer celebracao-layer--ativa ${classeDoTipo(tipo)}`;
    el.appendChild(montarConteudo(tipo, opts.jogadorNome || "", opts.timeNome || ""));
    pulsarPlacar(tipo);

    limparTimer = setTimeout(limpar, DURACAO_MS[tipo]);
  }

  global.Celebracao = { disparar, limpar };
})(typeof window !== "undefined" ? window : globalThis);
