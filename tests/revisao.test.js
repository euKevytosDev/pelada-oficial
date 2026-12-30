const test = require("node:test");
const assert = require("node:assert/strict");
const { carregarApp, carregarJogo, entrar, memoria } = require("./apoio");

const JOGO = "pelada_jogo_local_v4_u_1";
const PENDENTE = "pelada_sync_jogo_pendente_u_1";
const clone = (x) => JSON.parse(JSON.stringify(x));
const solta = () => new Promise((r) => setImmediate(r));

const JOGADORES = [
  { nome: "Zé", estrelas: 5 },
  { nome: "Léo", estrelas: 3 },
];

function novoJogo(opcoes) {
  const t = carregarJogo(opcoes);
  t.jogo.iniciarPeladaLocal({ peladaId: 7, nome: "Terça", jogadores: JOGADORES });
  t.jogo.sortearTimesLocal();
  t.rodada = () => {
    const [a, b] = t.jogo.listarTimes();
    const p = t.jogo.iniciarPartidaLocal(a.id, b.id);
    t.jogo.finalizarPartidaLocal(p, t.jogo.listarTimes());
    return p.id;
  };
  t.s = () => t.jogo.obter();
  return t;
}

/* ---------- contador do snapshot ---------- */

test("revisão sobe só quando muda o que vai para a conta", () => {
  const t = novoJogo();
  t.rodada();
  const { revisao, origem } = t.s();
  assert.ok(revisao > 0 && origem);

  t.jogo.salvarCronometro({ segundos: 10 });
  t.jogo.limparCronometro();
  const [a, b] = t.jogo.listarTimes();
  const p = t.jogo.iniciarPartidaLocal(a.id, b.id);
  t.jogo.atualizarPartida({ ...p, golsTimeA: 1 });
  t.jogo.limparPartidaAberta();
  assert.equal(t.s().revisao, revisao);

  t.jogo.adicionarObservacaoLocal({ tipo: "OBSERVACAO", texto: "chuva" });
  assert.equal(t.s().revisao, revisao + 1);
  assert.equal(t.s().origem, origem);
});

test("cada pelada iniciada é outra cópia", () => {
  const t = novoJogo();
  const antes = t.s().origem;
  t.jogo.iniciarPeladaLocal({ peladaId: 7, nome: "Terça", jogadores: JOGADORES, revisao: 4 });
  assert.notEqual(t.s().origem, antes);
  assert.deepEqual([t.s().revisaoBase, t.s().revisao], [4, 5]);
});

test("jogo gravado pela versão anterior do app ganha identificação ao enviar", () => {
  const t = novoJogo();
  t.rodada();
  const antigo = JSON.parse(t.storage.getItem(JOGO));
  ["revisao", "revisaoBase", "origem", "partidasCanceladas"].forEach((k) => delete antigo[k]);
  t.storage.setItem(JOGO, JSON.stringify(antigo));

  const um = t.jogo.montarPayloadSync({ encerrar: false });
  const dois = t.jogo.montarPayloadSync({ encerrar: false });
  assert.ok(um.origem && um.revisao >= 1);
  assert.deepEqual([dois.origem, dois.revisao], [um.origem, um.revisao]);
  assert.equal(um.revisaoBase, 0);
  assert.equal(um.partidas.length, 1);
});

test("sem espaço no celular, a revisão continua subindo na memória", () => {
  const storage = memoria();
  const t = novoJogo({ storage });
  storage.cota = storage.uso();
  const antes = t.s().revisao;
  t.rodada();
  t.jogo.adicionarObservacaoLocal({ tipo: "OBSERVACAO", texto: "x" });
  assert.equal(t.jogo.temNaoGravado(), true);
  assert.equal(t.s().revisao, antes + 2);
});

/* ---------- confirmação ---------- */

test("confirmar um envio não apaga o que mudou durante ele", () => {
  const t = novoJogo();
  const enviado = t.jogo.montarPayloadSync({ encerrar: false });
  t.jogo.adicionarObservacaoLocal({ tipo: "OBSERVACAO", texto: "durante" });

  // A conta já estava mais à frente e gravou como 40
  t.jogo.confirmarEnvio(enviado, 40);

  assert.deepEqual([t.s().revisaoBase, t.s().revisao], [40, 41]);
  assert.equal(t.jogo.temMudancaParaEnviar(), true);
  t.jogo.confirmarEnvio(t.jogo.montarPayloadSync({ encerrar: false }), 41);
  assert.equal(t.jogo.temMudancaParaEnviar(), false);
  // Resposta atrasada do primeiro não volta a base
  t.jogo.confirmarEnvio(enviado, 40);
  assert.equal(t.s().revisaoBase, 41);
});

test("resposta de outra cópia ou de servidor sem revisão não confirma nada", () => {
  const t = novoJogo();
  const antes = clone(t.s());
  t.jogo.confirmarEnvio({ origem: "outra", revisao: 1 }, 9);
  t.jogo.confirmarEnvio(t.jogo.montarPayloadSync({ encerrar: false }), undefined);
  assert.deepEqual([t.s().revisaoBase, t.s().revisao], [0, antes.revisao]);
  assert.equal(t.jogo.contaUsaRevisao(), false);
});

/* ---------- cancelar rodada ---------- */

test("rodada finalizada cancelada vai avisada no envio; partida aberta não", () => {
  const t = novoJogo();
  const uma = t.rodada();
  t.rodada();
  const [a, b] = t.jogo.listarTimes();
  t.jogo.cancelarPartidaLocal(t.jogo.iniciarPartidaLocal(a.id, b.id).id);
  assert.deepEqual(clone(t.jogo.montarPayloadSync().partidasCanceladas), []);

  t.jogo.cancelarPartidaLocal(uma);
  const p = t.jogo.montarPayloadSync();
  assert.deepEqual(clone(p.partidasCanceladas), [uma]);
  assert.equal(p.partidas.length, 1);
});

/* ---------- nome automático ---------- */

test("empate em estrelas: primeiro do alfabeto, como no servidor", () => {
  // Mesmos casos de PeladaServiceTest.nomeAutomaticoEmpatadoEhOPrimeiroDoAlfabeto
  for (const [nomes, esperado] of [
    [["Bia", "Ana", "Caio"], "Ana"],
    [["Bruno", "Álvaro", "Zeca"], "Álvaro"],
    [["Bia", "ana"], "ana"],
    [["Ána", "Ana"], "Ana"],
    [["Ana", "Ána"], "Ana"],
  ]) {
    const { jogo } = carregarJogo();
    jogo.iniciarPeladaLocal({ peladaId: 7, jogadores: nomes.map((nome) => ({ nome, estrelas: 4 })) });
    const jogadores = jogo.listarJogadores();
    jogo.salvarTimes([{ id: "t1", nome: "x", nomeManual: true, jogadores }]);
    jogo.atualizarTimeLocal("t1", { nome: "", usarNomeAutomatico: true });
    assert.equal(jogo.listarTimes()[0].nome, esperado, nomes.join());
  }
});

test("mover jogador atualiza o nome dos dois times, menos o escolhido à mão", () => {
  const { jogo } = carregarJogo();
  const j = (id, nome, estrelas) => ({ id, nome, estrelas, goleiro: false });
  const todos = [j("1", "Ana", 5), j("2", "Bia", 3), j("3", "Caio", 4), j("4", "Davi", 2)];
  jogo.iniciarPeladaLocal({ peladaId: 7, jogadores: todos });
  const times = (manual) => [
    { id: "a", nome: manual ? "Raça" : "Ana", nomeManual: manual, jogadores: [todos[0], todos[1]] },
    { id: "b", nome: "Caio", nomeManual: false, jogadores: [todos[2], todos[3]] },
  ];
  jogo.salvarTimes(times(false));
  jogo.moverJogadorLocal("1", "b");
  assert.deepEqual(clone(jogo.listarTimes().map((t) => t.nome)), ["Bia", "Ana"]);

  jogo.salvarTimes(times(true));
  jogo.moverJogadorLocal("1", "b");
  assert.deepEqual(clone(jogo.listarTimes().map((t) => t.nome)), ["Raça", "Ana"]);
});

/* ---------- app: fila, keepalive e conflito ---------- */

/** App com a pelada 7 aberta e uma conta que responde quando o teste manda. */
function app() {
  const t = carregarApp();
  t.pedidos = [];
  t.c.fetch = (url, opts) =>
    new Promise((resolve, reject) => {
      const corpo = opts.body ? JSON.parse(opts.body) : null;
      const responder = (status, dados) =>
        resolve({
          ok: status < 400,
          status,
          headers: { get: () => "application/json" },
          text: async () => JSON.stringify(dados),
        });
      t.pedidos.push({ url: String(url), opts, corpo, responder, cair: () => reject(new TypeError("Failed to fetch")) });
    });
  t.r(`LocalJogo.iniciarPeladaLocal({ peladaId: 7, nome: "Terça", jogadores: [{ nome: "Zé", estrelas: 5 }, { nome: "Léo", estrelas: 3 }] });
       LocalJogo.sortearTimesLocal(); estado.times = LocalJogo.listarTimes(); estado.peladaId = 7;`);
  t.syncs = () => t.pedidos.filter((p) => p.url.includes("sincronizar-completa"));
  t.obs = (texto) => t.r(`LocalJogo.adicionarObservacaoLocal({ tipo: "OBSERVACAO", texto: ${JSON.stringify(texto)} })`);
  t.jogo = () => JSON.parse(t.storage.getItem(JOGO));
  t.pendente = () => JSON.parse(t.storage.getItem(PENDENTE));
  t.toasts = () => [...t.r("toasts")];
  t.el = (id) => t.c.document.getElementById(id);
  t.clicar = (id) => Promise.all(t.el(id).ouvintes.click.map((fn) => fn({ currentTarget: t.el(id), target: t.el(id) })));
  t.enviar = async () => {
    const p = t.r("sincronizarJogoAgora()");
    await solta();
    t.syncs().at(-1).responder(200, { ok: true, revisao: t.syncs().at(-1).corpo.revisao });
    return p;
  };
  return t;
}
const conflito = { message: "Esta pelada foi alterada em outro aparelho.", codigo: "REVISAO_CONFLITO", revisao: 90 };

test("quem chega durante um envio espera e recebe o resultado do próximo, com o snapshot novo", async () => {
  const t = app();
  const um = t.r("sincronizarJogoAgora()");
  await solta();
  t.obs("nova");
  const dois = t.r("sincronizarJogoAgora()");
  const tres = t.r("salvarTimesTemporariamente()");
  await solta();
  assert.equal(t.syncs().length, 1);

  t.syncs()[0].responder(200, { revisao: t.syncs()[0].corpo.revisao });
  assert.equal(await um, true);
  await solta();
  assert.equal(t.syncs().length, 2, "um envio só para os dois que esperavam");
  assert.equal(t.syncs()[1].corpo.observacoes[0].texto, "nova");
  assert.ok(t.syncs()[1].corpo.revisao > t.syncs()[0].corpo.revisao);
  assert.equal(t.syncs()[1].corpo.revisaoBase, t.syncs()[0].corpo.revisao);

  t.syncs()[1].responder(200, { revisao: t.syncs()[1].corpo.revisao });
  assert.equal(await dois, true);
  await tres;
  assert.match(t.toasts().at(-1), /Times salvos/);
  assert.equal(t.pendente(), null);
});

test("Salvar times sem rede: ficam no celular, sem alerta, e continuam pendentes", async () => {
  const t = app();
  const p = t.r("salvarTimesTemporariamente()");
  await solta();
  t.syncs()[0].cair();
  await p;
  assert.equal(t.pendente().peladaId, 7);
  assert.match(t.toasts().at(-1), /^Times salvos neste celular\. Enviaremos/);
});

test("nada mudou desde a confirmação: não envia de novo", async () => {
  const t = app();
  await t.enviar();
  assert.equal(await t.r("sincronizarJogoAgora()"), true);
  t.r("enviarSyncKeepalive()");
  await solta();
  assert.equal(t.syncs().length, 1);
});

test("servidor antigo (sem revisão na resposta): sempre envia, e ao fechar não concorre", async () => {
  const t = app();
  const p = t.r("sincronizarJogoAgora()");
  await solta();
  t.r("enviarSyncKeepalive()");
  await solta();
  assert.equal(t.syncs().length, 1);
  t.syncs()[0].responder(200, { ok: true });
  assert.equal(await p, true);
  assert.equal(t.pendente(), null);

  t.r("enviarSyncKeepalive()");
  await solta();
  assert.equal(t.syncs().length, 2);
  assert.equal(t.syncs()[1].opts.keepalive, true);
});

test("ao fechar com envio no ar, sai outro que termina sozinho e com a mesma ordem", async () => {
  const t = app();
  await t.enviar();
  t.obs("última");
  t.r("sincronizarJogoAgora()");
  await solta();
  t.r("enviarSyncKeepalive()");
  await solta();
  const [, comum, aoSair] = t.syncs();
  assert.equal(comum.opts.keepalive, undefined);
  assert.equal(aoSair.opts.keepalive, true);
  assert.equal(aoSair.corpo.revisao, comum.corpo.revisao);
  assert.equal(aoSair.corpo.origem, comum.corpo.origem);

  // O navegador recusou (corpo grande demais): continua pendente, sem erro solto
  aoSair.cair();
  comum.cair();
  await solta();
  assert.equal(t.pendente().peladaId, 7);
  assert.equal(t.r("LocalJogo.temMudancaParaEnviar()"), true);
});

test("cancelar rodada que já estava na conta agenda o envio com o aviso", async () => {
  const t = app();
  t.r(`(() => { const [a, b] = LocalJogo.listarTimes(); const p = LocalJogo.iniciarPartidaLocal(a.id, b.id);
       LocalJogo.finalizarPartidaLocal(p, estado.times); })()`);
  await t.enviar();
  const agendados = [];
  t.c.setTimeout = (fn, ms) => agendados.push({ fn, ms });
  t.r(`irParaClassificacao = async () => {}`);
  await t.r("cancelarPartidaPorId('lp-1')");
  agendados.find((a) => a.ms === 900).fn();
  await solta();
  assert.deepEqual(t.syncs().at(-1).corpo.partidasCanceladas, ["lp-1"]);
  assert.equal(t.syncs().at(-1).corpo.partidas.length, 0);
});

/** Na conta há uma rodada que não está aqui: não dá para resolver sem perguntar. */
const outraRodadaNaConta = `
  PeladaAPI.buscar = async () => ({ id: 7, status: "EM_ANDAMENTO", revisao: 90 });
  PeladaAPI.listarTimes = PeladaAPI.listarJogadores = PeladaAPI.listarObservacoes = async () => [];
  PeladaAPI.listarPartidas = async () => [{ id: 501 }];
  PeladaAPI.buscarPartida = async (id) => ({ id, numeroRodada: 9, status: "FINALIZADA", eventos: [] });`;

async function emConflito() {
  const t = app();
  t.r(outraRodadaNaConta);
  await t.enviar();
  t.obs("daqui");
  const p = t.r("sincronizarJogoAgora()");
  await solta();
  t.syncs().at(-1).responder(409, conflito);
  assert.equal(await p, false);
  return t;
}

test("conflito: a faixa pede escolha e nada do celular se perde", async () => {
  const t = await emConflito();
  t.r("mostrarTela('tela-times')");
  t.r("atualizarFaixaEnvio()");
  assert.equal(t.pendente().conflito, true);
  assert.match(t.el("txt-faixa-envio").textContent, /^Salvo neste celular\. Esta pelada também mudou em outro aparelho\.$/);
  assert.equal(t.el("btn-escolher-versao").classList.contains("oculto"), false);
  assert.equal(t.jogo().observacoes[0].texto, "daqui");
});

test("conflito: manter a deste celular parte da revisão da conta e autoriza a troca", async () => {
  const t = await emConflito();
  t.r(`PeladaAPI.buscar = async () => ({ id: 7, status: "EM_ANDAMENTO", revisao: 90 });
       PeladaAPI.listarPartidas = async () => [{ id: 501 }, { id: 502 }];
       escolherOpcao = async () => "celular";`);
  const clique = t.clicar("btn-escolher-versao");
  while (t.syncs().length < 3) await solta();
  const { corpo, responder } = t.syncs()[2];
  assert.equal(corpo.revisaoBase, 90);
  assert.ok(corpo.revisao > 90);
  assert.deepEqual(corpo.partidasCanceladas, ["501", "502"]);
  responder(200, { revisao: corpo.revisao });
  await clique;
  assert.equal(t.pendente(), null);
  assert.match(t.toasts().at(-1), /salva na conta/);
});

const daConta = `
  var __rev = [90, 90, 90];
  PeladaAPI.buscar = async () => ({ id: 7, nome: "Da conta", status: "EM_ANDAMENTO", quantidadeTimes: 2, revisao: __rev.shift() });
  PeladaAPI.listarPartidas = async () => [];
  PeladaAPI.listarTimes = async () => [{ id: 10, nome: "A", jogadores: [{ id: 1, nome: "Ana", estrelas: 4 }] }, { id: 11, nome: "B", jogadores: [] }];
  PeladaAPI.listarJogadores = async () => [{ id: 1, nome: "Ana", estrelas: 4 }];
  PeladaAPI.listarObservacoes = async () => [];
  escolherOpcao = async () => "conta";`;

test("conflito: usar a da conta guarda uma cópia da deste celular", async () => {
  const t = await emConflito();
  t.r(daConta);
  await t.clicar("btn-escolher-versao");
  assert.equal(t.jogo().nome, "Da conta");
  assert.deepEqual([t.jogo().revisao, t.jogo().revisaoBase], [90, 90]);
  assert.equal(t.pendente(), null);
  const [q] = t.r("Cofre.listarQuarentena()");
  assert.equal(JSON.parse(q.conteudo).observacoes[0].texto, "daqui");
});

test("conflito: desistir da confirmação não muda nada", async () => {
  const t = await emConflito();
  t.r(daConta);
  t.c.resposta = false;
  const antes = t.storage.getItem(JOGO);
  await t.clicar("btn-escolher-versao");
  assert.equal(t.storage.getItem(JOGO), antes);
  assert.equal(t.pendente().conflito, true);
});

test("importação: conta mudou durante a leitura, nada é gravado", async () => {
  const t = await emConflito();
  t.r(daConta);
  t.r("__rev = [90, 91]");
  const antes = t.storage.getItem(JOGO);
  await t.clicar("btn-escolher-versao");
  assert.equal(t.storage.getItem(JOGO), antes);
  assert.equal(t.r("Cofre.listarQuarentena().length"), 0);
  assert.match(t.toasts().at(-1), /Toque de novo/);
});

test("Finalizar em conflito devolve a pelada para Continuar com a escolha", async () => {
  const t = app();
  t.r(outraRodadaNaConta);
  await t.enviar();
  t.obs("fim");
  await t.r("encerrarPelada()");
  const envio = t.r("sincronizarEncerrarPendente()");
  await solta();
  assert.equal(t.syncs().at(-1).corpo.encerrar, true);
  t.syncs().at(-1).responder(409, conflito);
  await envio;
  assert.equal(t.r("lerFilaSyncEncerrar().length"), 0);
  assert.equal(t.pendente().conflito, true);
  assert.equal(t.r("jogoLocalAberto().peladaId"), 7);
  assert.match(t.toasts().at(-1), /escolha a versão que fica/);
});

test("Continuar sem nada por enviar abre a versão mais nova da conta", async () => {
  const t = app();
  await t.enviar();
  t.r(daConta);
  const base = t.jogo().revisaoBase;
  assert.equal(t.r(`LocalJogo.atrasadoPara({ id: 7, revisao: ${base} })`), false);
  assert.equal(t.r(`LocalJogo.atrasadoPara({ id: 8, revisao: 90 })`), false);
  assert.equal(t.r(`LocalJogo.atrasadoPara({ id: 7 })`), false);
  await t.r(`retomarPelada({ id: 7, nome: "Da conta", status: "EM_ANDAMENTO", revisao: 90 })`);
  assert.equal(t.jogo().nome, "Da conta");
});

test("Continuar com mudança por enviar fica com o celular", async () => {
  const t = app();
  await t.enviar();
  t.obs("só aqui");
  t.r(daConta);
  await t.r(`retomarPelada({ id: 7, nome: "Da conta", status: "EM_ANDAMENTO", revisao: 90 })`);
  assert.equal(t.jogo().nome, "Terça");
});

test("envio que termina depois da troca de conta não confirma na outra", async () => {
  const t = app();
  const p = t.r("sincronizarJogoAgora()");
  await solta();
  entrar(t.c, { id: 2, nome: "Bia" });
  t.syncs()[0].responder(200, { revisao: 5 });
  assert.equal(await p, false);
  assert.equal(t.storage.getItem("pelada_jogo_local_v4_u_2"), null);
  assert.equal(t.pendente().peladaId, 7);
});
