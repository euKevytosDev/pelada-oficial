/**
 * Stories da partida: foto + moldura com campeão, artilheiro, garçom e goleiro.
 * Foto vertical sai em 1080×1920. Foto horizontal sai em 1920×1080.
 */
const StoriesPelada = (() => {
  const LARGURA = 1080;
  const ALTURA = 1920;
  const LARGURA_H = 1920;
  const ALTURA_H = 1080;
  const MARCA = "Pelada Oficial";
  const TOPO = 128;
  const BASE_MARCA = 1736;
  const PREMIOS_Y = 1488;
  const QUALIDADE = 1;
  const VERDE = "#1faa6c";
  const VERDE_SUAVE = "rgba(31, 170, 108, 0.55)";

  const CATEGORIAS = [
    { id: "geral", titulo: "Resumo Geral", fotoKey: null },
    { id: "artilheiro", titulo: "Artilheiro", fotoKey: "artilheiro" },
    { id: "craque", titulo: "Craque", fotoKey: "craque" },
    { id: "garcom", titulo: "Garçom", fotoKey: "garcom" },
    { id: "luva", titulo: "Luva de Ouro", fotoKey: "luvaDeOuro" },
    { id: "campeao", titulo: "Time Campeão", fotoKey: "campeao" },
  ];

  let arteAtual = null;
  let previewUrl = null;
  let resumoAtual = null;
  let categoriaAtual = "geral";

  function nomePremio(premio) {
    const nome = String(premio?.nome || "").trim();
    return nome || "—";
  }

  function detalhePremio(premio) {
    return String(premio?.detalhe || "").trim();
  }

  function detalheStories(tipo, detalhe) {
    const raw = String(detalhe || "").trim();
    if (!raw) return "";
    const n = (re) => {
      const m = raw.match(re);
      return m ? Number(m[1]) : null;
    };
    if (tipo === "artilheiro") {
      const gols = n(/(\d+)\s*gol/i) ?? n(/^gol\s*(\d+)/i);
      if (gols != null) return gols === 1 ? "1 gol" : `${gols} gols`;
    }
    if (tipo === "garcom") {
      const ass = n(/(\d+)\s*assist/i) ?? n(/^ass\s*(\d+)/i);
      if (ass != null) return ass === 1 ? "1 assistência" : `${ass} assistências`;
    }
    if (tipo === "goleiro" || tipo === "luva") {
      const sofr = n(/(\d+)\s*sofr/i) ?? n(/^sofr\s*(\d+)/i);
      if (sofr != null) return sofr === 1 ? "1 sofrido" : `${sofr} sofridos`;
    }
    if (tipo === "craque") {
      const pts = n(/(-?\d+)\s*pt/i);
      if (pts != null) return pts === 1 || pts === -1 ? `${pts} pt` : `${pts} pts`;
    }
    if (tipo === "campeao") {
      const pts = n(/(\d+)\s*pt/i);
      if (pts != null) return pts === 1 ? "1 pt" : `${pts} pts`;
    }
    return raw;
  }

  function nomeOrganizador() {
    try {
      const u = typeof getUsuario === "function" ? getUsuario() : null;
      return String(u?.nome || "").trim();
    } catch (_) {
      return "";
    }
  }

  function premioDaCategoria(resumo, id) {
    const premios = resumo?.premios || {};
    if (id === "artilheiro") return premios.artilheiro || premios.bolaDeOuro || null;
    if (id === "craque") return premios.craque || null;
    if (id === "garcom") return premios.garcom || null;
    if (id === "luva") {
      return typeof luvaDeOuroExibicao === "function" ? luvaDeOuroExibicao(premios) : premios.luvaDeOuro;
    }
    if (id === "campeao") {
      const nome =
        typeof nomeTimeCampeaoResumo === "function"
          ? nomeTimeCampeaoResumo(resumo)
          : premios.campeao?.nome;
      if (!nome) return null;
      return { ...(premios.campeao || {}), nome: String(nome).trim() };
    }
    return null;
  }

  function temDadoCategoria(resumo, id) {
    if (id === "geral") return true;
    const premio = premioDaCategoria(resumo, id);
    const nome = String(premio?.nome || "").trim();
    return !!nome && nome !== "—";
  }

  function categoriasDisponiveis(resumo) {
    return CATEGORIAS.filter((c) => temDadoCategoria(resumo, c.id)).map((c) => {
      if (c.id === "geral") {
        return { ...c, nome: "Campeão, prêmios e a foto da partida" };
      }
      const premio = premioDaCategoria(resumo, c.id);
      return { ...c, nome: String(premio?.nome || "").trim() };
    });
  }

  function fotoDaCategoria(id) {
    const cat = CATEGORIAS.find((c) => c.id === id);
    if (!cat?.fotoKey) return null;
    if (typeof FotosPremios === "undefined" || typeof FotosPremios.get !== "function") return null;
    return FotosPremios.get(cat.fotoKey) || null;
  }

  function dadosDoDestaque(resumo, id) {
    const base = dadosDoResumo(resumo);
    const cat = CATEGORIAS.find((c) => c.id === id) || CATEGORIAS[0];
    const premio = premioDaCategoria(resumo, cat.id);
    const tipoDetalhe = cat.id === "luva" ? "luva" : cat.id;
    let detalhe = detalheStories(tipoDetalhe, detalhePremio(premio));
    if (cat.id === "craque" && typeof statsJogadorNoResumo === "function") {
      const nomeJogador = (premio?.nomes && premio.nomes[0]) || premio?.nome;
      const stats = statsJogadorNoResumo(resumo, nomeJogador);
      const partes = [];
      if (detalhe) partes.push(detalhe);
      else if (stats?.pts != null) partes.push(stats.pts === 1 ? "1 pt" : `${stats.pts} pts`);
      if (stats?.gols) partes.push(stats.gols === 1 ? "1 gol" : `${stats.gols} gols`);
      if (stats?.ass) partes.push(stats.ass === 1 ? "1 assistência" : `${stats.ass} assistências`);
      if (partes.length) detalhe = partes.join(" · ");
    }
    return {
      ...base,
      categoria: cat.id,
      titulo: cat.titulo,
      nome: String(premio?.nome || "").trim() || "—",
      detalhe,
      organizador: nomeOrganizador(),
      foto: fotoDaCategoria(cat.id),
    };
  }

  function dadosDoResumo(resumo) {
    const premios = resumo?.premios || {};
    const goleiro =
      typeof luvaDeOuroExibicao === "function" ? luvaDeOuroExibicao(premios) : premios.luvaDeOuro;
    const campeao =
      typeof nomeTimeCampeaoResumo === "function"
        ? nomeTimeCampeaoResumo(resumo)
        : premios.campeao?.nome;
    return {
      pelada: String(resumo?.pelada?.nome || "Pelada").trim() || "Pelada",
      data:
        typeof formatarDataBr === "function"
          ? formatarDataBr(resumo?.pelada?.data || resumo?.data || resumo?.pelada?.criadaEm)
          : "",
      campeao: String(campeao || "Campeão").trim() || "Campeão",
      detalheCampeao: detalhePremio(premios.campeao),
      artilheiro: nomePremio(premios.artilheiro || premios.bolaDeOuro),
      detalheArtilheiro: detalheStories("artilheiro", detalhePremio(premios.artilheiro || premios.bolaDeOuro)),
      garcom: nomePremio(premios.garcom),
      detalheGarcom: detalheStories("garcom", detalhePremio(premios.garcom)),
      goleiro: nomePremio(goleiro),
      detalheGoleiro: detalheStories("goleiro", detalhePremio(goleiro)),
      organizador: nomeOrganizador(),
    };
  }

  function fotoEhHorizontal(largura, altura) {
    return Number(largura) > Number(altura);
  }

  function tamanhoDaArte(img) {
    if (fotoEhHorizontal(img?.width, img?.height)) {
      return { largura: LARGURA_H, altura: ALTURA_H, horizontal: true };
    }
    return { largura: LARGURA, altura: ALTURA, horizontal: false };
  }

  function escolherArquivo() {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.style.display = "none";
      document.body.appendChild(input);
      let fechado = false;
      const terminar = (file) => {
        if (fechado) return;
        fechado = true;
        input.remove();
        resolve(file);
      };
      input.addEventListener("change", () => terminar(input.files?.[0] || null), { once: true });
      input.addEventListener("cancel", () => terminar(null), { once: true });
      window.addEventListener(
        "focus",
        () => {
          setTimeout(() => {
            if (!fechado && !input.files?.length) terminar(null);
          }, 800);
        },
        { once: true }
      );
      input.click();
    });
  }

  function carregarImagem(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Não foi possível ler a foto"));
      img.src = src;
    });
  }

  function carregarArquivo(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      carregarImagem(url)
        .then((img) => {
          URL.revokeObjectURL(url);
          resolve(img);
        })
        .catch((err) => {
          URL.revokeObjectURL(url);
          reject(err);
        });
    });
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

  function cortarTexto(ctx, texto, max) {
    const t = String(texto || "");
    if (ctx.measureText(t).width <= max) return t;
    let corte = t;
    while (corte.length > 1 && ctx.measureText(`${corte}…`).width > max) {
      corte = corte.slice(0, -1);
    }
    return `${corte}…`;
  }

  function fonteQueCabe(ctx, texto, max, peso, familia, tamanho, minimo) {
    let atual = tamanho;
    ctx.font = `${peso} ${atual}px ${familia}`;
    while (atual > minimo && ctx.measureText(String(texto || "")).width > max) {
      atual -= 2;
      ctx.font = `${peso} ${atual}px ${familia}`;
    }
    return atual;
  }

  function moldura(ctx, x, y, w, h, raio) {
    ctx.save();
    ctx.strokeStyle = VERDE;
    ctx.lineWidth = 8;
    roundRect(ctx, x, y, w, h, raio);
    ctx.stroke();
    ctx.strokeStyle = "rgba(216, 245, 231, 0.38)";
    ctx.lineWidth = 2;
    roundRect(ctx, x + 16, y + 16, w - 32, h - 32, Math.max(8, raio - 8));
    ctx.stroke();
    ctx.restore();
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

  function faixa(ctx, largura, y, h, de, para) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, de);
    g.addColorStop(1, para);
    ctx.fillStyle = g;
    ctx.fillRect(0, y, largura, h);
  }

  function marca(ctx, largura, y, tamanho) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.font = `700 ${tamanho || 36}px 'DM Sans', sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(MARCA, largura / 2, y);
    ctx.restore();
  }

  function blocoPremio(ctx, x, y, w, h, titulo, nome, detalhe) {
    ctx.save();
    roundRect(ctx, x, y, w, h, 28);
    ctx.fillStyle = "rgba(7, 26, 20, 0.78)";
    ctx.fill();
    ctx.strokeStyle = VERDE_SUAVE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 26px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(titulo.toUpperCase(), x + w / 2, y + Math.round(h * 0.26));
    ctx.fillStyle = "#ffffff";
    fonteQueCabe(ctx, nome, w - 28, "700", "'DM Sans', sans-serif", 34, 22);
    ctx.fillText(cortarTexto(ctx, nome, w - 28), x + w / 2, y + Math.round(h * 0.57));
    if (detalhe) {
      ctx.fillStyle = "rgba(216, 245, 231, 0.9)";
      fonteQueCabe(ctx, detalhe, w - 28, "500", "'DM Sans', sans-serif", 22, 16);
      ctx.fillText(cortarTexto(ctx, detalhe, w - 28), x + w / 2, y + Math.round(h * 0.8));
    }
    ctx.restore();
  }

  function cabecalhoCampeao(ctx, dados, yTitulo, largura, compacto) {
    const meio = largura / 2;
    const maxNome = largura - 160;
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(245, 197, 24, 0.92)";
    ctx.font = "700 26px 'Barlow Condensed', sans-serif";
    ctx.fillText("REI DA PELADA", meio, yTitulo);
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 34px 'Barlow Condensed', sans-serif";
    ctx.fillText("TIME CAMPEÃO", meio, yTitulo + (compacto ? 36 : 48));
    ctx.fillStyle = "#ffffff";
    const nome = dados.campeao.toUpperCase();
    fonteQueCabe(ctx, nome, maxNome, "700", "'Barlow Condensed', sans-serif", compacto ? 72 : 96, 42);
    ctx.fillText(cortarTexto(ctx, nome, maxNome), meio, yTitulo + (compacto ? 104 : 140));
    ctx.strokeStyle = "rgba(245, 197, 24, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(meio - 86, yTitulo + (compacto ? 122 : 162));
    ctx.lineTo(meio + 86, yTitulo + (compacto ? 122 : 162));
    ctx.stroke();
    ctx.fillStyle = "rgba(232, 255, 241, 0.9)";
    ctx.font = "500 30px 'DM Sans', sans-serif";
    const linha = [dados.pelada, dados.data].filter(Boolean).join("  ·  ");
    ctx.fillText(cortarTexto(ctx, linha, maxNome), meio, yTitulo + (compacto ? 158 : 206));
    ctx.restore();
  }

  function premios(ctx, dados, y, largura, alturaCard) {
    const gap = 18;
    const margem = 48;
    const w = (largura - margem * 2 - gap * 2) / 3;
    const h = alturaCard || 176;
    blocoPremio(ctx, margem, y, w, h, "Artilheiro", dados.artilheiro, dados.detalheArtilheiro);
    blocoPremio(ctx, margem + w + gap, y, w, h, "Garçom", dados.garcom, dados.detalheGarcom);
    blocoPremio(ctx, margem + (w + gap) * 2, y, w, h, "Goleiro", dados.goleiro, dados.detalheGoleiro);
  }

  function desenharVertical(ctx, img, dados) {
    if (img) desenharCover(ctx, img, 0, 0, LARGURA, ALTURA);
    else fundoSemFoto(ctx);
    faixa(ctx, LARGURA, 0, 500, "rgba(7, 26, 20, 0.78)", "rgba(7, 26, 20, 0)");
    faixa(ctx, LARGURA, 1180, 740, "rgba(7, 26, 20, 0)", "rgba(7, 26, 20, 0.92)");
    moldura(ctx, 28, 28, LARGURA - 56, ALTURA - 56, 36);
    cabecalhoCampeao(ctx, dados, TOPO, LARGURA, false);
    premios(ctx, dados, PREMIOS_Y, LARGURA, 176);
    marca(ctx, LARGURA, BASE_MARCA, 36);
  }

  function fundoSemFoto(ctx) {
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
    ctx.arc(LARGURA / 2, 760, 280, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function desenharDestaque(ctx, img, destaque) {
    if (img) desenharCover(ctx, img, 0, 0, LARGURA, ALTURA);
    else fundoSemFoto(ctx);
    faixa(ctx, LARGURA, 0, 520, "rgba(7, 26, 20, 0.8)", "rgba(7, 26, 20, 0)");
    faixa(ctx, LARGURA, 1120, 800, "rgba(7, 26, 20, 0)", "rgba(7, 26, 20, 0.94)");
    moldura(ctx, 28, 28, LARGURA - 56, ALTURA - 56, 36);

    const meio = LARGURA / 2;
    const maxNome = LARGURA - 160;
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(245, 197, 24, 0.92)";
    ctx.font = "700 26px 'Barlow Condensed', sans-serif";
    ctx.fillText("REI DA PELADA", meio, TOPO);
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 36px 'Barlow Condensed', sans-serif";
    ctx.fillText(String(destaque.titulo || "").toUpperCase(), meio, TOPO + 52);
    ctx.fillStyle = "#ffffff";
    const nome = String(destaque.nome || "—").toUpperCase();
    fonteQueCabe(ctx, nome, maxNome, "700", "'Barlow Condensed', sans-serif", 92, 40);
    ctx.fillText(cortarTexto(ctx, nome, maxNome), meio, TOPO + 148);
    ctx.strokeStyle = "rgba(245, 197, 24, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(meio - 86, TOPO + 172);
    ctx.lineTo(meio + 86, TOPO + 172);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.textAlign = "center";
    if (destaque.detalhe) {
      ctx.fillStyle = "#ffffff";
      fonteQueCabe(ctx, destaque.detalhe, maxNome, "700", "'DM Sans', sans-serif", 44, 26);
      ctx.fillText(cortarTexto(ctx, destaque.detalhe, maxNome), meio, 1528);
    }
    ctx.fillStyle = "rgba(232, 255, 241, 0.92)";
    ctx.font = "500 30px 'DM Sans', sans-serif";
    const linhaPelada = [destaque.pelada, destaque.data].filter(Boolean).join("  ·  ");
    ctx.fillText(cortarTexto(ctx, linhaPelada, maxNome), meio, destaque.detalhe ? 1584 : 1548);
    if (destaque.organizador) {
      ctx.fillStyle = "rgba(216, 245, 231, 0.88)";
      ctx.font = "500 26px 'DM Sans', sans-serif";
      ctx.fillText(cortarTexto(ctx, `Organizador: ${destaque.organizador}`, maxNome), meio, 1636);
    }
    ctx.restore();
    marca(ctx, LARGURA, BASE_MARCA, 36);
  }

  function desenharHorizontal(ctx, img, dados) {
    desenharCover(ctx, img, 0, 0, LARGURA_H, ALTURA_H);
    faixa(ctx, LARGURA_H, 0, 280, "rgba(7, 26, 20, 0.78)", "rgba(7, 26, 20, 0)");
    faixa(ctx, LARGURA_H, 680, 400, "rgba(7, 26, 20, 0)", "rgba(7, 26, 20, 0.92)");
    moldura(ctx, 24, 24, LARGURA_H - 48, ALTURA_H - 48, 28);
    cabecalhoCampeao(ctx, dados, 56, LARGURA_H, true);
    premios(ctx, dados, 820, LARGURA_H, 148);
    marca(ctx, LARGURA_H, 1024, 32);
  }

  function escalaDaFoto(img) {
    if (!img) return 1;
    const tam = tamanhoDaArte(img);
    const nativa = Math.max(img.width / tam.largura, img.height / tam.altura, 1);
    return Math.min(2, nativa);
  }

  async function montarArte(img, resumo) {
    if (document.fonts?.ready) await document.fonts.ready;
    const tam = tamanhoDaArte(img);
    const escala = escalaDaFoto(img);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(tam.largura * escala);
    canvas.height = Math.round(tam.altura * escala);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.scale(escala, escala);
    const dados = dadosDoResumo(resumo);
    if (tam.horizontal) desenharHorizontal(ctx, img, dados);
    else desenharVertical(ctx, img, dados);
    return canvas;
  }

  async function montarArteDestaque(img, resumo, categoria) {
    if (document.fonts?.ready) await document.fonts.ready;
    const escala = img
      ? Math.min(2, Math.max(1, Math.max(img.width / LARGURA, img.height / ALTURA, 1)))
      : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(LARGURA * escala);
    canvas.height = Math.round(ALTURA * escala);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.scale(canvas.width / LARGURA, canvas.height / ALTURA);
    desenharDestaque(ctx, img, dadosDoDestaque(resumo, categoria));
    return canvas;
  }

  function canvasParaBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Não foi possível gerar o stories"))),
        "image/jpeg",
        QUALIDADE
      );
    });
  }

  function nomeArquivo(resumo, categoria) {
    const base = String(resumo?.pelada?.nome || "Pelada")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .trim();
    const cat = CATEGORIAS.find((c) => c.id === categoria);
    const sufixo = cat && cat.id !== "geral" ? ` - ${cat.titulo}` : "";
    return `Stories ${base || "Pelada"}${sufixo}.jpg`;
  }

  async function compartilharBlob(blob, nome) {
    const file = new File([blob], nome, { type: "image/jpeg" });
    try {
      if (navigator.share && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: nome });
        return "share";
      }
    } catch (err) {
      if (err?.name === "AbortError") return "cancelado";
    }

    const cap = window.Capacitor;
    const fs = cap?.Plugins?.Filesystem;
    const share = cap?.Plugins?.Share;
    if (fs && share && typeof cap.isNativePlatform === "function" && cap.isNativePlatform()) {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const raw = String(reader.result || "");
          resolve(raw.includes(",") ? raw.split(",")[1] : raw);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const path = nome.replace(/\//g, "_");
      const written = await fs.writeFile({ path, data, directory: "CACHE", recursive: true });
      let uri = written?.uri;
      if (!uri) {
        const got = await fs.getUri({ path, directory: "CACHE" });
        uri = got?.uri;
      }
      if (uri) {
        await share.share({ files: [uri], dialogTitle: "Postar Stories", title: nome });
        return "share";
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    return "download";
  }

  function abrirPreview(url, horizontal) {
    const modal = document.getElementById("modal-stories");
    const img = document.getElementById("stories-preview");
    if (!modal || !img) return;
    img.src = url;
    img.classList.toggle("horizontal", !!horizontal);
    modal.classList.remove("oculto");
  }

  function fecharPreview() {
    document.getElementById("modal-stories")?.classList.add("oculto");
  }

  async function publicarCanvas(canvas, resumo, categoria) {
    const blob = await canvasParaBlob(canvas);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(blob);
    arteAtual = { blob, nome: nomeArquivo(resumo, categoria), dataUrl: previewUrl, categoria };
    const titulo = document.getElementById("stories-titulo");
    if (titulo) {
      const cat = CATEGORIAS.find((c) => c.id === categoria);
      titulo.textContent = cat && cat.id !== "geral" ? cat.titulo : "Stories da partida";
    }
    document.getElementById("btn-stories-trocar")?.classList.toggle("oculto", !temPro());
    abrirPreview(previewUrl, canvas.width > canvas.height);
    return arteAtual;
  }

  function temPro() {
    return typeof PlanoApp !== "undefined" && PlanoApp.temPro();
  }

  function pedirProParaFoto() {
    if (typeof PlanoApp !== "undefined") {
      PlanoApp.exigirPro("Foto personalizada para stories faz parte do Pelada Oficial Pro.");
    } else if (typeof toast === "function") {
      toast("Foto personalizada para stories faz parte do Pelada Oficial Pro.");
    }
  }

  async function gerarSemFoto(resumo) {
    const canvas = await montarArte(null, resumo);
    return publicarCanvas(canvas, resumo, "geral");
  }

  async function gerarComArquivo(file, resumo) {
    if (!file) return null;
    if (!file.type.startsWith("image/")) {
      toast("Escolha uma imagem");
      return null;
    }
    const img = await carregarArquivo(file);
    const canvas = await montarArte(img, resumo);
    return publicarCanvas(canvas, resumo, "geral");
  }

  async function gerarDestaqueComImagem(img, resumo, categoria) {
    const canvas = await montarArteDestaque(img, resumo, categoria);
    return publicarCanvas(canvas, resumo, categoria);
  }

  async function gerarDestaque(resumo, categoria, file) {
    if (file) {
      if (!file.type.startsWith("image/")) {
        toast("Escolha uma imagem");
        return null;
      }
      const img = await carregarArquivo(file);
      return gerarDestaqueComImagem(img, resumo, categoria);
    }
    const src = fotoDaCategoria(categoria);
    if (src) {
      const img = await carregarImagem(src);
      return gerarDestaqueComImagem(img, resumo, categoria);
    }
    return gerarDestaqueComImagem(null, resumo, categoria);
  }

  function fecharEscolha() {
    document.getElementById("modal-stories-tipo")?.classList.add("oculto");
  }

  function abrirEscolha(resumo) {
    const modal = document.getElementById("modal-stories-tipo");
    const lista = document.getElementById("stories-tipos");
    if (!modal || !lista) {
      return iniciarGeral(resumo);
    }
    const cats = categoriasDisponiveis(resumo);
    lista.innerHTML = cats
      .map((c) => {
        const temFoto = c.id !== "geral" && !!fotoDaCategoria(c.id);
        const dica = c.id === "geral" ? c.nome : `${c.nome}${temFoto ? "" : " · sem foto"}`;
        const seguro = (t) =>
          String(t || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/"/g, "&quot;");
        return `<button type="button" class="stories-tipo" data-stories-tipo="${c.id}">
          <strong>${seguro(c.titulo)}</strong>
          <span>${seguro(dica)}</span>
        </button>`;
      })
      .join("");
    modal.classList.remove("oculto");
  }

  async function iniciarGeral(resumo) {
    if (!temPro()) {
      const gerar = () => gerarSemFoto(resumo);
      if (typeof comLoading === "function") await comLoading(gerar, "Montando o stories...");
      else await gerar();
      return;
    }
    const file = await escolherArquivo();
    if (!file) return;
    const gerar = () => gerarComArquivo(file, resumo);
    if (typeof comLoading === "function") await comLoading(gerar, "Montando o stories...");
    else await gerar();
  }

  async function iniciarDestaque(resumo, categoria) {
    const gerar = () => gerarDestaque(resumo, categoria);
    if (typeof comLoading === "function") await comLoading(gerar, "Montando o stories...");
    else await gerar();
  }

  async function iniciar(resumo) {
    if (!resumo) {
      toast("A súmula ainda não está pronta");
      return;
    }
    resumoAtual = resumo;
    abrirEscolha(resumo);
  }

  async function escolherCategoria(id) {
    fecharEscolha();
    const resumo = resumoAtual || (typeof estado !== "undefined" ? estado.resumoAtual : null);
    if (!resumo) {
      toast("A súmula ainda não está pronta");
      return;
    }
    categoriaAtual = id || "geral";
    if (categoriaAtual === "geral") await iniciarGeral(resumo);
    else await iniciarDestaque(resumo, categoriaAtual);
  }

  async function trocarFotoAtual() {
    if (!temPro()) {
      pedirProParaFoto();
      return;
    }
    fecharPreview();
    const resumo = resumoAtual || (typeof estado !== "undefined" ? estado.resumoAtual : null);
    if (!resumo) return;
    const file = await escolherArquivo();
    if (!file) {
      if (arteAtual) abrirPreview(arteAtual.dataUrl, false);
      return;
    }
    const gerar =
      categoriaAtual === "geral"
        ? () => gerarComArquivo(file, resumo)
        : () => gerarDestaque(resumo, categoriaAtual, file);
    if (typeof comLoading === "function") await comLoading(gerar, "Montando o stories...");
    else await gerar();
  }

  async function compartilharAtual() {
    if (!arteAtual) return;
    const r = await compartilharBlob(arteAtual.blob, arteAtual.nome);
    if (r === "download") toast("Stories salvo no celular");
    else if (r === "share") toast("Stories pronto para postar");
  }

  function ligar() {
    document.getElementById("btn-stories")?.addEventListener("click", async () => {
      try {
        await iniciar(typeof estado !== "undefined" ? estado.resumoAtual : null);
      } catch (err) {
        toast(err.message || "Não foi possível montar o stories");
      }
    });
    document.getElementById("btn-stories-compartilhar")?.addEventListener("click", async () => {
      try {
        await compartilharAtual();
      } catch (err) {
        toast(err.message || "Não foi possível compartilhar");
      }
    });
    document.getElementById("btn-stories-trocar")?.addEventListener("click", async () => {
      try {
        await trocarFotoAtual();
      } catch (err) {
        toast(err.message || "Não foi possível montar o stories");
      }
    });
    document.getElementById("btn-stories-fechar")?.addEventListener("click", fecharPreview);
    document.getElementById("modal-stories-fundo")?.addEventListener("click", fecharPreview);
    document.getElementById("stories-tipos")?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-stories-tipo]");
      if (!btn) return;
      try {
        await escolherCategoria(btn.dataset.storiesTipo);
      } catch (err) {
        toast(err.message || "Não foi possível montar o stories");
      }
    });
    document.getElementById("btn-stories-tipo-fechar")?.addEventListener("click", fecharEscolha);
    document.getElementById("modal-stories-tipo-fundo")?.addEventListener("click", fecharEscolha);
  }

  return {
    dadosDoResumo,
    dadosDoDestaque,
    categoriasDisponiveis,
    fotoDaCategoria,
    fotoEhHorizontal,
    tamanhoDaArte,
    montarArte,
    montarArteDestaque,
    gerarComArquivo,
    gerarDestaque,
    iniciar,
    ligar,
    escalaDaFoto,
    MARCA,
    QUALIDADE,
    CATEGORIAS,
  };
})();

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => StoriesPelada.ligar());
} else {
  StoriesPelada.ligar();
}
