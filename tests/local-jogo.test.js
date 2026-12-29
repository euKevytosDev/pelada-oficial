const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const js = (nome) => fs.readFileSync(path.join(__dirname, "../frontend/js", nome), "utf8");

function memoria() {
  const dados = new Map();
  return {
    getItem: (k) => (dados.has(k) ? dados.get(k) : null),
    setItem: (k, v) => dados.set(k, String(v)),
    removeItem: (k) => dados.delete(k),
  };
}

function novoJogo(nomes = ["Ana", "Bia", "Caio", "Davi"]) {
  const LocalJogo = vm.runInNewContext(`${js("local-jogo.js")}\nLocalJogo;`, {
    localStorage: memoria(),
    console,
    setTimeout,
    clearTimeout,
  });
  LocalJogo.iniciarPeladaLocal({ peladaId: 7, nome: "Teste", quantidadeTimes: 2, jogadores: [] });
  nomes.forEach((nome) => LocalJogo.adicionarJogador({ nome, estrelas: 3, goleiro: false }));
  return LocalJogo;
}

function comPartidaAberta() {
  const jogo = novoJogo();
  jogo.sortearTimesLocal();
  const [a, b] = jogo.obter().times;
  jogo.iniciarPartidaLocal(a.id, b.id);
  return jogo;
}

function comRodadaFinalizada() {
  const jogo = comPartidaAberta();
  const s = jogo.obter();
  jogo.finalizarPartidaLocal(s.partida, s.times);
  return jogo;
}

test("sorteia e permite sortear de novo enquanto só há times", () => {
  const jogo = novoJogo();
  jogo.sortearTimesLocal();
  assert.equal(jogo.temTimesOuRodadas(), true);
  assert.equal(jogo.temRodadasOuPartida(), false);
  jogo.sortearTimesLocal();
  assert.equal(jogo.obter().times.length, 2);
});

test("recusa sortear com partida aberta e mantém tudo", () => {
  const jogo = comPartidaAberta();
  const antes = JSON.stringify(jogo.obter());
  assert.equal(jogo.temPartidaAberta(), true);
  assert.throws(() => jogo.sortearTimesLocal(), /já tem partidas/);
  assert.equal(JSON.stringify(jogo.obter()), antes);
});

test("recusa sortear com rodada finalizada e mantém tudo", () => {
  const jogo = comRodadaFinalizada();
  const antes = JSON.stringify(jogo.obter());
  assert.equal(jogo.obter().rodadasFinalizadas.length, 1);
  assert.throws(() => jogo.sortearTimesLocal(), /já tem partidas/);
  assert.equal(JSON.stringify(jogo.obter()), antes);
});

test("recusa nome vazio ou repetido (sem diferenciar caixa e espaços)", () => {
  const jogo = novoJogo(["Ana"]);
  assert.throws(() => jogo.adicionarJogador({ nome: "  ", estrelas: 3, goleiro: false }), /Informe o nome/);
  assert.throws(() => jogo.adicionarJogador({ nome: " aNA ", estrelas: 5, goleiro: false }), /já está/);
  assert.equal(jogo.listarJogadores().length, 1);
});

test("mesmo nome pode existir na linha e no gol, como no elenco", () => {
  const jogo = novoJogo(["Ana"]);
  jogo.adicionarJogador({ nome: "Ana", estrelas: 0, goleiro: true });
  assert.equal(jogo.listarJogadores().length, 2);
});

test("renomear para um nome existente é recusado; editar só as estrelas não", () => {
  const jogo = novoJogo(["Ana", "Bia"]);
  const bia = jogo.listarJogadores().find((j) => j.nome === "Bia");
  assert.throws(() => jogo.atualizarJogador(bia.id, { nome: "ana" }), /já está/);
  jogo.atualizarJogador(bia.id, { nome: "Bia", estrelas: 5 });
  assert.equal(jogo.listarJogadores().find((j) => j.id === bia.id).estrelas, 5);
});

test("remover jogador tira também do time (senão o servidor recusa a súmula)", () => {
  const jogo = novoJogo();
  jogo.sortearTimesLocal();
  const saiu = jogo.listarJogadores()[0];
  jogo.removerJogador(saiu.id);
  const payload = jogo.montarPayloadSync();
  const noTime = payload.times.flatMap((t) => t.jogadorClientIds);
  assert.equal(noTime.includes(String(saiu.id)), false);
  assert.equal(noTime.length, 3);
});

test("PeladaAPI.criar envia Idempotency-Key e não repete sozinha", async () => {
  const pedidos = [];
  const contexto = {
    localStorage: memoria(),
    sessionStorage: memoria(),
    location: { hostname: "localhost", protocol: "http:" },
    navigator: { onLine: true },
    document: { addEventListener() {}, getElementById: () => null },
    addEventListener() {},
    console,
    setTimeout,
    clearTimeout,
    fetch: async (url, opcoes) => {
      pedidos.push({ url, opcoes });
      throw new TypeError("Failed to fetch");
    },
  };
  contexto.window = contexto;
  const PeladaAPI = vm.runInNewContext(`${js("api.js")}\nPeladaAPI;`, contexto);

  await assert.rejects(PeladaAPI.criar({ nome: "X", quantidadeTimes: 2 }, "chave-1"));
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].opcoes.headers["Idempotency-Key"], "chave-1");
});
