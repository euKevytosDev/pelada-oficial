const test = require("node:test");
const assert = require("node:assert/strict");
const { memoria, carregarApp, entrar } = require("./apoio");

const FILA = "pelada_sync_encerrar_pendente";
const payload = { jogadores: [{ clientId: "j1" }], times: [{ clientId: "t1" }], partidas: [] };
const item = (peladaId, extra = {}) => ({ peladaId, nome: `P${peladaId}`, ts: 1, payload, ...extra });

/** Servidor de mentira: `respostas(rota)` devolve o resumo ou lança {status}. */
function app(fila, opcoes = {}) {
  const t = carregarApp(opcoes);
  t.chamadas = [];
  t.c.__ativa = {};
  t.c.__api = async (rota, id) => {
    t.chamadas.push(`${rota}:${id ?? ""}`);
    return (opcoes.servidor || (() => ({})))(rota, id, t);
  };
  t.r(`
    PeladaAPI.sincronizarCompleta = (id) => __api("sync", id);
    PeladaAPI.criar = (d, chave) => __api("criar", chave);
    PeladaAPI.salvarElenco = (l) => __api("elenco", l.length);
    PeladaAPI.buscar = (id) => __api("buscar", id);
    PeladaAPI.ativa = async () => __ativa;
    PeladaAPI.listarElenco = async () => [];
    entrarNaHome = async () => {};
    var escolha = "salvar"; var perguntas = [];
    escolherOpcao = async (titulo) => (perguntas.push(titulo), escolha);
    carregarObservacoes = async () => {};
  `);
  if (fila) t.storage.setItem(`${FILA}_u_1`, typeof fila === "string" ? fila : JSON.stringify(fila));
  t.fila = () => JSON.parse(t.storage.getItem(`${FILA}_u_1`) || "[]");
  t.quarentena = () => [...t.r("Cofre.listarQuarentena()")];
  return t;
}
const recusar = (status) => {
  throw Object.assign(new Error(`HTTP ${status}`), { status });
};

test("envia tudo e esvazia a fila", async () => {
  const t = app([item(7), item(8)]);
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.chamadas, ["sync:7", "sync:8"]);
  assert.equal(t.storage.getItem(`${FILA}_u_1`), null);
});

test("sem rede a fila fica inteira", async () => {
  const t = app([item(7), item(8)], { servidor: () => recusar(undefined) });
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.fila().map((x) => x.peladaId), [7, 8]);
});

test("item sem pelada nunca chama criar sozinho e não segura os outros", async () => {
  const t = app([item(null), item(8)]);
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.chamadas, ["sync:8"]);
  assert.deepEqual(t.fila().map((x) => x.peladaId), [null]);
});

test("Enviar agora cria só com confirmação, com chave estável", async () => {
  const t = app([item(null)], {
    servidor: (rota, _id, app) => {
      if (rota !== "criar") return {};
      if (app.chamadas.length === 1) recusar(undefined);
      return { id: 50 };
    },
  });
  t.c.resposta = false;
  await t.r("criarPeladaDasSumulasAvulsas()");
  assert.deepEqual(t.chamadas, []);

  t.c.resposta = true;
  await assert.rejects(t.r("criarPeladaDasSumulasAvulsas()"));
  await t.r("criarPeladaDasSumulasAvulsas()");
  assert.equal(t.chamadas[0], t.chamadas[1]);
  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.chamadas[2], "sync:50");
  assert.equal(t.fila().length, 0);
});

test("fila ilegível vai inteira para a quarentena", async () => {
  const t = app('[{"peladaId":7,"payl');
  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.storage.getItem(`${FILA}_u_1`), null);
  assert.equal(t.quarentena()[0].conteudo, '[{"peladaId":7,"payl');
});

test("item sem payload vai para a quarentena e os bons são enviados", async () => {
  const t = app([{ peladaId: 7, nome: "sem payload" }, item(8)]);
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.chamadas, ["sync:8"]);
  assert.deepEqual(JSON.parse(t.quarentena()[0].conteudo), [{ peladaId: 7, nome: "sem payload" }]);
});

test("súmula incompleta sem jogo local vai para a quarentena, não para o lixo", async () => {
  const ruim = item(7, { payload: { jogadores: [], times: [], partidas: [] } });
  const t = app([ruim, item(8)]);
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.chamadas, ["sync:8"]);
  assert.equal(t.quarentena()[0].motivo, "sumula-incompleta");
  assert.deepEqual(JSON.parse(t.quarentena()[0].conteudo), [ruim]);
});

test("sem espaço para a quarentena: item ruim continua na fila e novo item não o apaga", () => {
  const t = app([{ peladaId: 7, nota: "x".repeat(400) }]);
  const antes = t.storage.getItem(`${FILA}_u_1`);
  t.storage.cota = t.storage.uso();
  t.c.__item = item(8);
  assert.throws(() => t.r("enfileirarSyncEncerrar(__item)"), /Memória do celular cheia/);
  assert.equal(t.storage.getItem(`${FILA}_u_1`), antes);
});

test("404 vai para a quarentena, não trava a fila e não cria nada sozinho", async () => {
  const t = app([item(7), item(8)], { servidor: (_r, id) => (id === 7 ? recusar(404) : {}) });
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.chamadas, ["sync:7", "sync:8"]);
  assert.equal(t.fila().length, 0);
  assert.equal(t.quarentena()[0].motivo, "sem-pelada");
  assert.deepEqual(JSON.parse(t.quarentena()[0].conteudo), [item(7)].map((x) => ({ ...x })));
});

test("404 sem espaço para a cópia: o item continua na fila", async () => {
  const t = app([item(7)], { servidor: () => recusar(404) });
  t.storage.cota = t.storage.uso();
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.fila().map((x) => x.peladaId), [7]);
  assert.equal(t.quarentena().length, 0);
});

test("404: jogo finalizado que ficou no celular não volta como aberto", async () => {
  const t = app([item(7, { peladaIdLocal: 7 })], { servidor: () => recusar(404) });
  comJogo(t);
  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.r("LocalJogo.temJogoLocal()"), true);
  assert.equal(t.r("jogoLocalAberto()"), null);
});

/** Pelada 7 sumiu da conta; a nova é a 50. */
const semPelada7 = (rota, id) => (rota === "criar" ? { id: 50 } : id === 7 ? recusar(404) : {});

test("recriar súmula só com confirmação; depois ela chega à pelada nova", async () => {
  const t = app([item(7)], { servidor: semPelada7 });
  await t.r("sincronizarEncerrarPendente()");
  t.chamadas.length = 0;

  t.r("escolha = null");
  await t.r("recriarSumulas()");
  assert.deepEqual(t.chamadas, ["buscar:7"]);
  assert.equal(t.quarentena().length, 1);

  t.r("escolha = 'salvar'");
  await t.r("recriarSumulas()");
  assert.equal(t.quarentena().length, 0);
  assert.equal(t.fila()[0].peladaIdLocal, 7);
  await t.r("sincronizarEncerrarPendente()");
  assert.equal(t.chamadas.at(-1), "sync:50");
  assert.equal(t.fila().length, 0);
});

test("recriar súmula: resposta perdida repete com a mesma chave", async () => {
  let vez = 0;
  const t = app([item(7)], {
    servidor: (rota, id) => (rota === "criar" && ++vez === 1 ? recusar(undefined) : semPelada7(rota, id)),
  });
  await t.r("sincronizarEncerrarPendente()");
  await assert.rejects(t.r("recriarSumulas()"));
  assert.equal(t.quarentena().length, 1);
  // A primeira tentativa criou a pelada: ela aparece como ativa e não pode bloquear a repetição
  t.c.__ativa = { id: 50, status: "AGUARDANDO" };
  await t.r("recriarSumulas()");
  const criar = t.chamadas.filter((x) => x.startsWith("criar"));
  assert.equal(criar.length, 2);
  assert.equal(criar[0], criar[1]);
});

test("recriar súmula: pelada que voltou a responder é reenviada, sem criar outra", async () => {
  const t = app([item(7)], { servidor: (rota) => (rota === "sync" ? recusar(404) : {}) });
  await t.r("sincronizarEncerrarPendente()");
  await t.r("recriarSumulas()");
  assert.equal(t.r("perguntas.length"), 0);
  assert.equal(t.chamadas.some((x) => x.startsWith("criar")), false);
  assert.deepEqual(t.fila().map((x) => x.peladaId), [7]);
});

test("recriar súmula é recusado com outra pelada aberta (o servidor fecharia o rascunho)", async () => {
  const t = app([item(7)], { servidor: semPelada7 });
  await t.r("sincronizarEncerrarPendente()");
  t.c.__ativa = { id: 9, status: "AGUARDANDO" };
  await assert.rejects(t.r("recriarSumulas()"), /em aberto/);
  assert.equal(t.chamadas.some((x) => x.startsWith("criar")), false);
  assert.equal(t.quarentena().length, 1);
});

test("súmula sem pelada: a Home oferece Enviar agora, sem alerta, e o toque resolve tudo", async () => {
  const t = app([item(7)], { servidor: semPelada7 });
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual([...t.r("toasts")], []);
  t.r("mostrarTela('tela-inicio')");
  const box = t.c.document.getElementById("box-sumula-pendente");
  assert.equal(box.classList.contains("oculto"), false);
  assert.match(t.c.document.getElementById("txt-sumula-pendente").textContent, /"P7": falta enviar/);

  await t.r("enviarSumulasPendentes(document.getElementById('btn-enviar-sumula-pendente'))");
  assert.equal(t.chamadas.at(-1), "sync:50");
  assert.equal(t.r("sumulasPorEnviar().length"), 0);
  assert.equal(box.classList.contains("oculto"), true);
  assert.match([...t.r("toasts")].at(-1), /Súmula salva na sua conta/);
});

test("súmula sem pelada: apagar do celular pede confirmação e não reabre o jogo", async () => {
  const t = app([item(7, { peladaIdLocal: 7 })], { servidor: semPelada7 });
  comJogo(t);
  await t.r("sincronizarEncerrarPendente()");
  t.r("escolha = 'apagar'");
  t.c.resposta = false;
  await t.r("recriarSumulas()");
  assert.equal(t.quarentena().length, 1);

  t.c.resposta = true;
  await t.r("recriarSumulas()");
  assert.equal(t.quarentena().length, 0);
  assert.equal(t.r("jogoLocalAberto()"), null);
  assert.equal(t.chamadas.some((x) => x.startsWith("criar")), false);
});

test("finalizada de novo durante o envio: a súmula nova não é apagada", async () => {
  const t = app(null, {
    servidor: (rota, id, app) => {
      if (app.chamadas.length === 1) app.r("enfileirarSyncEncerrar({ ...__item, nome: 'nova' })");
      return {};
    },
  });
  t.c.__item = item(7);
  t.r("enfileirarSyncEncerrar(__item)");
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.chamadas, ["sync:7", "sync:7"]);
  assert.equal(t.fila().length, 0);
});

test("trocar de conta durante o envio não mexe na fila de nenhuma das duas", async () => {
  const t = app([item(7)], {
    servidor: (_r, _id, app) => {
      app.r("limparSessao()");
      entrar(app.c, { id: 2 });
      app.storage.setItem(`${FILA}_u_2`, JSON.stringify([item(20)]));
      throw new Error("A conta mudou durante o envio");
    },
  });
  await t.r("sincronizarEncerrarPendente()");
  assert.deepEqual(t.chamadas, ["sync:7"]);
  assert.deepEqual(t.fila().map((x) => x.peladaId), [7]);
  assert.equal(JSON.parse(t.storage.getItem(`${FILA}_u_2`)).length, 1);
});

/* ---------- sair e trocar de conta ---------- */

function comJogo(t) {
  t.r(`LocalJogo.iniciarPeladaLocal({ peladaId: 7, jogadores: [{ nome: "Ana" }, { nome: "Bia" }] });
       LocalJogo.sortearTimesLocal(); estado.times = LocalJogo.listarTimes(); estado.partidaAtual = { id: "lp-1" };`);
}

test("sair com pendência exige confirmação; negar mantém a sessão", async () => {
  const t = app([item(9)], { servidor: () => recusar(undefined) });
  comJogo(t);
  t.c.resposta = false;
  await t.r("sairConta()");
  assert.match(t.c.confirmacoes.at(-1), /1 súmula.*\n.*pelada em aberto/s);
  assert.equal(t.storage.getItem("pelada_token"), "token-1");
});

test("sair, entrar com outra conta e voltar: cada um encontra o que é seu", async () => {
  const t = app([item(9)], { servidor: () => recusar(undefined) });
  comJogo(t);
  await t.r("sairConta()");
  assert.equal(t.storage.getItem("pelada_token"), null);

  entrar(t.c, { id: 2 });
  assert.equal(t.r("LocalJogo.obter()"), null);
  assert.equal(t.r("lerFilaSyncEncerrar().length"), 0);
  assert.equal(t.r("estado.partidaAtual"), null);

  t.r("limparSessao()");
  entrar(t.c, { id: 1 });
  assert.equal(t.r("LocalJogo.obter().times.length"), 2);
  assert.equal(t.fila().length, 1);
});

test("sair sem pendência não pergunta", async () => {
  const t = app();
  await t.r("sairConta()");
  assert.equal(t.c.confirmacoes.length, 0);
  assert.equal(t.storage.getItem("pelada_token"), null);
});

test("sessão expirada mantém jogo e fila; outra conta não herda a tela", () => {
  const t = app([item(9)]);
  comJogo(t);
  assert.throws(() => t.r("forcarLogout('Sessão expirada')"));
  entrar(t.c, { id: 2 });
  assert.equal(t.r("estado.partidaAtual"), null);
  assert.equal(t.r("LocalJogo.temJogoLocal()"), false);
  assert.ok(t.storage.getItem("pelada_jogo_local_v4_u_1"));
  assert.equal(t.fila().length, 1);
});

test("outra aba trocou de conta: esta recarrega sem gravar na conta nova", () => {
  const t = app();
  comJogo(t);
  entrar(t.c, { id: 2 }, false);
  t.c.ouvintes.storage.forEach((fn) => fn({ key: "pelada_usuario" }));
  assert.equal(t.c.location.recarregou, 1);
  assert.equal(t.r("estado.partidaAtual"), null);
  assert.equal(t.storage.getItem("pelada_jogo_local_v4_u_2"), null);
});

test("fila antiga sem dono só é adotada se o servidor confirmar a pelada", async () => {
  const raw = JSON.stringify([item(7)]);
  const dona = app(null, { storage: memoria({ [FILA]: raw }) });
  assert.equal(dona.storage.getItem(`${FILA}_sem_dono`), raw);
  assert.equal(await dona.r("adotarDadosSemDono()"), true);
  assert.equal(dona.fila().length, 1);

  const outra = app(null, { storage: memoria({ [FILA]: raw }), servidor: () => recusar(404) });
  assert.equal(await outra.r("adotarDadosSemDono()"), false);
  assert.equal(outra.fila().length, 0);
  assert.equal(outra.storage.getItem(`${FILA}_sem_dono`), raw);
});

/* ---------- elenco ---------- */

const ELENCO = "pelada_elenco_conta_u_1";
const PENDENTE = "pelada_elenco_pendente_u_1";

test("elenco: backup ilegível vai para a quarentena e a pendência continua", async () => {
  const t = app();
  t.storage.setItem(ELENCO, "[{");
  t.storage.setItem(PENDENTE, "123");
  assert.equal(await t.r("reenviarElencoPendente()"), false);
  assert.equal(t.storage.getItem(PENDENTE), "123");
  assert.equal(t.quarentena()[0].conteudo, "[{");
  assert.deepEqual(t.chamadas, []);
});

test("elenco: pendência só sai após o envio, e não se houve novo salvamento", async () => {
  const t = app(null, { servidor: (_r, _i, app) => (app.chamadas.length === 1 ? app.r("marcarElencoPendente()") : {}) });
  t.r(`salvarElencoLocalBackup([{ nome: "Ana" }]); marcarElencoPendente();`);
  await t.r("reenviarElencoPendente()");
  assert.ok(t.storage.getItem(PENDENTE));
  await t.r("reenviarElencoPendente()");
  assert.equal(t.storage.getItem(PENDENTE), null);
});

test("elenco: sem espaço devolve false, avisa e mantém o backup anterior", () => {
  const t = app();
  t.r(`var avisos = []; aoProblemaDeArmazenamento = (x) => avisos.push(x); salvarElencoLocalBackup([{ nome: "Ana" }]);`);
  const antes = t.storage.getItem(ELENCO);
  t.storage.cota = t.storage.uso();
  assert.equal(t.r(`salvarElencoLocalBackup([{ nome: "Ana" }, { nome: "Bia" }])`), false);
  assert.equal(t.storage.getItem(ELENCO), antes);
  assert.deepEqual([...t.r("avisos")], ["cota"]);
});

test("cronômetro: sem espaço avisa e mantém o valor na memória", () => {
  const t = app();
  comJogo(t);
  t.r("var avisos = []; aoProblemaDeArmazenamento = (x) => avisos.push(x);");
  t.storage.cota = t.storage.uso();
  t.r("persistirCronometro(true)");
  assert.deepEqual([...t.r("avisos")], ["cota"]);
  assert.equal(t.r("LocalJogo.lerCronometro().partidaId"), "lp-1");
});
