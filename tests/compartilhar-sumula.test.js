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
  assert.match(texto, /🏆 Terça — Pelada Oficial/);
  assert.match(texto, /👑 Campeão: Azul/);
  assert.match(texto, /⚽ Artilheiro: Ana/);
  assert.match(texto, /🎯 Garçom: Bia/);
  assert.match(texto, /🧤 Melhor Goleiro: Gil/);
  assert.match(texto, /Veja a súmula e faça seu Story:/);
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
  assert.match(texto, /⚽ Ana levou Artilheiro na Terça!/);
  assert.match(texto, /Coloque sua foto e poste o Story:/);
  assert.match(texto, /#artilheiro/);
  const goleiro = rodar(
    c,
    "CompartilharSumula.mensagemDestaque(__resumo, 'goleiro', 'https://exemplo/sumula.html?token=abc')"
  );
  assert.match(goleiro, /🧤 Gil levou Melhor Goleiro na Terça!/);
  assert.match(goleiro, /#goleiro/);
  const ids = rodar(c, "CompartilharSumula.destaquesDoResumo(__resumo).map((d) => d.id).join(',')");
  assert.equal(ids, "campeao,artilheiro,garcom,goleiro");
});

test("compartilhar: resumo curto leva o link e o Play", () => {
  const c = appShare();
  c.__resumo = RESUMO;
  const texto = rodar(c, "CompartilharSumula.mensagemCurta(__resumo, 'https://exemplo/sumula.html?token=abc')");
  assert.match(texto, /⚽ Terça saiu no Pelada Oficial!/);
  assert.match(texto, /Confira o placar e monte seu Story:/);
  assert.match(texto, /https:\/\/exemplo\/sumula.html\?token=abc/);
  assert.match(texto, /App Android:/);
  assert.match(texto, /play\.google\.com\/store\/apps\/details\?id=com\.rkds\.reidapelada/);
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

test("compartilhar: no app Android o link não sai com localhost", () => {
  const c = appShare();
  c.__loc = {
    origin: "https://localhost",
    protocol: "https:",
    hostname: "localhost",
    port: "",
    pathname: "/index.html",
  };
  assert.equal(
    rodar(c, "CompartilharSumula.urlLeitura('TdesR6RMM9XqiHT-YQ_Tew', __loc)"),
    "https://eukevytosdev.github.io/pelada-oficial/sumula.html?token=TdesR6RMM9XqiHT-YQ_Tew"
  );
  c.Capacitor = { isNativePlatform: () => true };
  c.__locDev = {
    origin: "http://localhost:5599",
    protocol: "http:",
    hostname: "localhost",
    port: "5599",
    pathname: "/index.html",
  };
  assert.equal(
    rodar(c, "CompartilharSumula.urlLeitura('TdesR6RMM9XqiHT-YQ_Tew', __locDev)"),
    "https://eukevytosdev.github.io/pelada-oficial/sumula.html?token=TdesR6RMM9XqiHT-YQ_Tew"
  );
  c.__pub = {
    tokenPublico: "TdesR6RMM9XqiHT-YQ_Tew",
    urlLeitura: "https://localhost/sumula.html?token=TdesR6RMM9XqiHT-YQ_Tew",
  };
  assert.equal(
    rodar(c, "CompartilharSumula.urlDaPublicacao(__pub, __loc)"),
    "https://eukevytosdev.github.io/pelada-oficial/sumula.html?token=TdesR6RMM9XqiHT-YQ_Tew"
  );
});

test("compartilhar: no navegador local o link continua no servidor de teste", () => {
  const c = appShare();
  c.__loc = {
    origin: "http://localhost:5599",
    protocol: "http:",
    hostname: "localhost",
    port: "5599",
    pathname: "/index.html",
  };
  assert.equal(
    rodar(c, "CompartilharSumula.urlLeitura('w2kEMkxt7Vwk2rMQ8dNVuA', __loc)"),
    "http://localhost:5599/sumula.html?token=w2kEMkxt7Vwk2rMQ8dNVuA"
  );
});

test("compartilhar: wa.me leva o CTA do app e o fallback web", () => {
  const c = appShare();
  c.__resumo = RESUMO;
  const texto = rodar(
    c,
    "CompartilharSumula.mensagemGeral(__resumo, 'https://exemplo/sumula.html?token=w2kEMkxt7Vwk2rMQ8dNVuA', 'w2kEMkxt7Vwk2rMQ8dNVuA')"
  );
  assert.match(texto, /https:\/\/exemplo\/sumula.html\?token=w2kEMkxt7Vwk2rMQ8dNVuA/);
  assert.match(texto, /Já tem o app\? reidapelada:\/\/sumula\/w2kEMkxt7Vwk2rMQ8dNVuA/);
  assert.match(texto, /Não tem\? https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.rkds\.reidapelada/);
  const href = rodar(c, `CompartilharSumula.linkWaMe(${JSON.stringify(texto)})`);
  assert.equal(href.startsWith("https://wa.me/?text="), true);
  assert.equal(decodeURIComponent(href.slice("https://wa.me/?text=".length)), texto);
});

test("compartilhar: deep link do Capacitor cai no fallback web", () => {
  const c = appShare();
  c.URL = URL;
  assert.equal(rodar(c, "CompartilharSumula.tokenDoDeepLink('reidapelada://sumula/w2kEMkxt7Vwk2rMQ8dNVuA')"), "w2kEMkxt7Vwk2rMQ8dNVuA");
  assert.equal(
    rodar(c, "CompartilharSumula.tokenDoDeepLink('https://eukevytosdev.github.io/pelada-oficial/sumula.html?token=w2kEMkxt7Vwk2rMQ8dNVuA')"),
    "w2kEMkxt7Vwk2rMQ8dNVuA"
  );
  assert.equal(rodar(c, "CompartilharSumula.tokenDoDeepLink('https://exemplo/#/sumula/w2kEMkxt7Vwk2rMQ8dNVuA')"), "w2kEMkxt7Vwk2rMQ8dNVuA");
  assert.equal(rodar(c, "CompartilharSumula.urlApp('w2kEMkxt7Vwk2rMQ8dNVuA')"), "reidapelada://sumula/w2kEMkxt7Vwk2rMQ8dNVuA");
  c.__loc = { origin: "https://exemplo", pathname: "/index.html", hostname: "exemplo", destino: "", replace(d) { this.destino = d; } };
  assert.equal(
    rodar(c, "CompartilharSumula.abrirDeepLink('reidapelada://sumula/w2kEMkxt7Vwk2rMQ8dNVuA', __loc)"),
    true
  );
  assert.equal(c.__loc.destino, "sumula.html?token=w2kEMkxt7Vwk2rMQ8dNVuA");
  const ouvintes = {};
  c.__cap = {
    addListener(tipo, fn) {
      ouvintes[tipo] = fn;
    },
    getLaunchUrl() {
      return Promise.resolve({ url: "reidapelada://sumula/w2kEMkxt7Vwk2rMQ8dNVuA" });
    },
  };
  c.location.replace = (d) => {
    c.location.destino = d;
  };
  assert.equal(rodar(c, "CompartilharSumula.ligarDeepLink(__cap)"), true);
  ouvintes.appUrlOpen({ url: "https://exemplo/sumula.html?token=w2kEMkxt7Vwk2rMQ8dNVuA" });
  assert.equal(c.location.destino, "sumula.html?token=w2kEMkxt7Vwk2rMQ8dNVuA");
});
