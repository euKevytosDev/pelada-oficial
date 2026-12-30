const test = require("node:test");
const assert = require("node:assert/strict");
const { novoContexto, rodar, js } = require("./apoio");

function stories() {
  const c = novoContexto({ usuario: null });
  rodar(c, "function luvaDeOuroExibicao(p) { return p.goleiroCampeaoPenaltis || p.luvaDeOuro || null; }");
  rodar(c, "function nomeTimeCampeaoResumo(r) { return r?.premios?.campeao?.nome || r?.classificacao?.[0]?.nome || null; }");
  rodar(c, "function formatarDataBr() { return '29/12/2026'; }");
  rodar(c, js("stories.js"));
  return c;
}

test("stories: lê campeão, artilheiro, garçom e goleiro da súmula", () => {
  const c = stories();
  c.__resumo = {
    pelada: { nome: "Terça" },
    premios: {
      campeao: { nome: "Azul", detalhe: "7 pts" },
      artilheiro: { nome: "Ana", detalhe: "gol 4" },
      garcom: { nome: "Bia", detalhe: "ass 3" },
      luvaDeOuro: { nome: "Gil", detalhe: "sofr 2" },
    },
  };
  const d = rodar(c, "StoriesPelada.dadosDoResumo(__resumo)");
  assert.equal(d.campeao, "Azul");
  assert.equal(d.artilheiro, "Ana");
  assert.equal(d.garcom, "Bia");
  assert.equal(d.goleiro, "Gil");
  assert.equal(d.pelada, "Terça");
  assert.equal(d.detalheArtilheiro, "4 gols");
  assert.equal(d.detalheGarcom, "3 assistências");
  assert.equal(d.detalheGoleiro, "2 sofridos");
  assert.equal(rodar(c, "StoriesPelada.MARCA"), "Rei da Pelada - Sorteio/Stats");
});

test("stories: foto larga vira layout horizontal", () => {
  const c = stories();
  assert.equal(rodar(c, "StoriesPelada.fotoEhHorizontal(1600, 900)"), true);
  assert.equal(rodar(c, "StoriesPelada.fotoEhHorizontal(900, 1600)"), false);
  assert.equal(rodar(c, "StoriesPelada.fotoEhHorizontal(1000, 1000)"), false);
  const horizontal = rodar(c, "StoriesPelada.tamanhoDaArte({ width: 1600, height: 900 })");
  const vertical = rodar(c, "StoriesPelada.tamanhoDaArte({ width: 900, height: 1600 })");
  assert.equal(horizontal.horizontal, true);
  assert.equal(horizontal.largura, 1920);
  assert.equal(horizontal.altura, 1080);
  assert.equal(vertical.horizontal, false);
  assert.equal(vertical.largura, 1080);
  assert.equal(vertical.altura, 1920);
});

test("stories: foto grande sobe a resolução da arte sem passar de 2x", () => {
  const c = stories();
  assert.equal(rodar(c, "StoriesPelada.QUALIDADE"), 1);
  assert.equal(rodar(c, "StoriesPelada.escalaDaFoto({ width: 900, height: 1600 })"), 1);
  assert.equal(rodar(c, "StoriesPelada.escalaDaFoto({ width: 2160, height: 3840 })"), 2);
  assert.equal(rodar(c, "StoriesPelada.escalaDaFoto({ width: 4000, height: 6000 })"), 2);
  assert.equal(rodar(c, "StoriesPelada.escalaDaFoto({ width: 1600, height: 900 })"), 1);
  assert.equal(rodar(c, "StoriesPelada.escalaDaFoto({ width: 3840, height: 2160 })"), 2);
});

test("stories: prêmio vazio aparece como travessão", () => {
  const c = stories();
  const d = rodar(c, "StoriesPelada.dadosDoResumo({ pelada: { nome: '' }, premios: {} })");
  assert.equal(d.campeao, "Campeão");
  assert.equal(d.artilheiro, "—");
  assert.equal(d.garcom, "—");
  assert.equal(d.goleiro, "—");
  assert.equal(d.pelada, "Pelada");
});

test("stories: categorias sem dado ficam de fora do seletor", () => {
  const c = stories();
  c.__resumo = {
    pelada: { nome: "Terça" },
    premios: {
      campeao: { nome: "Azul", detalhe: "7 pts" },
      artilheiro: { nome: "Ana", detalhe: "gol 4" },
    },
  };
  const cats = rodar(c, "StoriesPelada.categoriasDisponiveis(__resumo).map((c) => c.id)");
  assert.deepEqual([...cats], ["geral", "artilheiro", "campeao"]);
});

test("stories: destaque individual lê nome, métrica, pelada e organizador", () => {
  const c = stories();
  rodar(c, "function getUsuario() { return { nome: 'Rafa' }; }");
  c.__resumo = {
    pelada: { nome: "Terça" },
    premios: {
      campeao: { nome: "Azul", detalhe: "7 pts" },
      artilheiro: { nome: "Ana", detalhe: "gol 4" },
      craque: { nome: "Bia", detalhe: "12 pts" },
      garcom: { nome: "Caio", detalhe: "ass 3" },
      luvaDeOuro: { nome: "Gil", detalhe: "sofr 2" },
    },
  };
  const art = rodar(c, "StoriesPelada.dadosDoDestaque(__resumo, 'artilheiro')");
  assert.equal(art.titulo, "Artilheiro");
  assert.equal(art.nome, "Ana");
  assert.equal(art.detalhe, "4 gols");
  assert.equal(art.pelada, "Terça");
  assert.equal(art.organizador, "Rafa");
  const craque = rodar(c, "StoriesPelada.dadosDoDestaque(__resumo, 'craque')");
  assert.equal(craque.nome, "Bia");
  assert.equal(craque.detalhe, "12 pts");
  const luva = rodar(c, "StoriesPelada.dadosDoDestaque(__resumo, 'luva')");
  assert.equal(luva.titulo, "Luva de Ouro");
  assert.equal(luva.detalhe, "2 sofridos");
  const camp = rodar(c, "StoriesPelada.dadosDoDestaque(__resumo, 'campeao')");
  assert.equal(camp.nome, "Azul");
  assert.equal(camp.detalhe, "7 pts");
});
