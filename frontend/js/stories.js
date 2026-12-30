/**
 * Stories da partida: foto + moldura com campeão, artilheiro, garçom e goleiro.
 * A arte sai em 1080×1920, pronta para o Stories.
 */
const StoriesPelada = (() => {
  const LARGURA = 1080;
  const ALTURA = 1920;
  const MARCA = "Rei da Pelada - Sorteio/Stats";
  const TOPO = 128;
  const BASE_MARCA = 1636;
  const QUALIDADE = 1;
  const VERDE = "#1faa6c";
  const VERDE_SUAVE = "rgba(31, 170, 108, 0.55)";

  let arteAtual = null;
  let previewUrl = null;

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
    if (tipo === "goleiro") {
      const sofr = n(/(\d+)\s*sofr/i) ?? n(/^sofr\s*(\d+)/i);
      if (sofr != null) return sofr === 1 ? "1 sofrido" : `${sofr} sofridos`;
    }
    return raw;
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
    };
  }

  function fotoEhHorizontal(largura, altura) {
    return Number(largura) > Number(altura);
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

  function bolaFutebol(ctx, x, y, r, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = "#f4f7f5";
    ctx.fill();
    ctx.strokeStyle = "rgba(7, 26, 20, 0.55)";
    ctx.lineWidth = Math.max(1.4, r * 0.08);
    ctx.stroke();
    ctx.fillStyle = "rgba(7, 26, 20, 0.78)";
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const px = x + Math.cos(a) * r * 0.34;
      const py = y + Math.sin(a) * r * 0.34;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(7, 26, 20, 0.45)";
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.34, y + Math.sin(a) * r * 0.34);
      ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    ctx.restore();
  }

  function bolasDoRodape(ctx) {
    bolaFutebol(ctx, 118, 1768, 24, 0.42);
    bolaFutebol(ctx, 214, 1818, 17, 0.32);
    bolaFutebol(ctx, 866, 1818, 17, 0.32);
    bolaFutebol(ctx, 962, 1768, 24, 0.42);
    bolaFutebol(ctx, 540, 1788, 15, 0.26);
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

  function faixa(ctx, y, h, de, para) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, de);
    g.addColorStop(1, para);
    ctx.fillStyle = g;
    ctx.fillRect(0, y, LARGURA, h);
  }

  function marca(ctx) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.font = "700 36px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(MARCA, LARGURA / 2, BASE_MARCA);
    ctx.restore();
  }

  function blocoPremio(ctx, x, y, w, titulo, nome, detalhe) {
    ctx.save();
    roundRect(ctx, x, y, w, 176, 28);
    ctx.fillStyle = "rgba(7, 26, 20, 0.78)";
    ctx.fill();
    ctx.strokeStyle = VERDE_SUAVE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 26px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(titulo.toUpperCase(), x + w / 2, y + 46);
    ctx.fillStyle = "#ffffff";
    fonteQueCabe(ctx, nome, w - 28, "700", "'DM Sans', sans-serif", 34, 22);
    ctx.fillText(cortarTexto(ctx, nome, w - 28), x + w / 2, y + 100);
    if (detalhe) {
      ctx.fillStyle = "rgba(216, 245, 231, 0.9)";
      fonteQueCabe(ctx, detalhe, w - 28, "500", "'DM Sans', sans-serif", 22, 16);
      ctx.fillText(cortarTexto(ctx, detalhe, w - 28), x + w / 2, y + 140);
    }
    ctx.restore();
  }

  function cabecalhoCampeao(ctx, dados, yTitulo) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(245, 197, 24, 0.92)";
    ctx.font = "700 26px 'Barlow Condensed', sans-serif";
    ctx.fillText("REI DA PELADA", LARGURA / 2, yTitulo);
    ctx.fillStyle = "#f5c518";
    ctx.font = "700 34px 'Barlow Condensed', sans-serif";
    ctx.fillText("TIME CAMPEÃO", LARGURA / 2, yTitulo + 48);
    ctx.fillStyle = "#ffffff";
    const nome = dados.campeao.toUpperCase();
    fonteQueCabe(ctx, nome, 920, "700", "'Barlow Condensed', sans-serif", 96, 48);
    ctx.fillText(cortarTexto(ctx, nome, 920), LARGURA / 2, yTitulo + 140);
    ctx.strokeStyle = "rgba(245, 197, 24, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(LARGURA / 2 - 86, yTitulo + 162);
    ctx.lineTo(LARGURA / 2 + 86, yTitulo + 162);
    ctx.stroke();
    ctx.fillStyle = "rgba(232, 255, 241, 0.9)";
    ctx.font = "500 30px 'DM Sans', sans-serif";
    const linha = [dados.pelada, dados.data].filter(Boolean).join("  ·  ");
    ctx.fillText(cortarTexto(ctx, linha, 920), LARGURA / 2, yTitulo + 206);
    ctx.restore();
  }

  function premios(ctx, dados, y) {
    const gap = 18;
    const w = (LARGURA - 96 - gap * 2) / 3;
    blocoPremio(ctx, 48, y, w, "Artilheiro", dados.artilheiro, dados.detalheArtilheiro);
    blocoPremio(ctx, 48 + w + gap, y, w, "Garçom", dados.garcom, dados.detalheGarcom);
    blocoPremio(ctx, 48 + (w + gap) * 2, y, w, "Goleiro", dados.goleiro, dados.detalheGoleiro);
  }

  function desenharVertical(ctx, img, dados) {
    desenharCover(ctx, img, 0, 0, LARGURA, ALTURA);
    faixa(ctx, 0, 500, "rgba(7, 26, 20, 0.78)", "rgba(7, 26, 20, 0)");
    faixa(ctx, 1180, 740, "rgba(7, 26, 20, 0)", "rgba(7, 26, 20, 0.92)");
    moldura(ctx, 28, 28, LARGURA - 56, ALTURA - 56, 36);
    cabecalhoCampeao(ctx, dados, TOPO);
    premios(ctx, dados, 1388);
    marca(ctx);
    bolasDoRodape(ctx);
  }

  function desenharHorizontal(ctx, img, dados) {
    const fundo = ctx.createLinearGradient(0, 0, 0, ALTURA);
    fundo.addColorStop(0, "#0b3d2e");
    fundo.addColorStop(0.45, "#0f4f3b");
    fundo.addColorStop(1, "#071a14");
    ctx.fillStyle = fundo;
    ctx.fillRect(0, 0, LARGURA, ALTURA);
    moldura(ctx, 28, 28, LARGURA - 56, ALTURA - 56, 36);
    cabecalhoCampeao(ctx, dados, TOPO);

    const fotoX = 64;
    const fotoW = LARGURA - 128;
    const aspecto = img.width / Math.max(1, img.height);
    const fotoH = Math.max(500, Math.min(700, Math.round(fotoW / Math.max(1.15, aspecto))));
    const areaTopo = 500;
    const areaBase = 1360;
    const fotoY = areaTopo + Math.round((areaBase - areaTopo - fotoH) / 2);
    ctx.save();
    roundRect(ctx, fotoX, fotoY, fotoW, fotoH, 28);
    ctx.clip();
    desenharCover(ctx, img, fotoX, fotoY, fotoW, fotoH);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = VERDE;
    ctx.lineWidth = 5;
    roundRect(ctx, fotoX, fotoY, fotoW, fotoH, 28);
    ctx.stroke();
    ctx.restore();

    premios(ctx, dados, 1388);
    marca(ctx);
    bolasDoRodape(ctx);
  }

  function escalaDaFoto(img) {
    const nativa = Math.max(img.width / LARGURA, img.height / ALTURA, 1);
    return Math.min(2, nativa);
  }

  async function montarArte(img, resumo) {
    if (document.fonts?.ready) await document.fonts.ready;
    const escala = escalaDaFoto(img);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(LARGURA * escala);
    canvas.height = Math.round(ALTURA * escala);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.scale(escala, escala);
    const dados = dadosDoResumo(resumo);
    if (fotoEhHorizontal(img.width, img.height)) desenharHorizontal(ctx, img, dados);
    else desenharVertical(ctx, img, dados);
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

  function nomeArquivo(resumo) {
    const base = String(resumo?.pelada?.nome || "Pelada")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .trim();
    return `Stories ${base || "Pelada"}.jpg`;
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

  function abrirPreview(url) {
    const modal = document.getElementById("modal-stories");
    const img = document.getElementById("stories-preview");
    if (!modal || !img) return;
    img.src = url;
    modal.classList.remove("oculto");
  }

  function fecharPreview() {
    document.getElementById("modal-stories")?.classList.add("oculto");
  }

  async function gerarComArquivo(file, resumo) {
    if (!file) return null;
    if (!file.type.startsWith("image/")) {
      toast("Escolha uma imagem");
      return null;
    }
    const img = await carregarArquivo(file);
    const canvas = await montarArte(img, resumo);
    const blob = await canvasParaBlob(canvas);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(blob);
    arteAtual = { blob, nome: nomeArquivo(resumo), dataUrl: previewUrl };
    abrirPreview(previewUrl);
    return arteAtual;
  }

  async function iniciar(resumo) {
    if (!resumo) {
      toast("A súmula ainda não está pronta");
      return;
    }
    const file = await escolherArquivo();
    if (!file) return;
    const gerar = () => gerarComArquivo(file, resumo);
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
      fecharPreview();
      try {
        await iniciar(typeof estado !== "undefined" ? estado.resumoAtual : null);
      } catch (err) {
        toast(err.message || "Não foi possível montar o stories");
      }
    });
    document.getElementById("btn-stories-fechar")?.addEventListener("click", fecharPreview);
    document.getElementById("modal-stories-fundo")?.addEventListener("click", fecharPreview);
  }

  return {
    dadosDoResumo,
    fotoEhHorizontal,
    montarArte,
    gerarComArquivo,
    iniciar,
    ligar,
    escalaDaFoto,
    MARCA,
    QUALIDADE,
  };
})();

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => StoriesPelada.ligar());
} else {
  StoriesPelada.ligar();
}
