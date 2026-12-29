const test = require("node:test");
const assert = require("node:assert/strict");
const { memoria, carregarJogo, entrar, rodar } = require("./apoio");

const V4 = "pelada_jogo_local_v4";
const V3 = "pelada_jogo_local_v3";
const nomes = (jogo) => Array.from(jogo.listarJogadores(), (j) => j.nome);

function comAna(opcoes) {
  const t = carregarJogo(opcoes);
  t.jogo.iniciarPeladaLocal({ peladaId: 7, nome: "Terça", quantidadeTimes: 2, jogadores: [{ nome: "Ana" }] });
  return t;
}

/* ---------- por conta ---------- */

test("cada conta tem o próprio jogo no mesmo celular", () => {
  const { c, jogo, storage } = comAna();
  assert.deepEqual(storage.chaves().filter((k) => k.startsWith(V4)), [`${V4}_u_1`]);

  entrar(c, { id: 2 }, false);
  assert.equal(jogo.obter(), null);
  jogo.iniciarPeladaLocal({ peladaId: 9, jogadores: [{ nome: "Bia" }] });
  jogo.limpar();

  entrar(c, { id: 1 }, false);
  assert.deepEqual(nomes(jogo), ["Ana"]);
});

test("sem sessão não lê nem grava jogo", () => {
  const { c, jogo, storage } = comAna();
  const antes = storage.getItem(`${V4}_u_1`);
  rodar(c, "limparSessao()");
  assert.equal(jogo.obter(), null);
  assert.throws(() => jogo.salvarTimes([{ id: 1 }]), /Entre na conta/);
  assert.equal(storage.getItem(`${V4}_u_1`), antes);
});

test("chave global antiga migra para o dono marcado", () => {
  const raw = JSON.stringify({ versao: 4, peladaId: 7, jogadores: [{ id: "lj-1", nome: "Ana" }] });
  const storage = memoria({ [V4]: raw, pelada_usuario_id_ativo: "1" });
  const { jogo } = carregarJogo({ storage });
  assert.deepEqual(nomes(jogo), ["Ana"]);
  assert.equal(storage.getItem(V4), null);
  assert.equal(storage.getItem(`${V4}_u_1`), raw);
});

test("chave global sem dono não é entregue a quem acabou de entrar", () => {
  const raw = JSON.stringify({ versao: 4, peladaId: 7, jogadores: [{ id: "lj-1", nome: "Ana" }] });
  const storage = memoria({ [V4]: raw });
  const { c, jogo, cofre } = carregarJogo({ storage, usuario: null });
  rodar(c, "salvarSessao('t', { id: 2 }); localStorage.setItem(DONO_KEY, '2')");
  assert.equal(jogo.obter(), null);
  assert.equal(storage.getItem(`${V4}_sem_dono`), raw);

  assert.equal(cofre.adotarSemDono(V4), true);
  assert.deepEqual(nomes(jogo), ["Ana"]);
});

test("migração não sobrescreve jogo que a conta já tem", () => {
  const { jogo, cofre, storage } = comAna();
  storage.setItem("pelada_usuario_id_ativo", "1");
  storage.setItem(V4, '{"peladaId":3}');
  assert.deepEqual(nomes(jogo), ["Ana"]);
  const [q] = cofre.listarQuarentena();
  assert.equal(q.motivo, "conflito");
  assert.equal(q.conteudo, '{"peladaId":3}');
});

test("limparSessao mantém o marcador de dono e o jogo", () => {
  const { c, storage } = comAna();
  storage.setItem("pelada_usuario_id_ativo", "1");
  rodar(c, "limparSessao()");
  assert.equal(storage.getItem("pelada_token"), null);
  assert.equal(storage.getItem("pelada_usuario_id_ativo"), "1");
  assert.ok(storage.getItem(`${V4}_u_1`));
});

/* ---------- quarentena ---------- */

for (const [caso, ruim] of [
  ["JSON cortado", '{"peladaId":7,"jogadores":[{"id"'],
  ["JSON que não é objeto", "[1,2]"],
  ["lista com tipo errado", '{"peladaId":7,"times":"x"}'],
]) {
  test(`quarentena: ${caso} é preservado e não vira snapshot vazio`, () => {
    const storage = memoria({ [`${V4}_u_1`]: ruim });
    const { jogo, cofre } = carregarJogo({ storage });
    assert.throws(() => jogo.salvarTimes([{ id: 1 }]), /danificados/);
    assert.equal(storage.getItem(`${V4}_u_1`), null);
    const [q] = cofre.listarQuarentena();
    assert.equal(q.conteudo, ruim);
    assert.equal(q.motivo, "corrompido");
  });
}

test("quarentena: com snapshot bom na sessão, o jogo é recuperado", () => {
  const { jogo, cofre, storage } = comAna();
  storage.setItem(`${V4}_u_1`, "{lixo");
  assert.deepEqual(nomes(jogo), ["Ana"]);
  jogo.adicionarJogador({ nome: "Bia", estrelas: 3 });
  assert.deepEqual(JSON.parse(storage.getItem(`${V4}_u_1`)).jogadores.map((j) => j.nome), ["Ana", "Bia"]);
  assert.equal(cofre.listarQuarentena()[0].conteudo, "{lixo");
});

test("quarentena: iniciar ou limpar jogo não apaga conteúdo ilegível", () => {
  for (const acao of [(j) => j.iniciarPeladaLocal({ peladaId: 8 }), (j) => j.limpar()]) {
    const { jogo, cofre } = carregarJogo({ storage: memoria({ [`${V4}_u_1`]: "{lixo" }) });
    acao(jogo);
    assert.equal(cofre.listarQuarentena()[0].conteudo, "{lixo");
  }
});

test("quarentena: sem espaço para copiar, o original fica e ninguém grava por cima", () => {
  const ruim = "{lixo".padEnd(300, "x");
  const storage = memoria({ [`${V4}_u_1`]: ruim });
  const { jogo } = carregarJogo({ storage });
  storage.cota = storage.uso();
  jogo.iniciarPeladaLocal({ peladaId: 8, jogadores: [{ nome: "Bia" }] });
  assert.equal(storage.getItem(`${V4}_u_1`), ruim);
  assert.equal(jogo.temNaoGravado(), true);
  assert.deepEqual(nomes(jogo), ["Bia"]);

  storage.cota = Infinity;
  jogo.adicionarJogador({ nome: "Caio", estrelas: 3 });
  assert.equal(jogo.temNaoGravado(), false);
  assert.equal(JSON.parse(storage.getItem(`${V4}_u_1`)).jogadores.length, 2);
});

test("quarentena de uma conta não aparece para outra", () => {
  const { c, jogo, cofre } = carregarJogo({ storage: memoria({ [`${V4}_u_1`]: "{lixo" }) });
  jogo.obter();
  entrar(c, { id: 2 }, false);
  assert.equal(cofre.listarQuarentena().length, 0);
  cofre.descartarQuarentena();
  entrar(c, { id: 1 }, false);
  assert.equal(cofre.listarQuarentena().length, 1);
});

/* ---------- cota ---------- */

test("cota: último snapshot bom fica gravado, jogo segue e avisa", () => {
  const { c, jogo, storage } = comAna();
  rodar(c, "var avisos = []; function aoProblemaDeArmazenamento(t) { avisos.push(t); }");
  const bom = storage.getItem(`${V4}_u_1`);
  storage.cota = storage.uso();

  jogo.adicionarJogador({ nome: "Bia", estrelas: 3 });
  assert.equal(storage.getItem(`${V4}_u_1`), bom);
  assert.deepEqual(nomes(jogo), ["Ana", "Bia"]);
  assert.equal(jogo.temNaoGravado(), true);
  assert.deepEqual([...rodar(c, "avisos")], ["cota"]);

  storage.cota = Infinity;
  jogo.salvarCronometro({ partidaId: "x" });
  assert.equal(jogo.temNaoGravado(), false);
  assert.equal(JSON.parse(storage.getItem(`${V4}_u_1`)).jogadores.length, 2);
});

/* ---------- v3 → v4 ---------- */

const jogoV3 = {
  peladaId: 7,
  times: [
    { id: 1, nome: "A", jogadores: [{ id: 10, nome: "Ana", estrelas: 4 }], goleiro: { id: 11, nome: "Gil" } },
    { id: 2, nome: "B", jogadores: [{ id: 12, nome: "Bia", estrelas: 2 }] },
  ],
  partida: null,
  rodadasFinalizadas: [{ id: "lp-4", numeroRodada: 1, timeA: { id: 1 }, timeB: { id: 2 }, golsTimeA: 1 }],
};

test("v3 → v4 leva jogadores e rodadas e só então remove o v3", () => {
  const storage = memoria({ [V3]: JSON.stringify(jogoV3), pelada_usuario_id_ativo: "1" });
  const { jogo } = carregarJogo({ storage });
  const s = jogo.obter();
  assert.deepEqual(nomes(jogo).sort(), ["Ana", "Bia", "Gil"]);
  assert.equal(s.rodadasFinalizadas.length, 1);
  assert.equal(s.seqPartida, 4);
  assert.equal(JSON.parse(storage.getItem(`${V4}_u_1`)).jogadores.length, 3);
  assert.deepEqual(storage.chaves().filter((k) => k.startsWith(V3)), []);
  assert.equal(jogo.montarPayloadSync().jogadores.length, 3);
});

test("v3 → v4 sem espaço: v3 intacto, jogo legível; migra quando couber", () => {
  const raw = JSON.stringify(jogoV3);
  const storage = memoria({ [`${V3}_u_1`]: raw });
  const { jogo } = carregarJogo({ storage });
  storage.cota = storage.uso() + 50;
  assert.equal(jogo.listarJogadores().length, 3);
  assert.equal(storage.getItem(`${V3}_u_1`), raw);
  assert.equal(storage.getItem(`${V4}_u_1`), null);

  storage.cota = Infinity;
  assert.equal(jogo.listarJogadores().length, 3);
  assert.equal(storage.getItem(`${V3}_u_1`), null);
  assert.ok(storage.getItem(`${V4}_u_1`));
});

test("v3 ilegível vai para a quarentena", () => {
  const { jogo, cofre } = carregarJogo({ storage: memoria({ [`${V3}_u_1`]: "{v3" }) });
  assert.equal(jogo.obter(), null);
  assert.equal(cofre.listarQuarentena()[0].conteudo, "{v3");
});

/* ---------- envio não troca de conta ---------- */

test("pedido em nova tentativa não sai com o login de outra conta", async () => {
  const { c } = carregarJogo();
  const tokens = [];
  c.setTimeout = (fn) => (fn(), 0);
  c.fetch = async (_url, o) => {
    tokens.push(o.headers.Authorization);
    entrar(c, { id: 2 }, false);
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(rodar(c, "PeladaAPI.listarMinhas()"), /conta mudou/);
  assert.deepEqual(tokens, ["Bearer token-1"]);
});

test("401 atrasado da conta anterior não derruba a sessão nova", async () => {
  const { c, storage } = carregarJogo();
  c.fetch = async () => {
    entrar(c, { id: 2 }, false);
    return { status: 401, ok: false, headers: { get: () => "" }, text: async () => "" };
  };
  await assert.rejects(rodar(c, "PeladaAPI.listarMinhas()"), /conta mudou/);
  assert.equal(storage.getItem("pelada_token"), "token-2");
});
