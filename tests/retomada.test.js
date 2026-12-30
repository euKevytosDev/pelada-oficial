const test = require("node:test");
const assert = require("node:assert/strict");
const { carregarApp, carregarJogo, entrar, rodar } = require("./apoio");

const JOGO = "pelada_jogo_local_v4_u_1";
const clone = (x) => JSON.parse(JSON.stringify(x));
const falhar = (status) => {
  throw Object.assign(new Error(`HTTP ${status}`), { status });
};

/* ---------- conta de mentira, no formato do servidor ---------- */

const jog = (id, nome, timeId, extra = {}) => ({ id, nome, estrelas: 4, goleiro: false, apto: true, timeId, ...extra });
const ana = jog(1, "Ana", 10);
const bia = jog(2, "Bia", 20);
const gil = jog(3, "Gil", 20, { goleiro: true, estrelas: 0 });
const reserva = jog(4, "Rui", null, { apto: false });
const time = (id, nome, jogadores, goleiro) => ({ id, nome, cor: "#111", pontos: 99, jogadores, goleiro });
const resumo = (id, n, a, b, status = "FINALIZADA") => ({
  id,
  numeroRodada: n,
  status,
  golsTimeA: a,
  golsTimeB: b,
  timeA: { id: 10, nome: "Azul", cor: "#111" },
  timeB: { id: 20, nome: "Verde", cor: "#222" },
});
const gol = (id, extra = {}) => ({
  id,
  tipo: "GOL",
  timeId: 10,
  timeNome: "Azul",
  jogadorId: 1,
  jogadorNome: "Ana",
  goleiroId: 3,
  goleiroNome: "Gil",
  assistenciaId: null,
  assistenciaNome: null,
  ...extra,
});

function conta(extra = {}) {
  return {
    pelada: { id: 7, nome: "Terça", status: "EM_ANDAMENTO", quantidadeTimes: 2, criadaEm: "2026-12-29T10:00:00" },
    times: [time(10, "Azul", [ana]), time(20, "Verde", [bia], gil)],
    jogadores: [ana, bia, gil, reserva],
    // O servidor lista da rodada mais nova para a mais antiga, sem lances
    partidas: [resumo(101, 2, 0, 0), resumo(100, 1, 2, 0)],
    eventos: { 100: [gol(501), gol(500)], 101: [] },
    observacoes: [{ id: 1, tipo: "OBSERVACAO", horario: null, texto: "campo molhado", jogadorId: 1, jogadorNome: "Ana" }],
    ...extra,
  };
}

/** `falhas[rota]` = status HTTP (0 = sem rede). */
function app(c = conta(), falhas = {}) {
  const t = carregarApp();
  t.chamadas = [];
  t.enviados = [];
  t.falhas = falhas;
  t.c.__api = async (rota, id, dados) => {
    t.chamadas.push(rota);
    if (rota in t.falhas) falhar(t.falhas[rota] || undefined);
    if (rota === "partida") {
      return { ...clone([...c.partidas].find((p) => p.id === id)), eventos: clone(c.eventos[id]) };
    }
    if (rota === "sync") return t.enviados.push(clone(dados)), {};
    if (rota === "retomar") return clone({ pelada: c.pelada, times: c.times, partidas: c.partidas });
    if (rota === "ativa") return clone(c.pelada);
    return clone(c[rota]);
  };
  t.r(`
    PeladaAPI.listarPartidas = (id) => __api("partidas", id);
    PeladaAPI.buscarPartida = (id) => __api("partida", id);
    PeladaAPI.listarTimes = (id) => __api("times", id);
    PeladaAPI.listarJogadores = (id) => __api("jogadores", id);
    PeladaAPI.listarObservacoes = (id) => __api("observacoes", id);
    PeladaAPI.sincronizarCompleta = (id, d) => __api("sync", id, d);
    PeladaAPI.retomar = PeladaAPI.retomarPorId = (id) => __api("retomar", id);
    PeladaAPI.ativa = () => __api("ativa");
    PeladaAPI.listarMinhas = async () => [];
    PeladaAPI.listarElenco = async () => [];
  `);
  t.c.__pelada = clone(c.pelada);
  t.c.__payload = clone({ pelada: c.pelada, times: c.times, partidas: c.partidas });
  t.tela = () => t.r("telaAtivaId()");
  t.jogo = () => JSON.parse(t.storage.getItem(JOGO));
  t.el = (id) => t.c.document.getElementById(id);
  t.visivel = (id) => !t.el(id).classList.contains("oculto");
  t.clicar = (id) => Promise.all(t.el(id).ouvintes.click.map((fn) => fn({ currentTarget: t.el(id), target: t.el(id) })));
  t.toasts = () => [...t.r("toasts")];
  return t;
}

const jogoLocal = (t, id = 7) =>
  t.r(`LocalJogo.iniciarPeladaLocal({ peladaId: ${id}, nome: "Local", jogadores: [{ nome: "Zé", estrelas: 5 }, { nome: "Léo", estrelas: 3 }] });
       LocalJogo.sortearTimesLocal(); estado.times = LocalJogo.listarTimes();`);
const comRodada = (t) =>
  t.r(`(() => { const [a, b] = LocalJogo.listarTimes(); const p = LocalJogo.iniciarPartidaLocal(a.id, b.id);
       LocalJogo.finalizarPartidaLocal(p, estado.times); })()`);

/* ---------- importação ---------- */

for (const [caminho, codigo] of [
  ["retomarPelada", "retomarPelada(__pelada)"],
  ["aplicarRetomada", "aplicarRetomada(__payload)"],
]) {
  test(`${caminho}: traz rodadas com lances, na chave da conta e com o mesmo peladaId`, async () => {
    const t = app();
    await t.r(codigo);
    const s = t.jogo();
    assert.equal(s.peladaId, 7);
    assert.deepEqual(s.rodadasFinalizadas.map((p) => p.numeroRodada), [1, 2]);
    assert.deepEqual(s.rodadasFinalizadas[0].eventos.map((e) => e.id), [500, 501]);
    // Pontos vêm das rodadas, não do valor pronto do servidor
    assert.deepEqual(s.times.map((x) => x.pontos), [4, 1]);
    assert.equal(s.jogadores.find((j) => j.id === 1).gols, 2);
    assert.equal(s.jogadores.find((j) => j.id === 3).golsSofridos, 2);
    assert.equal(t.tela(), "tela-classificacao");
    assert.equal(t.r("estado.peladaId"), 7);
  });

  test(`${caminho}: o próximo envio devolve tudo que a conta já tinha`, async () => {
    const t = app();
    await t.r(codigo);
    await t.r("sincronizarJogoAgora()");
    const [p] = t.enviados;
    assert.equal(p.partidas.length, 2);
    assert.equal(p.partidas[0].eventos.length, 2);
    assert.equal(p.partidas[0].eventos[0].jogadorClientId, "1");
    assert.deepEqual(p.jogadores.map((j) => j.nome).sort(), ["Ana", "Bia", "Gil", "Rui"]);
    assert.equal(p.observacoes[0].texto, "campo molhado");
  });
}

test("rodada aberta na conta volta aberta, com placar e lances", async () => {
  const c = conta({ partidas: [resumo(101, 2, 1, 0, "EM_ANDAMENTO"), resumo(100, 1, 2, 0)] });
  c.eventos[101] = [gol(600)];
  const t = app(c);
  await t.r("aplicarRetomada(__payload)");
  assert.equal(t.tela(), "tela-partida");
  assert.equal(t.jogo().partida.id, 101);
  assert.equal(t.jogo().partida.eventos.length, 1);
  assert.equal(t.jogo().rodadasFinalizadas.length, 1);
  assert.equal(t.el("nome-time-a").textContent, "Azul");
});

test("conta só com times: lista vazia confirmada abre os times", async () => {
  const t = app(conta({ partidas: [] }));
  await t.r("retomarPelada(__pelada)");
  assert.equal(t.tela(), "tela-times");
  assert.equal(t.jogo().rodadasFinalizadas.length, 0);
});

/* ---------- abortar ---------- */

test("importação: observação repetida na conta entra uma vez só", async () => {
  const obs = conta().observacoes[0];
  const t = app(conta({ observacoes: [obs, { ...obs, id: 2 }, { ...obs, id: 3, texto: "chuva" }] }));
  await t.r("retomarPelada(__pelada)");
  assert.deepEqual(clone(t.r("LocalJogo.listarObservacoes().map((o) => o.texto)")), ["campo molhado", "chuva"]);
});

for (const rota of ["partidas", "partida", "jogadores", "observacoes", "times"]) {
  test(`falha em ${rota}: aborta, não grava e pede novo toque`, async () => {
    const t = app(conta(), { [rota]: 0 });
    await assert.rejects(t.r("retomarPelada(__pelada)"), /Toque de novo/);
    assert.equal(t.storage.getItem(JOGO), null);
    assert.equal(t.storage.getItem("peladaId"), null);
    assert.equal(t.r("estado.peladaId"), null);

    t.falhas = {};
    await t.r("retomarPelada(__pelada)");
    assert.equal(t.jogo().rodadasFinalizadas.length, 2);
  });
}

test("lance de jogador desconhecido (conta mudou no meio): aborta", async () => {
  const c = conta();
  c.eventos[100][0].jogadorId = 999;
  const t = app(c);
  await assert.rejects(t.r("retomarPelada(__pelada)"), /Toque de novo/);
  assert.equal(t.storage.getItem(JOGO), null);
});

test("trocar de conta no meio não grava em nenhuma das duas", async () => {
  const t = app();
  t.r(`PeladaAPI.listarObservacoes = async () => { __trocar(); return []; }`);
  t.c.__trocar = () => entrar(t.c, { id: 2 });
  await assert.rejects(t.r("retomarPelada(__pelada)"));
  assert.deepEqual(t.storage.chaves().filter((k) => k.startsWith("pelada_jogo_local")), []);
});

test("botão Continuar: falha pede novo toque, sem repetir sozinho", async () => {
  const t = app(conta(), { partida: 0 });
  await t.clicar("btn-continuar");
  assert.equal(t.chamadas.filter((x) => x === "retomar").length, 1);
  assert.match(t.toasts().at(-1), /Toque de novo/);
  assert.equal(t.storage.getItem(JOGO), null);
});

/* ---------- celular x conta ---------- */

test("rodada deste celular vale mais que a conta", async () => {
  const t = app();
  jogoLocal(t);
  comRodada(t);
  await t.r("aplicarRetomada(__payload)");
  assert.equal(t.jogo().nome, "Local");
  assert.deepEqual(t.chamadas, []);
});

test("celular só com times e conta com rodadas: usa a conta", async () => {
  const t = app();
  jogoLocal(t);
  await t.r("abrirJogoDoCelular(7)");
  assert.equal(t.jogo().rodadasFinalizadas.length, 2);
});

test("celular só com times e conta sem resposta: abre o celular", async () => {
  const t = app(conta(), { retomar: 0 });
  jogoLocal(t);
  assert.equal(await t.r("abrirJogoDoCelular(7)"), true);
  assert.equal(t.tela(), "tela-times");
  assert.equal(t.jogo().nome, "Local");
});

test("outra pelada com rodada não enviada impede a troca e fica intacta", async () => {
  const t = app(conta(), { sync: 0 });
  jogoLocal(t, 5);
  comRodada(t);
  const antes = t.jogo().rodadasFinalizadas;
  await assert.rejects(t.r("retomarPelada(__pelada)"), /"Local" tem mudanças/);
  assert.equal(t.jogo().peladaId, 5);
  assert.deepEqual(t.jogo().rodadasFinalizadas, antes);
});

test("servidor diz ok mas tem outro número de rodadas: a troca não acontece", async () => {
  const t = app();
  jogoLocal(t, 5);
  comRodada(t);
  await assert.rejects(t.r("retomarPelada(__pelada)"), /"Local" tem mudanças/);
  assert.equal(t.jogo().peladaId, 5);
});

test("jogo avulso com rodada vai para a quarentena antes da troca", async () => {
  const t = app();
  jogoLocal(t, null);
  comRodada(t);
  await t.r("retomarPelada(__pelada)");
  const [q] = t.r("Cofre.listarQuarentena()");
  assert.equal(JSON.parse(q.conteudo).rodadasFinalizadas.length, 1);
  assert.equal(t.jogo().peladaId, 7);
});

/* ---------- telas ---------- */

test("retomar times do celular não mostra undefined", async () => {
  const t = app();
  jogoLocal(t);
  assert.equal(t.r("tentarRetomarDoCelular(7)"), true);
  const html = t.el("grade-times").innerHTML;
  assert.doesNotMatch(html, /undefined|null|NaN/);
  assert.match(html, /5★ linha · 1 jogadores/);
});

test("renderTimes aceita campos ausentes ou nulos", () => {
  const t = app();
  t.r(`renderTimes([{ id: 1 }, { id: 2, nome: null, cor: null, goleiro: null, jogadores: [{ id: 9, nome: null, estrelas: null }, { id: 8, estrelas: "4" }] }])`);
  const html = t.el("grade-times").innerHTML;
  assert.doesNotMatch(html, /undefined|null|NaN/);
  assert.match(html, /4★ linha · 2 jogadores/);
});

for (const [caso, partida] of [
  ["sem timeB", { id: "lp-9", status: "EM_ANDAMENTO", timeA: { id: "lt-1" } }],
  ["timeA sem id", { id: "lp-9", status: "EM_ANDAMENTO", timeA: {}, timeB: { id: "lt-2" } }],
]) {
  test(`partida ${caso}: vai para a revisão, guarda cópia e libera nova rodada`, () => {
    const t = app();
    jogoLocal(t);
    comRodada(t);
    t.c.__p = partida;
    t.r("LocalJogo.atualizarPartida(__p)");
    assert.equal(t.r("tentarRetomarDoCelular(7)"), true);
    assert.equal(t.tela(), "tela-classificacao");
    assert.match(t.toasts().at(-1), /sem os times/);
    assert.equal(t.r("estado.partidaAtual"), null);
    assert.equal(t.r("LocalJogo.temPartidaAberta()"), false);
    assert.equal(t.jogo().rodadasFinalizadas.length, 1);
    assert.deepEqual(JSON.parse(t.r("Cofre.listarQuarentena()")[0].conteudo), partida);
  });
}

test("partida inválida que não está salva não derruba a partida boa do celular", () => {
  const t = app();
  jogoLocal(t);
  t.r("(() => { const [a, b] = LocalJogo.listarTimes(); LocalJogo.iniciarPartidaLocal(a.id, b.id); })()");
  assert.equal(t.r("renderPartida(null)"), false);
  assert.equal(t.r("LocalJogo.temPartidaAberta()"), true);
});

/* ---------- Home sem resposta da conta ---------- */

const textoContinuar = (t) => t.c.document.querySelector("#box-continuar .continuar-txt").textContent;
const ITEM = { peladaId: 9, nome: "Nove", payload: { jogadores: [{}], times: [{}], partidas: [] } };

for (const [caso, preparar] of [
  ["jogo no celular", (t) => jogoLocal(t)],
  ["jogo avulso", (t) => jogoLocal(t, null)],
  ["jogo ilegível", (t) => (jogoLocal(t), t.r("mostrarTela('tela-times')"), t.storage.setItem(JOGO, "{quebrado"), t.r("LocalJogo.limpar()"))],
]) {
  test(`Home sem resposta da conta mantém Continuar: ${caso}`, async () => {
    const t = app(conta(), { ativa: 0, sync: 0 });
    preparar(t);
    await t.r("entrarNaHome()");
    assert.equal(t.visivel("box-continuar"), true);
    assert.match(textoContinuar(t), /^Sem conexão com a conta agora\. /);
  });
}

test("Home sem resposta e sem nada no celular não mostra Continuar", async () => {
  const t = app(conta(), { ativa: 0 });
  await t.r("entrarNaHome()");
  assert.equal(t.visivel("box-continuar"), false);
});

test("Home com mudança ou súmula por enviar não fala em envio", async () => {
  const t = app(conta(), { sync: 0 });
  jogoLocal(t);
  await t.r("sincronizarJogoAgora()");
  t.c.__i = ITEM;
  t.r("enfileirarSyncEncerrar(__i)");
  await t.r("entrarNaHome()");
  assert.equal(t.r("temSyncJogoPendente()"), true);
  assert.equal(t.visivel("faixa-envio"), false);
  assert.doesNotMatch(textoContinuar(t), /neste celular|enviar/i);
  assert.deepEqual(t.toasts(), []);
});

test("Home com a conta respondendo não fala em modo offline", async () => {
  const t = app();
  await t.r("entrarNaHome()");
  assert.equal(textoContinuar(t), "Você tem uma pelada em andamento.");
});

test("Continuar com só a súmula na fila envia, não reabre a pelada finalizada", async () => {
  const t = app(conta(), { sync: 0 });
  t.c.__i = { ...ITEM, peladaId: 7 };
  t.r("enfileirarSyncEncerrar(__i)");
  await t.clicar("btn-continuar");
  assert.deepEqual(t.chamadas, ["sync"]);
  assert.equal(t.storage.getItem(JOGO), null);
});

/* ---------- faixa de envio pendente ---------- */

function emPartida(t) {
  jogoLocal(t);
  t.r(`(() => { const [a, b] = LocalJogo.listarTimes(); renderPartida(LocalJogo.iniciarPartidaLocal(a.id, b.id)); mostrarTela("tela-partida"); })()`);
}
const esperar = () => new Promise((r) => setImmediate(r));

test("faixa: aparece ao finalizar a rodada e só some com a confirmação", async () => {
  const t = app(conta(), { sync: 0 });
  emPartida(t);
  assert.equal(t.visivel("faixa-envio"), false);
  await t.r("finalizarPartidaAtual()");
  await esperar();
  assert.equal(t.visivel("faixa-envio"), true);
  assert.match(t.el("txt-faixa-envio").textContent, /^Salvo neste celular\. Enviaremos para a conta em instantes\.$/);

  await t.r("sincronizarJogoAgora()");
  assert.equal(t.visivel("faixa-envio"), true);

  t.falhas = {};
  await t.r("sincronizarJogoAgora()");
  assert.equal(t.visivel("faixa-envio"), false);
  assert.equal(t.enviados[0].partidas.length, 1);
});

test("faixa: recusa da conta mostra o motivo", async () => {
  const t = app(conta(), { sync: 403 });
  emPartida(t);
  await t.r("finalizarPartidaAtual()");
  await esperar();
  assert.match(t.el("txt-faixa-envio").textContent, /Falta enviar para a conta: HTTP 403/);
});

test("faixa: rodada finalizada durante um envio continua pendente até ir também", async () => {
  const t = app();
  jogoLocal(t);
  let soltar;
  t.c.__segurar = () => new Promise((r) => (soltar = r));
  t.r("var __normal = PeladaAPI.sincronizarCompleta; PeladaAPI.sincronizarCompleta = () => __segurar();");
  const primeiro = t.r("executarSyncJogo()");
  emPartida(t);
  await t.r("finalizarPartidaAtual()");
  t.falhas = { sync: 0 };
  t.r("PeladaAPI.sincronizarCompleta = __normal");
  soltar({});
  await primeiro;
  await esperar();
  assert.equal(t.visivel("faixa-envio"), true);
});

test("faixa: não aparece para jogo de outra pelada nem na súmula", async () => {
  const t = app(conta(), { sync: 0 });
  emPartida(t);
  await t.r("finalizarPartidaAtual()");
  await esperar();
  t.r("mostrarTela('tela-fim')");
  assert.equal(t.visivel("faixa-envio"), false);
  jogoLocal(t, 5);
  t.r("mostrarTela('tela-times')");
  assert.equal(t.visivel("faixa-envio"), false);
});

/* ---------- faixa na súmula finalizada ---------- */

/** Joga uma rodada e toca em Finalizar pelada, como o botão da classificação. */
async function finalizarPelada(t) {
  jogoLocal(t);
  comRodada(t);
  await t.r("encerrarPelada()");
  const envio = t.r("sincronizarEncerrarPendente()");
  return envio;
}

test("súmula offline: aviso e faixa dizem que o envio está pendente", async () => {
  const t = app(conta(), { sync: 0 });
  t.c.navigator.onLine = false;
  jogoLocal(t);
  comRodada(t);
  await t.r("encerrarPelada()");
  // Já na abertura da súmula, sem esperar o envio falhar
  assert.equal(t.tela(), "tela-fim");
  assert.match(t.toasts().at(-1), /^Pelada finalizada$/);
  assert.equal(t.visivel("faixa-envio"), true);
  assert.match(t.el("txt-faixa-envio").textContent, /^Súmula salva neste celular\. Enviaremos para a conta quando a internet voltar\.$/);
  assert.equal(t.visivel("status-sync-fim"), false);

  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.visivel("faixa-envio"), true);
  assert.equal(t.visivel("status-sync-fim"), false);
});

test("súmula offline: o reenvio some com a faixa e mostra que está na conta", async () => {
  const t = app(conta(), { sync: 0 });
  await finalizarPelada(t);
  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.visivel("faixa-envio"), true);

  t.falhas = {};
  t.r("PeladaAPI.sincronizarCompleta = async () => ({ pelada: { id: 7, nome: 'Local' } })");
  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.r("lerFilaSyncEncerrar().length"), 0);
  assert.equal(t.visivel("faixa-envio"), false);
  assert.equal(t.visivel("status-sync-fim"), true);
  assert.equal(t.el("status-sync-fim").textContent, "Salvo na sua conta.");
  assert.equal(t.tela(), "tela-fim");
});

test("súmula: envio em andamento e envio que falha com internet", async () => {
  const t = app();
  let falharEnvio;
  t.c.__envio = new Promise((_, rej) => (falharEnvio = rej));
  t.r("PeladaAPI.sincronizarCompleta = () => __envio");
  const envio = finalizarPelada(t);
  await esperar();
  assert.match(t.el("txt-faixa-envio").textContent, /Enviando para a conta/);
  falharEnvio(new Error("sem rede"));
  await envio;
  assert.match(t.el("txt-faixa-envio").textContent, /Enviaremos para a conta/);
});

test("súmula: a faixa não aparece ao abrir outra, já salva na conta", async () => {
  const t = app(conta(), { sync: 0 });
  await finalizarPelada(t);
  t.r("PeladaAPI.resumo = async (id) => ({ pelada: { id } })");
  await t.r("abrirSumulaPelada(99)");
  assert.equal(t.tela(), "tela-fim");
  assert.equal(t.visivel("faixa-envio"), false);
  assert.equal(t.visivel("status-sync-fim"), false);
});

/* ---------- tempo limite ---------- */

/** Servidor que aceita a conexão e nunca responde; os temporizadores disparam na hora. */
function servidorMudo(corpoTravado = false) {
  const { c } = carregarJogo();
  c.limites = [];
  c.pedidos = 0;
  c.setTimeout = (fn, ms) => (c.limites.push(ms), setImmediate(fn));
  const travar = (signal) =>
    new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("AbortError"))));
  c.fetch = (_url, o) => {
    c.pedidos++;
    if (!corpoTravado) return travar(o.signal);
    return Promise.resolve({ status: 200, ok: true, headers: { get: () => "" }, text: () => travar(o.signal) });
  };
  return c;
}

for (const corpo of [false, true]) {
  test(`api: ${corpo ? "corpo travado" : "servidor mudo"} é cancelado em 20 s e só tenta mais uma vez`, async () => {
    const c = servidorMudo(corpo);
    await assert.rejects(rodar(c, "PeladaAPI.listarMinhas()"), (err) => {
      assert.match(err.message, /demorou/);
      assert.equal(err.status, undefined);
      return true;
    });
    assert.equal(c.pedidos, 2);
    assert.equal(c.limites[0], 20000);
  });
}

test("api: envio travado não repete sozinho e libera a fila para o próximo", async () => {
  const c = servidorMudo();
  await assert.rejects(rodar(c, "PeladaAPI.sincronizarCompleta(7, {})"), /demorou/);
  assert.equal(c.pedidos, 1);
  c.fetch = async () => ({ status: 200, ok: true, headers: { get: () => "" }, text: async () => '{"ok":true}' });
  assert.equal((await rodar(c, "PeladaAPI.sincronizarCompleta(7, {})")).ok, true);
});

test("apagar um gol do meio pede confirmação e tira só aquele lance", async () => {
  const t = app();
  jogoLocal(t);
  t.r(`
    const [a, b] = LocalJogo.listarTimes();
    const p = LocalJogo.iniciarPartidaLocal(a.id, b.id);
    renderPartida(p);
    aplicarLanceLocal(p.id, {
      tipo: "GOL", timeId: a.id, jogadorId: p.timeA.jogadores[0].id,
      jogadoresDoTime: p.timeA.jogadores, clientLanceId: "l1",
    });
    aplicarLanceLocal(p.id, {
      tipo: "GOL", timeId: b.id, jogadorId: p.timeB.jogadores[0].id,
      jogadoresDoTime: p.timeB.jogadores, clientLanceId: "l2",
    });
  `);
  const html = t.el("lista-eventos").innerHTML;
  assert.match(html, /data-apagar-evento="l1"/);
  assert.match(html, /data-apagar-evento="l2"/);
  assert.equal(t.r("estado.partidaAtual.golsTimeA"), 1);
  assert.equal(t.r("estado.partidaAtual.golsTimeB"), 1);

  t.c.resposta = false;
  await t.r("apagarEventoDaPartida('l1')");
  assert.match(t.c.confirmacoes.at(-1), /Apagar o gol de/);
  assert.equal(t.r("estado.partidaAtual.eventos.length"), 2);
  assert.equal(t.r("estado.partidaAtual.golsTimeA"), 1);

  t.c.resposta = true;
  await t.r("apagarEventoDaPartida('l1')");
  assert.deepEqual([...t.r("estado.partidaAtual.eventos.map((e) => e.clientLanceId)")], ["l2"]);
  assert.equal(t.r("estado.partidaAtual.golsTimeA"), 0);
  assert.equal(t.r("estado.partidaAtual.golsTimeB"), 1);
  assert.equal(t.jogo().partida.golsTimeA, 0);
  assert.deepEqual(
    t.jogo().partida.eventos.map((e) => e.clientLanceId),
    ["l2"]
  );
  assert.doesNotMatch(t.el("lista-eventos").innerHTML, /data-apagar-evento="l1"/);
  assert.match(t.el("lista-eventos").innerHTML, /data-apagar-evento="l2"/);
});
