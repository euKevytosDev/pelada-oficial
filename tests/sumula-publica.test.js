const test = require("node:test");
const assert = require("node:assert/strict");
const { novoContexto, rodar, js } = require("./apoio");

function pagina() {
  const c = novoContexto({ usuario: null });
  c.URLSearchParams = URLSearchParams;
  rodar(c, js("sumula-publica.js"));
  return c;
}

const SNAPSHOT = {
  versao: 1,
  pelada: { id: 44, nome: "Terça", status: "ENCERRADA", revisao: 9, encerradaEm: "2026-12-29T21:00:00" },
  classificacao: [
    { id: 7, posicao: 1, nome: "Azul", pontos: 7, jogos: 3, saldo: 4, cor: "#0D47A1" },
    { posicao: 2, nome: "Verde", pontos: 3, jogos: 3, saldo: -4 },
  ],
  partidas: [{ id: 12, numero: 1, timeA: "Azul", timeB: "Verde", golsA: 3, golsB: 1, detalhe: "Gol: Ana" }],
  premios: {
    campeao: { nome: "Azul", detalhe: "7 pts" },
    artilheiro: { nome: "Ana", detalhe: "4 gols" },
    craque: { nome: "Bia", detalhe: "12 pts" },
    garcom: { nome: "Caio", detalhe: "3 assistências" },
    luvaDeOuro: { nome: "Gil", detalhe: "2 sofridos" },
  },
  observacoes: [{ id: 3, jogadorId: 8, jogadorNome: "Ana", texto: "avisar dono@teste.app ou 11 99999-0000" }],
  email: "dono@teste.app",
  pdf: { temFotos: false, paginas: null },
  times: [
    {
      nome: "Azul",
      goleiro: { nome: "Gil", golsSofridos: 2 },
      jogadores: [
        { nome: "Ana", gols: 4, assistencias: 1, amarelos: 0, vermelhos: 0 },
        { nome: "Caio", gols: 1, assistencias: 3, amarelos: 0, vermelhos: 0 },
        { nome: "Bia", gols: 2, assistencias: 2, amarelos: 0, vermelhos: 0 },
        { nome: "Duda", gols: 0, assistencias: 0, amarelos: 1, vermelhos: 0 },
      ],
    },
  ],
  golsSofridos: [{ nome: "Gil", golsSofridos: 2, quantidade: 2 }],
};

test("súmula pública: lê o token do hash e da query", () => {
  const c = pagina();
  c.__loc = { search: "?token=w2kEMkxt7Vwk2rMQ8dNVuA", hash: "" };
  assert.equal(rodar(c, "SumulaPublica.tokenDaLocalizacao(__loc)"), "w2kEMkxt7Vwk2rMQ8dNVuA");
  c.__loc = { search: "", hash: "#/sumula/w2kEMkxt7Vwk2rMQ8dNVuA" };
  assert.equal(rodar(c, "SumulaPublica.tokenDaLocalizacao(__loc)"), "w2kEMkxt7Vwk2rMQ8dNVuA");
  c.__loc = { search: "?token=curto", hash: "" };
  assert.equal(rodar(c, "SumulaPublica.tokenDaLocalizacao(__loc)"), "");
});

test("súmula pública: parser tira IDs, e-mail e telefone", () => {
  const c = pagina();
  c.__snap = SNAPSHOT;
  const lido = rodar(c, "SumulaPublica.parseSnapshot(__snap)");
  assert.equal(lido.pelada.nome, "Terça");
  assert.equal(lido.pelada.id, undefined);
  assert.equal(lido.classificacao[0].id, undefined);
  assert.equal(lido.partidas[0].id, undefined);
  const json = JSON.stringify(lido);
  assert.equal(json.includes("dono@teste.app"), false);
  assert.equal(json.includes("99999-0000"), false);
  assert.equal(json.includes("jogadorId"), false);
  assert.equal(lido.observacoes[0].texto.includes("[oculto]"), true);
});

test("súmula pública: HTML mostra placar, rodadas e destaques", () => {
  const c = pagina();
  c.__snap = rodar(c, `SumulaPublica.parseSnapshot(${JSON.stringify(SNAPSHOT)})`);
  const html = rodar(c, "SumulaPublica.htmlLeitura(__snap)");
  assert.match(html, /Terça/);
  assert.match(html, /Azul/);
  assert.match(html, /3 × 1/);
  assert.match(html, /Campeão/);
  assert.match(html, /Artilheiro/);
  assert.match(html, /Craque/);
  assert.match(html, /Garçom/);
  assert.match(html, /Luva de Ouro/);
  assert.match(html, /Baixar o app Pelada Oficial/);
  assert.equal(html.includes("dono@teste.app"), false);
  assert.equal(html.includes("sp-pdf"), false);
});

test("súmula pública: 404 e 410 têm mensagem limpa", () => {
  const c = pagina();
  const e404 = rodar(c, "SumulaPublica.htmlErro(404)");
  const e410 = rodar(c, "SumulaPublica.htmlErro(410)");
  assert.match(e404, /Súmula não encontrada/);
  assert.match(e410, /não está mais disponível/);
  assert.equal(e404.includes("token"), false);
  assert.equal(e410.includes("revogado_em"), false);
  assert.equal(rodar(c, "SumulaPublica.mensagemErro(500).titulo"), "Súmula não encontrada");
});

test("súmula pública: categorias do story e iniciais de fallback", () => {
  const c = pagina();
  c.__snap = rodar(c, `SumulaPublica.parseSnapshot(${JSON.stringify(SNAPSHOT)})`);
  const cats = rodar(c, "SumulaPublica.categoriasDisponiveis(__snap).map((c) => c.id).join(',')");
  assert.equal(cats, "geral,artilheiro,craque,garcom,luva,campeao");
  assert.equal(rodar(c, "SumulaPublica.iniciais('Ana Clara')"), "AC");
  assert.equal(rodar(c, "SumulaPublica.iniciais('Gil')"), "GI");
  assert.equal(rodar(c, "SumulaPublica.LARGURA"), 1080);
  assert.equal(rodar(c, "SumulaPublica.ALTURA"), 1920);
  assert.equal(rodar(c, "SumulaPublica.MARCA"), "PELADA OFICIAL");
  const moldura = rodar(c, "SumulaPublica.molduraPublica(__snap)");
  assert.equal(moldura.campeao, "Azul");
  assert.equal(moldura.artilheiro, "Ana");
  assert.equal(moldura.garcom, "Caio");
  assert.equal(moldura.goleiro, "Gil");
  assert.equal(moldura.marca, "PELADA OFICIAL");
  assert.equal(rodar(c, "SumulaPublica.pdfDisponivel(__snap)"), false);
  c.__snap.pdf = { temFotos: true, paginas: 2 };
  assert.equal(rodar(c, "SumulaPublica.pdfDisponivel(__snap)"), true);
});

test("súmula pública: PDF aparece só quando o payload traz o arquivo", () => {
  const c = pagina();
  c.__snap = rodar(c, `SumulaPublica.parseSnapshot(${JSON.stringify({ ...SNAPSHOT, pdf: { url: "https://exemplo/sumula.pdf", paginas: 2 } })})`);
  const html = rodar(c, "SumulaPublica.htmlLeitura(__snap)");
  assert.match(html, /Abrir PDF da súmula/);
});

test("súmula pública: story cobre o 9:16 inteiro com a foto", () => {
  const c = pagina();
  c.__snap = rodar(c, `SumulaPublica.parseSnapshot(${JSON.stringify(SNAPSHOT)})`);
  const chamadas = [];
  c.__ctx = {
    fillRect() {},
    fillText() {},
    measureText: (t) => ({ width: String(t || "").length * 10 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    drawImage(...args) {
      chamadas.push(args.slice(1));
    },
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc() {},
    closePath() {},
    stroke() {},
    fill() {},
    clip() {},
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
    globalAlpha: 1,
  };
  c.__foto = { width: 1600, height: 900 };
  rodar(c, "SumulaPublica.desenharStory(__ctx, __snap, 'geral', __foto)");
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0][4], 0);
  assert.equal(chamadas[0][5], 0);
  assert.equal(chamadas[0][6], 1080);
  assert.equal(chamadas[0][7], 1920);
});

test("súmula pública: nome livre vira Campeão e cards mudam por destaque", () => {
  const c = pagina();
  c.__snap = rodar(c, `SumulaPublica.parseSnapshot(${JSON.stringify(SNAPSHOT)})`);
  const html = rodar(c, "SumulaPublica.htmlLeitura(__snap)");
  assert.match(html, /id="sp-nome"/);
  assert.match(html, /id="sp-cats"/);
  const livre = rodar(c, "SumulaPublica.layoutDoStory(__snap, 'artilheiro', 'Duda')");
  assert.equal(livre.titulo, "CAMPEÃO");
  assert.equal(livre.nome, "Duda");
  assert.equal(livre.modo, "premios");
  c.__livre = livre;
  assert.equal(rodar(c, "SumulaPublica.cardsDoRodape(__livre).map((c) => c.titulo + ':' + c.valor).join('|')"), "Artilheiro:Ana|Craque:Bia|Garçom:Caio|Goleiro:Gil");
  assert.equal(rodar(c, "SumulaPublica.layoutDoStory(__snap, 'campeao', '').modo"), "premios");
  assert.equal(rodar(c, "SumulaPublica.layoutDoStory(__snap, 'geral', '').modo"), "premios");
  c.__art = rodar(c, "SumulaPublica.layoutDoStory(__snap, 'artilheiro', '')");
  assert.equal(c.__art.modo, "jogador");
  assert.equal(rodar(c, "SumulaPublica.cardsDoRodape(__art).map((c) => c.titulo + ':' + c.valor).join('|')"), "Pontos:9|Gols:4|Assistências:1");
  c.__gk = rodar(c, "SumulaPublica.layoutDoStory(__snap, 'luva', '')");
  assert.equal(c.__gk.modo, "goleiro");
  assert.equal(rodar(c, "SumulaPublica.cardsDoRodape(__gk).map((c) => c.titulo + ':' + c.valor).join('|')"), "Menos Gols Sofridos:2");
  c.__gar = rodar(c, "SumulaPublica.layoutDoStory(__snap, 'garcom', '')");
  assert.equal(c.__gar.modo, "jogador");
  assert.equal(rodar(c, "SumulaPublica.cardsDoRodape(__gar).map((c) => c.titulo + ':' + c.valor).join('|')"), "Pontos:5|Gols:1|Assistências:3");
  const textos = [];
  c.__ctxTexto = {
    calls: [],
    fillText(texto) { textos.push(String(texto)); },
    measureText(texto) { return { width: String(texto).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    clip() {},
    strokeRect() {},
    fillRect() {},
    drawImage() {},
    arc() {},
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
    globalAlpha: 1,
  };
  rodar(c, "SumulaPublica.desenharStory(__ctxTexto, __snap, 'geral', null, '')");
  assert.ok(textos.includes("PELADA OFICIAL"));
  assert.ok(textos.includes("BAIXE O APP"));
  assert.ok(textos.includes("na Google Play"));
  assert.ok(textos.includes("ANA") || textos.includes("Ana"));
  assert.ok(textos.includes("BIA") || textos.includes("Bia"));
  textos.length = 0;
  rodar(c, "SumulaPublica.desenharStory(__ctxTexto, __snap, 'artilheiro', null, 'Duda')");
  assert.ok(textos.includes("CAMPEÃO"));
  assert.ok(textos.includes("DUDA"));
  assert.ok(textos.includes("Ana"));
  assert.ok(textos.includes("Caio"));
  assert.ok(!textos.includes("PONTOS"));
  const semTimes = {
    ...SNAPSHOT,
    times: [],
    golsSofridos: [],
  };
  c.__semTimes = rodar(c, `SumulaPublica.parseSnapshot(${JSON.stringify(semTimes)})`);
  c.__artSem = rodar(c, "SumulaPublica.layoutDoStory(__semTimes, 'artilheiro', '')");
  assert.equal(rodar(c, "SumulaPublica.cardsDoRodape(__artSem).map((c) => c.titulo + ':' + c.valor).join('|')"), "Pontos:0|Gols:4|Assistências:0");
  c.__gkSem = rodar(c, "SumulaPublica.layoutDoStory(__semTimes, 'luva', '')");
  assert.equal(rodar(c, "SumulaPublica.cardsDoRodape(__gkSem).map((c) => c.titulo + ':' + c.valor).join('|')"), "Menos Gols Sofridos:2");
});

test("súmula pública: bloqueio suave aponta o Google Play e mantém leitura e Story", () => {
  const c = pagina();
  c.__snap = rodar(c, `SumulaPublica.parseSnapshot(${JSON.stringify(SNAPSHOT)})`);
  const html = rodar(c, "SumulaPublica.htmlLeitura(__snap)");
  const ids = rodar(c, "SumulaPublica.BLOQUEIOS.map((b) => b.id).join(',')");
  assert.equal(ids, "historico,estatisticas,favoritos,gestao");
  assert.match(html, /data-bloqueio="historico"/);
  assert.match(html, /data-bloqueio="estatisticas"/);
  assert.match(html, /data-bloqueio="favoritos"/);
  assert.match(html, /data-bloqueio="gestao"/);
  assert.match(html, /Histórico/);
  assert.match(html, /Estatísticas completas/);
  assert.match(html, /Favoritos/);
  assert.match(html, /Gestão de pelada/);
  assert.match(html, /Abrir no Google Play/);
  assert.match(html, /icone-app\.png/);
  assert.match(html, /Ícone do Pelada Oficial/);
  assert.match(html, /play\.google\.com\/store\/apps\/details\?id=com\.rkds\.reidapelada/);
  assert.equal((html.match(/Abrir no Google Play/g) || []).length, 1);
  assert.match(html, /Placar/);
  assert.match(html, /Rodadas/);
  assert.match(html, /Destaques/);
  assert.match(html, /Story 9:16/);
  assert.match(html, /id="sp-estudio"/);
  assert.match(html, /Salvar PNG 9:16/);
});
