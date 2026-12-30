const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { carregarApp, reabrirApp } = require("./apoio");

const PONTO = "pelada_retomada_u_1";
const JOGO = "pelada_jogo_local_v4_u_1";
const falha = (status, extra = "") => `Object.assign(new Error("HTTP ${status}"), { status: ${status} ${extra} })`;
const SEM_REDE = `api = async () => { throw new Error("Sem conexão"); };`;
/** A rede nunca responde: o que aparecer na tela veio só do celular. */
const REDE_MUDA = `api = () => new Promise(() => {});`;

/** App em uso, com a pelada 7 e times sorteados. */
function jogando() {
  const t = carregarApp();
  t.r(`LocalJogo.iniciarPeladaLocal({ peladaId: 7, nome: "Terça", jogadores: [{ nome: "Zé", estrelas: 5 }, { nome: "Léo", estrelas: 3 }] });
       LocalJogo.sortearTimesLocal(); estado.times = LocalJogo.listarTimes(); fixarPeladaAberta(7);
       var novaPartida = () => { const [a, b] = LocalJogo.listarTimes(); return LocalJogo.iniciarPartidaLocal(a.id, b.id); };
       var rodada = () => { LocalJogo.finalizarPartidaLocal(novaPartida(), estado.times); estado.times = LocalJogo.listarTimes(); };`);
  t.ponto = () => JSON.parse(t.storage.getItem(PONTO));
  return t;
}
const abrirPartida = `renderPartida(novaPartida()); mostrarTela("tela-partida");`;
const FINALIZADA = `enfileirarSyncEncerrar({ peladaId: 7, peladaIdLocal: 7, nome: "Terça", resumo: { pelada: { id: 7, nome: "Terça" } },
  payload: LocalJogo.montarPayloadSync({ encerrar: true }) }); estado.peladaId = 7; mostrarTela("tela-fim");`;

/* ---------- o que fica gravado ---------- */

test("ponto: guarda pelada, tela e revisão a cada troca de tela e a cada mudança do jogo", () => {
  const t = jogando();
  t.r("mostrarTela('tela-times')");
  const { ts, ...ponto } = t.ponto();
  assert.ok(ts > 0);
  assert.deepEqual(ponto, { peladaAtivaId: 7, tela: "tela-times", revisao: t.r("LocalJogo.obter().revisao"), tabelaAoVivo: false });

  t.r(`LocalJogo.adicionarObservacaoLocal({ tipo: "OBSERVACAO", texto: "chuva" })`);
  assert.equal(t.ponto().revisao, ponto.revisao + 1);
});

test("ponto: telas de passagem não apagam onde a pelada estava", () => {
  const t = jogando();
  t.r(abrirPartida);
  for (const tela of ["tela-configuracoes", "tela-planos", "tela-elenco", "tela-historico"]) t.r(`mostrarTela("${tela}")`);
  assert.equal(t.ponto().tela, "tela-partida");
});

for (const [evento, preparar] of [
  ["visibilitychange", (c) => (c.document.visibilityState = "hidden")],
  ["pagehide", () => {}],
]) {
  test(`ponto: ${evento} grava o ponto e o cronômetro`, () => {
    const t = jogando();
    t.r(abrirPartida);
    t.storage.removeItem(PONTO);
    preparar(t.c);
    t.c.ouvintes[evento].forEach((fn) => fn({}));
    assert.equal(t.ponto().tela, "tela-partida");
    assert.ok(JSON.parse(t.storage.getItem(JOGO)).cronometro || t.r("LocalJogo.lerCronometro()"));
  });
}

test("ponto: o pause do Android grava também", async () => {
  const eventos = {};
  const capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => "android",
    Plugins: { App: { addListener: (nome, fn) => (eventos[nome] = fn) } },
  };
  const t = jogando();
  t.r("mostrarTela('tela-times')");
  const novo = await reabrirApp({ storage: t.storage, api: SEM_REDE, capacitor });
  novo.storage.removeItem(PONTO);
  eventos.pause();
  assert.equal(JSON.parse(novo.storage.getItem(PONTO)).tela, "tela-times");
});

test("ponto: sem espaço não trava a tela nem dispara aviso", () => {
  const t = jogando();
  t.r("var avisos = []; aoProblemaDeArmazenamento = (x) => avisos.push(x);");
  t.storage.cota = t.storage.uso() - 1;
  t.r("mostrarTela('tela-times')");
  assert.equal(t.r("telaAtivaId()"), "tela-times");
  assert.equal(t.r("avisos.length"), 0);
});

/* ---------- boot após force-stop ---------- */

for (const [caso, preparar, tela] of [
  ["cadastro com times já sorteados", `mostrarTela("tela-jogadores")`, "tela-jogadores"],
  ["times", `mostrarTela("tela-times")`, "tela-times"],
  ["times no meio das rodadas", `rodada(); mostrarTela("tela-times")`, "tela-times"],
  ["partida aberta", abrirPartida, "tela-partida"],
  ["partida aberta, olhando as Configurações", `${abrirPartida} mostrarTela("tela-configuracoes")`, "tela-partida"],
  ["classificação", `rodada(); mostrarTela("tela-classificacao")`, "tela-classificacao"],
  ["classificação sem rodada", `mostrarTela("tela-classificacao")`, "tela-classificacao"],
  ["súmula por enviar", `rodada(); ${FINALIZADA}`, "tela-fim"],
]) {
  test(`force-stop: volta para ${caso} sem esperar a rede`, async () => {
    const t = jogando();
    t.r(preparar);
    const novo = await reabrirApp({ storage: t.storage, api: REDE_MUDA });
    assert.equal(novo.telaInicial, tela, "já na abertura");
    assert.equal(novo.r("telaAtivaId()"), tela);
    assert.equal(novo.r("estado.peladaId"), 7);
    assert.deepEqual([...novo.r("toasts")], []);
  });
}

test("force-stop: tabela ao vivo volta ao vivo, com a partida aberta por trás", async () => {
  const t = jogando();
  t.r(`${abrirPartida} abrirTabelaAoVivo()`);
  const novo = await reabrirApp({ storage: t.storage, api: REDE_MUDA });
  assert.equal(novo.telaInicial, "tela-classificacao");
  assert.equal(novo.r("estado.vendoTabelaAoVivo"), true);
  novo.r("voltarParaRodadaAtual()");
  assert.equal(novo.r("telaAtivaId()"), "tela-partida");
});

test("force-stop: placar da partida aberta é o último marcado", async () => {
  const t = jogando();
  t.r(`${abrirPartida} renderPartida({ ...estado.partidaAtual, golsTimeA: 3, golsTimeB: 1 });`);
  const novo = await reabrirApp({ storage: t.storage, api: REDE_MUDA });
  assert.deepEqual(["gols-a", "gols-b"].map((id) => novo.c.document.getElementById(id).textContent), [3, 1]);
});

test("force-stop: quem estava na Home volta para a Home, com Continuar", async () => {
  const t = jogando();
  t.r("mostrarTela('tela-inicio')");
  const novo = await reabrirApp({ storage: t.storage, api: SEM_REDE });
  assert.equal(novo.r("telaAtivaId()"), "tela-inicio");
  assert.equal(novo.c.document.getElementById("box-continuar").classList.contains("oculto"), false);
  assert.deepEqual([...novo.r("toasts")], []);
});

test("force-stop: primeira abertura desta versão (sem ponto) reabre o jogo", async () => {
  const t = jogando();
  t.r(abrirPartida);
  t.storage.removeItem(PONTO);
  const novo = await reabrirApp({ storage: t.storage, api: REDE_MUDA });
  assert.equal(novo.telaInicial, "tela-partida");
});

test("force-stop: ponto ilegível não impede reabrir", async () => {
  const t = jogando();
  t.r(abrirPartida);
  t.storage.setItem(PONTO, "{quebrado");
  const novo = await reabrirApp({ storage: t.storage, api: REDE_MUDA });
  assert.equal(novo.telaInicial, "tela-partida");
});

test("force-stop: jogo ilegível abre a Home com Continuar e nenhuma palavra sobre dados", async () => {
  const t = jogando();
  t.r(abrirPartida);
  t.storage.setItem(JOGO, '{"peladaId":7,"tim');
  const novo = await reabrirApp({ storage: t.storage, api: SEM_REDE });
  assert.equal(novo.r("telaAtivaId()"), "tela-inicio");
  assert.equal(novo.c.document.getElementById("box-continuar").classList.contains("oculto"), false);
  assert.deepEqual([...novo.r("toasts")], []);
  assert.equal(novo.r("Cofre.listarQuarentena()")[0].conteudo, '{"peladaId":7,"tim', "a cópia continua guardada");
});

test("force-stop: súmula antiga não prende a abertura", async () => {
  const t = jogando();
  t.r(`rodada(); ${FINALIZADA}`);
  t.storage.setItem(PONTO, JSON.stringify({ ...t.ponto(), ts: Date.now() - 2 * 60 * 60 * 1000 }));
  const novo = await reabrirApp({ storage: t.storage, api: SEM_REDE });
  assert.equal(novo.r("telaAtivaId()"), "tela-inicio");
  assert.equal(novo.r("sumulasPorEnviar().length"), 1, "continua guardada, sem aviso");
  assert.deepEqual([...novo.r("toasts")], []);
});

test("force-stop: o ponto de uma conta não vale para outra", async () => {
  const t = jogando();
  t.r(abrirPartida);
  t.storage.setItem("pelada_token", "token-2");
  t.storage.setItem("pelada_usuario", JSON.stringify({ id: 2, nome: "Bia" }));
  const novo = await reabrirApp({ storage: t.storage, api: SEM_REDE });
  assert.equal(novo.r("telaAtivaId()"), "tela-inicio");
  assert.equal(t.ponto().tela, "tela-partida");
});

/** Conta com revisão mais nova que a deste celular, que não tem nada por enviar. */
const contaNaFrente = `
  PeladaAPI.ativa = PeladaAPI.buscar = async () => ({ id: 7, nome: "Da conta", status: "EM_ANDAMENTO", quantidadeTimes: 2, revisao: 90 });
  PeladaAPI.retomarPorId = async () => ({ pelada: await PeladaAPI.ativa(), partidas: [], times: await PeladaAPI.listarTimes() });
  PeladaAPI.listarPartidas = PeladaAPI.listarObservacoes = PeladaAPI.listarMinhas = async () => [];
  PeladaAPI.listarTimes = async () => [{ id: 10, nome: "A", jogadores: [{ id: 1, nome: "Ana", estrelas: 4 }] }, { id: 11, nome: "B", jogadores: [] }];
  PeladaAPI.listarJogadores = async () => [{ id: 1, nome: "Ana", estrelas: 4 }];`;

test("depois de reabrir, a conta mais nova entra; com mudança por enviar, fica o celular", async () => {
  for (const [mudou, nome] of [[false, "Da conta"], [true, "Terça"]]) {
    const t = jogando();
    t.r("LocalJogo.confirmarEnvio(LocalJogo.montarPayloadSync({ encerrar: false }), LocalJogo.obter().revisao)");
    if (mudou) t.r(`LocalJogo.adicionarObservacaoLocal({ tipo: "OBSERVACAO", texto: "só aqui" })`);
    t.r("mostrarTela('tela-times')");
    const novo = await reabrirApp({ storage: t.storage, api: contaNaFrente });
    assert.equal(novo.telaInicial, "tela-times");
    assert.equal(novo.r("LocalJogo.obter().nome"), nome);
  }
});

/* ---------- card de quarentena ---------- */

test("a interface não tem mais o card de quarentena nem fala em suporte", () => {
  const html = fs.readFileSync(path.join(__dirname, "../frontend/index.html"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "../frontend/js/app.js"), "utf8");
  for (const proibido of [/box-armazenamento/, /quarentena/i, /Atenção aos dados/, /Recriar súmula/, /Apagar cópia/, /Copiar para o suporte/]) {
    assert.doesNotMatch(html, proibido);
  }
  for (const proibido of [/box-armazenamento/, /btn-(recriar-sumula|descartar-quarentena|copiar-quarentena)/, /para o suporte/, /Dados danificados/]) {
    assert.doesNotMatch(app, proibido);
  }
});

test("cópia de segurança é guardada em silêncio; memória cheia continua avisando", () => {
  const t = jogando();
  const agendados = [];
  t.c.setTimeout = (fn) => agendados.push(fn);
  t.r(`Cofre.guardarCopia(Cofre.DADOS[0], "{}", "conflito")`);
  assert.equal(agendados.length, 0);
  t.r(`aoProblemaDeArmazenamento("cota")`);
  agendados.forEach((fn) => fn());
  assert.match([...t.r("toasts")].at(-1), /Memória do celular cheia/);
});

/* ---------- pelada ausente (404) e conflito (409) ---------- */

/** Pelada 7 não existe mais na conta; a nova é a 50. */
function semPeladaNaConta(t, { ativa = "{}", criar = "({ id: 50, status: 'AGUARDANDO', revisao: 0 })" } = {}) {
  t.r(`var chamadas = []; var envios = [];
    PeladaAPI.sincronizarCompleta = async (id, p) => { chamadas.push("sync:" + id); if (id === 7) throw ${falha(404)}; envios.push(p); return { revisao: p.revisao }; };
    PeladaAPI.buscar = async () => { throw ${falha(404)}; };
    PeladaAPI.ativa = async () => (${ativa});
    PeladaAPI.criar = async (d, chave) => { chamadas.push("criar:" + chave); return ${criar}; };`);
}

test("404 no jogo aberto: cria outra pelada na conta e a partida segue de onde estava", async () => {
  const t = jogando();
  t.r(`rodada(); ${abrirPartida}`);
  semPeladaNaConta(t);
  assert.equal(await t.r("sincronizarJogoAgora()"), true);
  assert.deepEqual([...t.r("chamadas")].map((x) => x.split(":")[0]), ["sync", "criar", "sync"]);
  assert.equal(t.r("LocalJogo.obter().peladaId"), 50);
  assert.equal(t.r("estado.peladaId"), 50);
  assert.equal(t.r("envios[0].partidas.length"), 1);
  assert.equal(t.r("LocalJogo.temPartidaAberta()"), true);
  assert.equal(t.r("telaAtivaId()"), "tela-partida");
  assert.equal(t.ponto().peladaAtivaId, 50);
  assert.equal(t.r("temSyncJogoPendente()"), false);
  assert.deepEqual([...t.r("toasts")], []);
});

test("404 no jogo aberto: resposta perdida repete com a mesma chave", async () => {
  const t = jogando();
  semPeladaNaConta(t, { criar: "(() => { throw new Error('Sem conexão'); })()" });
  assert.equal(await t.r("sincronizarJogoAgora()"), false);
  assert.equal(t.r("LocalJogo.obter().peladaId"), 7);
  const [, primeira] = t.r("chamadas");
  // A pelada foi criada, só a resposta se perdeu
  semPeladaNaConta(t, { ativa: "{ id: 50, status: 'AGUARDANDO' }" });
  assert.equal(await t.r("sincronizarJogoAgora()"), true);
  assert.equal(t.r("chamadas")[1], primeira);
});

test("404 no jogo aberto com outra pelada na conta: não cria e explica na faixa", async () => {
  const t = jogando();
  t.r("mostrarTela('tela-times')");
  semPeladaNaConta(t, { ativa: "{ id: 9, status: 'AGUARDANDO' }" });
  assert.equal(await t.r("sincronizarJogoAgora()"), false);
  assert.deepEqual([...t.r("chamadas")], ["sync:7"]);
  assert.match(t.c.document.getElementById("txt-faixa-envio").textContent, /^Salvo neste celular\..*outra pelada aberta/);
  assert.deepEqual([...t.r("toasts")], []);
});

/** Devolve a conta com o que este celular tem agora, com ids de lá; `mudar` altera o que a conta responde. */
function conflitoCom(t, mudar = "") {
  t.r(`var chamadas = []; var recusas = 1;
    var conta = JSON.parse(JSON.stringify({ times: LocalJogo.listarTimes(), jogadores: LocalJogo.listarJogadores(),
      observacoes: LocalJogo.listarObservacoes(), partidas: LocalJogo.obter().rodadasFinalizadas }));
    conta.partidas.forEach((p, i) => { p.id = 500 + i; }); conta.jogadores.forEach((j, i) => { j.id = 900 + i; });
    ${mudar};
    PeladaAPI.sincronizarCompleta = async (id, p) => { chamadas.push(p); if (recusas-- > 0) throw ${falha(409, ', codigo: "REVISAO_CONFLITO"')}; return { revisao: p.revisao }; };
    PeladaAPI.buscar = async () => ({ id: 7, status: "EM_ANDAMENTO", revisao: 90 });
    PeladaAPI.listarTimes = async () => conta.times; PeladaAPI.listarJogadores = async () => conta.jogadores;
    PeladaAPI.listarObservacoes = async () => conta.observacoes; PeladaAPI.listarPartidas = async () => conta.partidas;
    PeladaAPI.buscarPartida = async (id) => conta.partidas.find((p) => p.id === id);`);
}

test("409 com tudo da conta também aqui: envia de novo sem perguntar", async () => {
  const t = jogando();
  t.r("rodada()");
  conflitoCom(t);
  t.r("rodada(); mostrarTela('tela-times')");
  assert.equal(await t.r("sincronizarJogoAgora()"), true);
  assert.equal(t.r("chamadas.length"), 2);
  assert.equal(t.r("chamadas[1].revisaoBase"), 90);
  assert.equal(t.r("chamadas[1].partidas.length"), 2);
  assert.equal(t.r("temSyncJogoPendente()"), false);
  assert.deepEqual([...t.r("toasts")], []);
});

for (const [caso, mudar] of [
  ["placar", "conta.partidas[0].golsTimeA = 5"],
  ["lance", "conta.partidas[0].eventos.push({ tipo: 'GOL', jogadorNome: 'Zé' })"],
  ["rodada a mais", "conta.partidas.push({ ...conta.partidas[0], id: 599, numeroRodada: 2 })"],
  ["rodada em andamento", "conta.partidas[0].status = 'EM_ANDAMENTO'"],
  ["jogador", "conta.jogadores.push({ id: 999, nome: 'Rui', estrelas: 3 })"],
  ["escalação", "conta.times[0].jogadores = []"],
  ["observação", "conta.observacoes.push({ tipo: 'OBSERVACAO', texto: 'de lá' })"],
]) {
  test(`409 com ${caso} diferente na conta: não substitui, pede a escolha`, async () => {
    const t = jogando();
    t.r("rodada()");
    conflitoCom(t, mudar);
    t.r("mostrarTela('tela-times')");
    assert.equal(await t.r("sincronizarJogoAgora()"), false);
    assert.equal(t.r("chamadas.length"), 1);
    assert.equal(t.r("lerSyncJogoPendente().conflito"), true);
    assert.equal(t.c.document.getElementById("btn-escolher-versao").classList.contains("oculto"), false);
  });
}

test("409 que se repete depois de reconciliar não vira laço", async () => {
  const t = jogando();
  t.r("rodada()");
  conflitoCom(t);
  t.r("recusas = 99");
  assert.equal(await t.r("sincronizarJogoAgora()"), false);
  assert.equal(t.r("chamadas.length"), 2);
});

test("409 ao Finalizar sem nada a perder: a súmula vai sozinha", async () => {
  const t = jogando();
  t.r("rodada()");
  conflitoCom(t);
  t.r(FINALIZADA);
  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.r("chamadas.length"), 2);
  assert.deepEqual([t.r("chamadas[1].encerrar"), t.r("chamadas[1].revisaoBase")], [true, 90]);
  assert.equal(t.r("sumulasPorEnviar().length"), 0);
  assert.equal(t.r("LocalJogo.temJogoLocal()"), false);
  assert.deepEqual([...t.r("toasts")], []);
});

/* ---------- falha passageira ---------- */

test("rede caindo: nenhum alerta, a faixa informa e o reenvio é agendado", async () => {
  const t = jogando();
  const esperas = [];
  t.c.setTimeout = (_fn, ms) => esperas.push(ms);
  t.r("mostrarTela('tela-times'); PeladaAPI.sincronizarCompleta = async () => { throw new Error('Failed to fetch'); };");
  assert.equal(await t.r("sincronizarJogoAgora()"), false);
  assert.deepEqual([...t.r("toasts")], []);
  assert.deepEqual(esperas, [20000]);
  assert.equal(t.c.document.getElementById("txt-faixa-envio").textContent, "Salvo neste celular. Enviaremos para a conta em instantes.");
  t.c.navigator.onLine = false;
  t.r("atualizarFaixaEnvio()");
  assert.match(t.c.document.getElementById("txt-faixa-envio").textContent, /quando a internet voltar\.$/);
});
