const test = require("node:test");
const assert = require("node:assert/strict");
const { novoContexto, rodar, js, memoria } = require("./apoio");

function appShare() {
  const c = novoContexto({ usuario: { id: 7, nome: "Rafa" }, storage: memoria() });
  c.URLSearchParams = URLSearchParams;
  rodar(c, js("compartilhar-sumula.js"));
  return c;
}

const RESUMO = {
  pelada: { nome: "Terça" },
  premios: {
    campeao: { nome: "Azul" },
    artilheiro: { nome: "Ana" },
    garcom: { nome: "Bia" },
    luvaDeOuro: { nome: "Gil" },
  },
};

test("compartilhar: monta wa.me da súmula geral com o link", () => {
  const c = appShare();
  c.__resumo = RESUMO;
  const texto = rodar(c, "CompartilharSumula.mensagemGeral(__resumo, 'https://exemplo/sumula.html?token=abc')");
  assert.match(texto, /Súmula da Terça/);
  assert.match(texto, /Time Campeão: Azul/);
  assert.match(texto, /Artilheiro: Ana/);
  assert.match(texto, /Melhor Goleiro: Gil/);
  assert.match(texto, /https:\/\/exemplo\/sumula.html\?token=abc/);
  const href = rodar(c, `CompartilharSumula.linkWaMe(${JSON.stringify(texto)})`);
  assert.equal(href.startsWith("https://wa.me/?text="), true);
  assert.equal(decodeURIComponent(href.slice("https://wa.me/?text=".length)), texto);
});

test("compartilhar: atalho por destaque leva o link com âncora", () => {
  const c = appShare();
  c.__resumo = RESUMO;
  const texto = rodar(
    c,
    "CompartilharSumula.mensagemDestaque(__resumo, 'artilheiro', 'https://exemplo/sumula.html?token=abc')"
  );
  assert.match(texto, /Artilheiro da Terça: Ana/);
  assert.match(texto, /#artilheiro/);
  const ids = rodar(c, "CompartilharSumula.destaquesDoResumo(__resumo).map((d) => d.id).join(',')");
  assert.equal(ids, "campeao,artilheiro,garcom,goleiro");
});

test("compartilhar: publica e revoga o link da súmula", async () => {
  const c = appShare();
  const chamadas = [];
  c.PeladaAPI = {
    publicarSumulaPublica: async (id) => {
      chamadas.push(["publicar", id]);
      return { tokenPublico: "w2kEMkxt7Vwk2rMQ8dNVuA", status: "PUBLICADA", urlLeitura: "https://exemplo/#/sumula/w2kEMkxt7Vwk2rMQ8dNVuA" };
    },
    revogarSumulaPublica: async (id) => {
      chamadas.push(["revogar", id]);
      return { status: "REVOGADA", ativo: false };
    },
  };
  const pub = await c.PeladaAPI.publicarSumulaPublica(12);
  rodar(c, "CompartilharSumula.gravarPublicacao(12, { tokenPublico: 'w2kEMkxt7Vwk2rMQ8dNVuA' }, localStorage, 7)");
  assert.equal(rodar(c, "CompartilharSumula.lerPublicacao(12, localStorage, 7).tokenPublico"), "w2kEMkxt7Vwk2rMQ8dNVuA");
  const rev = await c.PeladaAPI.revogarSumulaPublica(12);
  rodar(c, "CompartilharSumula.limparPublicacao(12, localStorage, 7)");
  assert.equal(rodar(c, "CompartilharSumula.lerPublicacao(12, localStorage, 7)"), null);
  assert.equal(pub.status, "PUBLICADA");
  assert.equal(rev.status, "REVOGADA");
  assert.equal(chamadas.map((x) => x.join(":")).join("|"), "publicar:12|revogar:12");
});

test("compartilhar: url de leitura usa a página pública", () => {
  const c = appShare();
  c.__loc = { origin: "https://eukevytosdev.github.io", pathname: "/pelada-oficial/index.html", hostname: "eukevytosdev.github.io" };
  assert.equal(
    rodar(c, "CompartilharSumula.urlLeitura('w2kEMkxt7Vwk2rMQ8dNVuA', __loc)"),
    "https://eukevytosdev.github.io/pelada-oficial/sumula.html?token=w2kEMkxt7Vwk2rMQ8dNVuA"
  );
});
