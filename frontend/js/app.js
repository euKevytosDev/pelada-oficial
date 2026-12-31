/**
 * Pelada Oficial — telas no celular
 *
 * - Estrelas 1 a 10
 * - Goleiros fixos (emprestáveis entre times)
 * - Nome do time editável (padrão = jogador com mais estrelas)
 * - Gol contra (invertido: time que sofreu escolhe o autor)
 */

const estado = {
  peladaId: null,
  peladaAtiva: null,
  ultimaPelada: null,
  historicoPeladas: [],
  estrelasSelecionadas: 5,
  times: [],
  goleiros: [],
  partidaAtual: null,
  resumoAtual: null,
  sumulaManual: false,
  telaAntesSumula: "tela-inicio",
  telaAntesConfig: "tela-inicio",
  telaAntesHistorico: "tela-inicio",
  telaAntesPlanos: "tela-configuracoes",
  telaAntesRelatorio: "tela-inicio",
  relatorioMensalAtual: null,
  vendoTabelaAoVivo: false,
};

/** Pelada encerrada pode ser retomada por até 24h. */
const JANELA_RETOMAR_MS = 24 * 60 * 60 * 1000;

function mostrarTela(id) {
  document.querySelectorAll(".tela").forEach((tela) => tela.classList.remove("ativa"));
  document.getElementById(id).classList.add("ativa");
  const nav = document.getElementById("nav-home");
  if (nav) {
    nav.classList.toggle("oculto", id !== "tela-inicio" && id !== "tela-elenco");
    nav.querySelectorAll("[data-nav]").forEach((btn) => {
      const ativo = btn.dataset.nav === id;
      btn.classList.toggle("ativo", ativo);
      if (ativo) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    atualizarNavHomePresa();
  }
  gravarPontoRetomada();
  atualizarBloqueiosDeJogo();
  atualizarFaixaEnvio();
  if (id !== "tela-classificacao" || !estado.vendoTabelaAoVivo) {
    document.getElementById("tela-classificacao")?.classList.remove("classificacao-ao-vivo");
    if (id !== "tela-classificacao") estado.vendoTabelaAoVivo = false;
  }

  const titulos = {
    "tela-auth": "Entre para salvar sua pelada",
    "tela-inicio": "Controle da pelada no celular",
    "tela-configuracoes": "Configurações",
    "tela-planos": "Pelada Oficial Pro",
    "tela-pagamento-ok": "Pagamento confirmado",
    "tela-pagamento-falhou": "Pagamento",
    "tela-relatorio-mensal": "Relatório do mês",
    "tela-historico": "Histórico de peladas",
    "tela-sumula-manual": "Gerar súmula sem marcar jogo",
    "tela-jogadores": "Jogadores e goleiros",
    "tela-elenco": "Elenco da conta",
    "tela-times": "Times sorteados",
    "tela-partida": "Partida ao vivo",
    "tela-classificacao": "Classificação",
    "tela-fim": "Súmula oficial",
    "tela-penaltis": "Pênaltis — desempate",
  };
  document.getElementById("subtitulo-tela").textContent = titulos[id] || "";
  if (id === "tela-fim" && typeof CompartilharSumula !== "undefined") CompartilharSumula.pintar();
}

function atualizarNavHomePresa() {
  const nav = document.getElementById("nav-home");
  if (!nav) return;
  const noElenco = telaAtivaId() === "tela-elenco" && !nav.classList.contains("oculto");
  const topo = typeof nav.getBoundingClientRect === "function" ? nav.getBoundingClientRect().top : 1;
  const presa = noElenco && (window.scrollY || 0) > 8 && topo <= 0.5;
  nav.classList.toggle("presa", presa);
}

window.addEventListener("scroll", atualizarNavHomePresa, { passive: true });

function toast(mensagem) {
  const el = document.getElementById("toast");
  el.textContent = mensagem;
  el.classList.remove("oculto");
  clearTimeout(toast._timer);
  // Texto maior fica mais tempo na tela
  toast._timer = setTimeout(() => el.classList.add("oculto"), Math.max(1300, String(mensagem).length * 27.5));
}

const AVISO_COTA =
  "Memória do celular cheia: as últimas mudanças ainda não foram gravadas. Libere espaço e não feche o app.";
let ultimoAvisoCota = 0;

/**
 * Chamado pelo Cofre (api.js). A cópia de segurança é assunto interno e só vai para o log; memória
 * cheia aparece porque só o usuário resolve, e fechar o app perderia o jogo.
 */
function aoProblemaDeArmazenamento(tipo, motivo) {
  if (tipo !== "cota") {
    console.warn("[armazenamento] Cópia de segurança guardada:", motivo);
    return;
  }
  // Depois da gravação em curso, para a faixa mostrar o estado final
  setTimeout(atualizarFaixaEnvio, 0);
  // O cronômetro grava a cada segundo: não repete o aviso a cada tentativa
  if (Date.now() - ultimoAvisoCota < 30000) return;
  ultimoAvisoCota = Date.now();
  setTimeout(() => toast(AVISO_COTA), 2700);
}

/* ---------- ponto de retomada ---------- */

/** Onde o usuário estava: { peladaAtivaId, tela, revisao, tabelaAoVivo, ts }, por conta. */
const RETOMADA_KEY = "pelada_retomada";
const TELAS_DA_PELADA = ["tela-jogadores", "tela-times", "tela-partida", "tela-classificacao"];
/** Depois disso, abrir o app cai na Home e não numa súmula antiga. */
const JANELA_SUMULA_MS = 60 * 60 * 1000;
let pontoEmMemoria = { conta: null, ponto: null };

function lerPontoRetomada() {
  const conta = Cofre.conta();
  if (!conta) return null;
  if (pontoEmMemoria.conta !== conta) {
    let ponto = null;
    try {
      ponto = JSON.parse(Cofre.ler(RETOMADA_KEY) || "null");
    } catch (_) {
      /* ilegível: vale o jogo salvo */
    }
    pontoEmMemoria = { conta, ponto: ponto?.tela ? ponto : null };
  }
  return pontoEmMemoria.ponto;
}

/**
 * Telas de passagem (Configurações, Planos, Elenco...) não mudam o ponto: reabrir volta à última
 * tela da pelada, à súmula ou à Home. `forcar` renova a hora mesmo sem mudança.
 */
function gravarPontoRetomada({ forcar = false, semPelada = false } = {}) {
  const conta = Cofre.conta();
  if (!conta || !getToken()) return;
  const anterior = lerPontoRetomada();
  const ativa = telaAtivaId();
  const valeTela =
    ativa === "tela-inicio" || TELAS_DA_PELADA.includes(ativa) || (ativa === "tela-fim" && !estado.sumulaManual);
  if (!valeTela && !anterior) return;

  const tela = valeTela ? ativa : anterior.tela;
  const jogo = LocalJogo.obter();
  let peladaAtivaId = null;
  if (tela === "tela-fim") {
    peladaAtivaId = valeTela ? estado.peladaId : anterior.peladaAtivaId;
  } else if (tela !== "tela-inicio") {
    peladaAtivaId = jogo?.peladaId;
  } else if (!semPelada) {
    const antes = anterior?.tela === "tela-fim" ? null : anterior?.peladaAtivaId;
    peladaAtivaId =
      jogoLocalAberto()?.peladaId || estado.peladaAtiva?.id || (antes && !peladaJaFinalizadaLocal(antes) ? antes : null);
  }
  const ponto = {
    peladaAtivaId: peladaAtivaId ?? null,
    tela,
    revisao: jogo && String(jogo.peladaId ?? "") === String(peladaAtivaId ?? "") ? jogo.revisao : null,
    tabelaAoVivo: valeTela ? ativa === "tela-classificacao" && estado.vendoTabelaAoVivo : !!anterior.tabelaAoVivo,
  };
  if (!forcar && anterior && Object.keys(ponto).every((k) => ponto[k] === anterior[k])) return;
  ponto.ts = Date.now();
  try {
    Cofre.gravar(RETOMADA_KEY, JSON.stringify(ponto), { dono: conta, avisarFalha: false });
    pontoEmMemoria = { conta, ponto };
  } catch (err) {
    console.warn("[retomada] Ponto não gravado", err);
  }
}

/** Chamado pelo LocalJogo a cada gravação; o cronômetro grava toda hora sem mudar a revisão. */
function aoMudarJogo({ peladaId, revisao }) {
  const ponto = lerPontoRetomada();
  if (ponto && ponto.revisao === revisao && String(ponto.peladaAtivaId ?? "") === String(peladaId ?? "")) return;
  gravarPontoRetomada();
}

/** O sistema pode matar o app a qualquer momento depois disto. */
function guardarAntesDeSair() {
  persistirCronometro(true);
  gravarPontoRetomada({ forcar: true });
  pararVibracaoCrono();
}

let loadingCount = 0;
function mostrarLoading(texto) {
  const overlay = document.getElementById("loading-overlay");
  const label = document.getElementById("loading-texto");
  if (label) label.textContent = texto || "Carregando...";
  loadingCount += 1;
  if (overlay) overlay.classList.remove("oculto");
}

function esconderLoading() {
  loadingCount = Math.max(0, loadingCount - 1);
  if (loadingCount > 0) return;
  const overlay = document.getElementById("loading-overlay");
  if (overlay) overlay.classList.add("oculto");
}

async function comLoading(fn, texto) {
  mostrarLoading(texto);
  try {
    return await fn();
  } finally {
    esconderLoading();
  }
}

const emVoo = new Set();
/** Uma execução por vez: ignora o toque repetido e desabilita os botões até terminar. */
async function comTrava(nome, botoes, fn) {
  if (emVoo.has(nome)) return undefined;
  const lista = [botoes].flat().filter(Boolean);
  emVoo.add(nome);
  lista.forEach((b) => (b.disabled = true));
  try {
    return await fn();
  } finally {
    emVoo.delete(nome);
    lista.forEach((b) => (b.disabled = false));
  }
}

function msDesdeEncerramento(pelada) {
  const t = pelada?.encerradaEm || pelada?.criadaEm;
  if (!t) return Infinity;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? Infinity : Date.now() - d.getTime();
}

/** Já finalizou neste aparelho (viu súmula) — mesmo se o sync ainda não marcou ENCERRADA. */
function peladaJaFinalizadaLocal(peladaId) {
  return foiEncerradaNesteAparelho(peladaId) || syncEncerrarPendentePara(peladaId);
}

/** O snapshot deste celular é o da pelada que está na fila de Finalizar? */
function jogoLocalEhDoItem(item, local = LocalJogo.obter()) {
  if (!item || !local) return false;
  const idNoItem = item.peladaIdLocal !== undefined ? item.peladaIdLocal : item.peladaId;
  return String(idNoItem ?? "") === String(local.peladaId ?? "");
}

/**
 * Jogo deste celular ainda em aberto. O finalizado continua guardado até a conta confirmar
 * a súmula, mas não conta como aberto. A prova de que a súmula existe é a fila (ou a cópia
 * guardada quando a conta respondeu que a pelada não existe mais).
 */
function jogoLocalAberto() {
  if (!LocalJogo.temJogoLocal()) return null;
  const local = LocalJogo.obter();
  const finalizados = [...lerFilaSyncEncerrar(), ...sumulasSemPelada().map((q) => q.item)];
  if (finalizados.some((item) => jogoLocalEhDoItem(item, local))) return null;
  return local;
}

/** Antes de carregar outra pelada: solta o snapshot já finalizado (a súmula dele está na fila). */
function soltarJogoLocalFinalizado() {
  if (LocalJogo.temJogoLocal() && !jogoLocalAberto()) LocalJogo.limpar();
}

/** Observações: usa o snapshot do celular só se for o da pelada que está na tela. */
function telaUsaJogoLocal() {
  if (!LocalJogo.temJogoLocal()) return false;
  const id = LocalJogo.obter().peladaId;
  return !id || !estado.peladaId || String(id) === String(estado.peladaId);
}

/**
 * O que impede começar outra pelada:
 * "jogo" bloqueia; "rascunho" e "avulso" pedem confirmação de descarte; "livre" segue direto.
 */
function situacaoParaNovaPelada() {
  const local = jogoLocalAberto();
  const ativa = estado.peladaAtiva?.id ? estado.peladaAtiva : null;
  const localComJogo = !!local && LocalJogo.temTimesOuRodadas();
  if (localComJogo && local.peladaId) return "jogo";
  if (ativa?.status === "EM_ANDAMENTO") return "jogo";
  if (localComJogo) return "avulso";
  return local || ativa ? "rascunho" : "livre";
}

/** Esconde o que apagaria um jogo em aberto. As ações conferem de novo ao serem tocadas. */
function atualizarBloqueiosDeJogo() {
  const ocultar = (id, sim) => document.getElementById(id)?.classList.toggle("oculto", !!sim);
  const comPartidas = LocalJogo.temRodadasOuPartida();
  ocultar("btn-voltar-jogadores", comPartidas);
  ocultar("btn-re-sortear", comPartidas);
  ocultar("btn-voltar-classificacao", !comPartidas);
  ocultar("btn-cancelar-pelada", LocalJogo.temTimesOuRodadas());

  const emJogo = situacaoParaNovaPelada() === "jogo";
  ocultar("form-nova-pelada", emJogo);
  ocultar("aviso-nova-pelada", !emJogo);
  // Sem "Começar", o "Continuar" precisa estar à mão
  if (emJogo) ocultar("box-continuar", false);
}

/** Para UI: se finalizou localmente, trata como encerrada na lista. */
function peladaParaExibicao(pelada) {
  if (!pelada?.id) return pelada;
  if (!peladaJaFinalizadaLocal(pelada.id)) return pelada;
  if (pelada.status === "ENCERRADA") return pelada;
  return {
    ...pelada,
    status: "ENCERRADA",
    encerradaEm: pelada.encerradaEm || pelada.criadaEm || new Date().toISOString(),
  };
}

/** Continuar = só jogo interrompido no meio das rodadas (não após Finalizar). */
function podeContinuarPelada(pelada) {
  if (!pelada?.id) return false;
  if (peladaJaFinalizadaLocal(pelada.id)) return false;
  return pelada.status === "EM_ANDAMENTO" || pelada.status === "AGUARDANDO";
}

function podeVerSumula(pelada) {
  if (!pelada?.id) return false;
  if (peladaJaFinalizadaLocal(pelada.id)) return true;
  return pelada.status === "ENCERRADA" || pelada.status === "EM_ANDAMENTO";
}

function badgeStatusPelada(pelada) {
  const p = peladaParaExibicao(pelada);
  if (p.status === "EM_ANDAMENTO") return { cls: "", txt: "Ao vivo" };
  if (p.status === "AGUARDANDO") return { cls: "", txt: "Preparando" };
  return { cls: "encerrada", txt: "Encerrada" };
}

function metaPeladaHistorico(pelada) {
  const p = peladaParaExibicao(pelada);
  const quando = p.encerradaEm || p.criadaEm;
  const data = quando ? formatarDataBr(quando) : "";
  if (p.status === "ENCERRADA") {
    return data ? `Encerrada em ${data}` : "Encerrada";
  }
  if (p.status === "EM_ANDAMENTO") return "Pelada em andamento";
  return data ? `Criada em ${data}` : "";
}

/** No histórico: pode apagar encerradas (e as que já finalizou neste aparelho). */
function peladaPodeApagar(pelada) {
  if (!pelada?.id) return false;
  if (peladaJaFinalizadaLocal(pelada.id)) return true;
  if (pelada.status === "EM_ANDAMENTO") return false;
  return true;
}

function htmlItemHistorico(pelada, opcoes = {}) {
  const p = peladaParaExibicao(pelada);
  const badge = badgeStatusPelada(p);
  const meta = metaPeladaHistorico(p);
  const botoes = [];

  if (!pelada.soNoCelular && podeContinuarPelada(pelada)) {
    botoes.push(
      `<button type="button" class="btn-mini" data-hist-acao="continuar" data-pelada-id="${pelada.id}">Abrir pelada</button>`
    );
  }
  if (podeVerSumula(pelada)) {
    botoes.push(
      `<button type="button" class="btn-mini" data-hist-acao="sumula" data-pelada-id="${pelada.id}">Ver súmula</button>`
    );
  }
  if (opcoes.mostrarApagar && peladaPodeApagar(pelada)) {
    botoes.push(
      `<button type="button" class="btn-apagar btn-mini" data-hist-acao="apagar" data-pelada-id="${pelada.id}">Apagar</button>`
    );
  }

  return `
    <li data-pelada-id="${pelada.id}">
      <div class="historico-linha">
        <div>
          <strong>${pelada.nome || "Minha pelada"}</strong>
          <p class="historico-meta">${meta}</p>
        </div>
        <span class="badge-status ${badge.cls}">${badge.txt}</span>
      </div>
      ${botoes.length ? `<div class="historico-acoes">${botoes.join("")}</div>` : ""}
    </li>`;
}

function renderHistoricoLista(listaEl, peladas, limite, opcoes) {
  if (!listaEl) return;
  const itens = (peladas || []).slice(0, limite ?? peladas.length);
  if (!itens.length) {
    listaEl.innerHTML = `<li><span>Nenhuma pelada salva ainda</span><span class="meta">—</span></li>`;
    return;
  }
  listaEl.innerHTML = itens.map((p) => htmlItemHistorico(p, opcoes)).join("");
}

async function carregarHistoricoPeladas() {
  try {
    const lista = await PeladaAPI.listarMinhas();
    const ocultos = new Set(lerApagarPendentes().map(String));
    const daConta = (lista || []).filter((p) => p && p.id && !ocultos.has(String(p.id)));
    if (daConta[0]) {
      estado.ultimaPelada = daConta[0];
      Cofre.tentarChave("pelada_ultima_id", String(daConta[0].id));
    }
    estado.historicoPeladas = comSumulasDoCelular(daConta);
    return estado.historicoPeladas;
  } catch (_) {
    const ocultos = new Set(lerApagarPendentes().map(String));
    estado.historicoPeladas = comSumulasDoCelular(
      (estado.historicoPeladas || []).filter((p) => p && !p.soNoCelular && !ocultos.has(String(p.id)))
    );
    return estado.historicoPeladas;
  }
}

/** Súmula que a conta ainda não tem aparece no histórico como qualquer outra. */
function comSumulasDoCelular(lista) {
  const ids = new Set(lista.map((p) => String(p.id)));
  const extras = sumulasPorEnviar()
    .filter((x) => x.peladaId && x.resumo && !ids.has(String(x.peladaId)))
    .map((x) => ({
      id: x.peladaId,
      nome: x.nome || "Minha pelada",
      status: "ENCERRADA",
      encerradaEm: x.resumo.pelada?.encerradaEm,
      soNoCelular: true,
    }));
  return [...extras, ...lista];
}

function peladasParaHistoricoHome(idAtiva) {
  const ocultos = new Set(lerApagarPendentes().map(String));
  return (estado.historicoPeladas || []).filter(
    (p) =>
      p &&
      !ocultos.has(String(p.id)) &&
      (!idAtiva || Number(p.id) !== Number(idAtiva))
  );
}

const APAGAR_PENDENTE_KEY = "pelada_apagar_pendente";
const SYNC_ENCERRAR_KEY = "pelada_sync_encerrar_pendente";
/** Legado (vazava elenco entre contas no mesmo celular). */
const ELENCO_LOCAL_LEGACY = "pelada_elenco_conta_local";
const ELENCO_LOCAL_KEY = "pelada_elenco_conta";

/** Devolve true só se o elenco ficou gravado neste celular. */
function salvarElencoLocalBackup(jogadores) {
  const lista = deduplicarElencoLocal(jogadores);
  if (!Cofre.conta() || !lista.length) return false;
  // Backup ilegível vai para a quarentena antes de ser substituído
  lerElencoLocalBackup();
  if (!Cofre.tentar(ELENCO_LOCAL_KEY, JSON.stringify(lista))) return false;
  // Remove chave antiga compartilhada (vazamento entre contas)
  localStorage.removeItem(ELENCO_LOCAL_LEGACY);
  return true;
}

function lerElencoLocalBackup() {
  return deduplicarElencoLocal(Cofre.lerLista(ELENCO_LOCAL_KEY));
}

/** Conta dona do que está na memória desta aba (partida aberta, times, cronômetro). */
let contaNaTela = null;

/** Tira da memória tudo da conta anterior. O que está gravado continua, nas chaves dela. */
function esquecerContaDaMemoria() {
  zerarCronosDaMemoria();
  clearTimeout(syncJogoTimer);
  syncJogoTimer = null;
  syncJogoBloqueadoPosEncerrar = false;
  estado.peladaId = null;
  estado.peladaAtiva = null;
  estado.ultimaPelada = null;
  estado.times = [];
  estado.goleiros = [];
  estado.partidaAtual = null;
  estado.resumoAtual = null;
  estado.relatorioMensalAtual = null;
  estado.historicoPeladas = [];
  prepararElencoEdicao([]);
  contaNaTela = null;
}

/** Ao entrar: isola o que era de outra conta e começa com a memória limpa se a conta mudou. */
function prepararContaNoCelular(usuarioNovo) {
  Cofre.isolarLegados();
  const novoId = usuarioNovo?.id != null ? String(usuarioNovo.id) : "";
  if (novoId) {
    const anteriorId = localStorage.getItem(DONO_KEY);
    if (anteriorId !== novoId || (contaNaTela && contaNaTela !== novoId)) {
      esquecerContaDaMemoria();
      localStorage.removeItem(PELADA_KEY);
      localStorage.removeItem("pelada_ultima_id");
    }
    Cofre.tentarChave(DONO_KEY, novoId);
    contaNaTela = novoId;
  }
  // Sempre remove o backup legado global (era a fonte do vazamento)
  localStorage.removeItem(ELENCO_LOCAL_LEGACY);
}

// Outra aba trocou de conta: a memória desta aba não pode ser gravada na conta nova
window.addEventListener("storage", (e) => {
  if (e.key !== USER_KEY && e.key !== null) return;
  if (!contaNaTela || Cofre.conta() === contaNaTela) return;
  esquecerContaDaMemoria();
  location.reload();
});

const semDonoConferidos = new Set();
/**
 * Dados antigos sem dono conhecido (sessão caiu antes desta versão): só passam para esta conta
 * se o servidor confirmar que a pelada é dela. Senão, ficam guardados onde estão.
 */
async function adotarDadosSemDono() {
  const conta = Cofre.conta();
  if (!conta || !getToken()) return false;
  let adotou = false;
  for (const base of Cofre.DADOS) {
    const marca = `${conta}|${base}`;
    const raw = Cofre.lerSemDono(base);
    if (raw === null || semDonoConferidos.has(marca)) continue;
    let dados = null;
    try {
      dados = JSON.parse(raw);
    } catch (_) {
      /* ilegível: continua guardado */
    }
    const peladaId = (Array.isArray(dados) ? dados.find((item) => item?.peladaId) : dados)?.peladaId;
    if (!peladaId) {
      semDonoConferidos.add(marca);
      console.warn("[armazenamento] Dado sem dono e sem pelada para conferir", base);
      continue;
    }
    try {
      await PeladaAPI.buscar(peladaId);
    } catch (err) {
      if (err.status === 404) semDonoConferidos.add(marca);
      continue;
    }
    if (Cofre.conta() !== conta) return adotou;
    adotou = Cofre.adotarSemDono(base, conta) || adotou;
  }
  return adotou;
}

/** Um nome + goleiro por conta (evita lista duplicada na tela / no backup). */
function deduplicarElencoLocal(jogadores) {
  const mapa = new Map();
  (jogadores || []).forEach((j) => {
    if (!j?.nome) return;
    const nome = String(j.nome).trim();
    if (!nome) return;
    const goleiro = !!j.goleiro;
    const chave = `${nome.toLowerCase()}|${goleiro}`;
    mapa.set(chave, {
      nome,
      estrelas: goleiro ? 0 : Number(j.estrelas) || 3,
      goleiro,
      apto: j.apto !== false,
    });
  });
  return [...mapa.values()];
}

/**
 * Elenco salvo na aba Elenco para começar a pelada. Só leitura: servidor, senão o
 * backup local desta conta. O fluxo da pelada nunca grava o elenco da conta.
 */
async function carregarElencoParaNovaPelada() {
  const backup = lerElencoLocalBackup();
  // Salvamento da aba Elenco ainda não chegou ao servidor: o celular tem a versão mais nova
  if (temElencoPendente() && backup.length) return backup;
  try {
    const lista = mapearElencoServidor(await PeladaAPI.listarElenco());
    if (lista.length) {
      salvarElencoLocalBackup(lista);
      return lista;
    }
  } catch (err) {
    console.warn("[elenco] Falha ao ler elenco da conta; usando o deste celular", err);
  }
  return backup;
}

/** Envia o elenco da conta (substitui o anterior no servidor). Só a aba Elenco chama. */
async function enviarElencoConta(jogadores) {
  const itens = deduplicarElencoLocal(jogadores).map((j) => ({
    nome: j.nome,
    estrelas: j.goleiro ? 0 : Number(j.estrelas) || 3,
    goleiro: !!j.goleiro,
    apto: j.apto !== false,
  }));
  if (!itens.length) return false;
  salvarElencoLocalBackup(itens);
  await PeladaAPI.salvarElenco(itens);
  return true;
}

/* ---------- elenco da conta: envio pendente da aba Elenco ---------- */

const ELENCO_PENDENTE_KEY = "pelada_elenco_pendente";

function chaveNomeElenco(nome, goleiro) {
  return `${String(nome || "").trim().toLowerCase()}|${!!goleiro}`;
}

function marcarElencoPendente() {
  return Cofre.tentar(ELENCO_PENDENTE_KEY, `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
}

function marcaElencoPendente() {
  return Cofre.ler(ELENCO_PENDENTE_KEY);
}

/** Só depois do OK do servidor, e só se ninguém salvou de novo durante o envio. */
function limparElencoPendente(marca) {
  if (marca && marcaElencoPendente() === marca) Cofre.remover(ELENCO_PENDENTE_KEY);
}

function temElencoPendente() {
  return !!marcaElencoPendente();
}

/** Salvar da aba Elenco que não chegou ao servidor: sobe o backup local inteiro. */
let _reenvioElencoPendente = null;
function reenviarElencoPendente() {
  if (!getToken() || !temElencoPendente()) return Promise.resolve(false);
  if (_reenvioElencoPendente) return _reenvioElencoPendente;
  _reenvioElencoPendente = (async () => {
    const conta = Cofre.conta();
    const marca = marcaElencoPendente();
    const backup = lerElencoLocalBackup();
    if (!backup.length) {
      // A pendência continua: só um elenco que chegou ao servidor pode encerrá-la
      console.warn("[elenco] Envio pendente sem backup legível neste celular");
      return false;
    }
    await enviarElencoConta(backup);
    if (Cofre.conta() !== conta) return false;
    limparElencoPendente(marca);
    return true;
  })()
    .catch((err) => {
      console.warn("[elenco] Reenvio do elenco pendente falhou", err);
      return false;
    })
    .finally(() => {
      _reenvioElencoPendente = null;
    });
  return _reenvioElencoPendente;
}

/**
 * No 2º aparelho o LocalJogo vem vazio (cadastro era só local).
 * Hidrata com jogadores do retomar, da pelada ou do elenco da conta.
 */
async function hidratarCadastroAoRetomar(pelada, payload) {
  const local = LocalJogo.obter();
  const mesmoId = local && String(local.peladaId) === String(pelada.id);
  if (mesmoId && (local.jogadores || []).length) return local.jogadores;

  let jogadores = [];
  const doPayload = Array.isArray(payload?.jogadores) ? payload.jogadores : [];
  if (doPayload.length) {
    jogadores = doPayload;
  } else {
    try {
      const daPelada = await PeladaAPI.listarJogadores(pelada.id);
      if (Array.isArray(daPelada) && daPelada.length) jogadores = daPelada;
    } catch (_) {
      /* segue para elenco da conta */
    }
  }
  if (!jogadores.length) {
    jogadores = await carregarElencoParaNovaPelada();
  }

  LocalJogo.iniciarPeladaLocal({
    peladaId: pelada.id,
    nome: pelada.nome || "Pelada Oficial",
    quantidadeTimes: Number(pelada.quantidadeTimes) || 2,
    revisao: pelada.revisao,
    jogadores: (jogadores || []).map((j) => ({
      id: j.id || j.clientId || undefined,
      nome: j.nome,
      estrelas: j.goleiro ? 0 : Number(j.estrelas) || 3,
      goleiro: !!j.goleiro,
      apto: j.apto !== false && j.apto !== "false",
    })),
  });
  return LocalJogo.listarJogadores();
}

function lerApagarPendentes() {
  return Cofre.lerLista(APAGAR_PENDENTE_KEY).map(String);
}

function salvarApagarPendentes(ids) {
  const unicos = [...new Set((ids || []).map(String).filter(Boolean))];
  if (!unicos.length) Cofre.remover(APAGAR_PENDENTE_KEY);
  else Cofre.tentar(APAGAR_PENDENTE_KEY, JSON.stringify(unicos));
}

function limparApagarPendente(peladaId) {
  salvarApagarPendentes(lerApagarPendentes().filter((id) => id !== String(peladaId)));
}

function itemFilaValido(item) {
  return !!item?.payload && typeof item.payload === "object" && !Array.isArray(item.payload);
}

/** Fila de Finalizar da conta. O que não dá para ler vai para a quarentena, nunca para o lixo. */
function lerFilaSyncEncerrar(conta = Cofre.conta()) {
  const raw = Cofre.ler(SYNC_ENCERRAR_KEY, conta);
  if (raw === null) return [];
  let lista = null;
  try {
    const dados = JSON.parse(raw);
    // Formato antigo: um item só, fora de lista
    if (dados && typeof dados === "object") lista = Array.isArray(dados) ? dados : [dados];
  } catch (_) {
    /* ilegível */
  }
  if (!lista) {
    Cofre.quarentenar(SYNC_ENCERRAR_KEY, { ruim: raw, motivo: "corrompido", dono: conta });
    return [];
  }
  const validos = lista.filter(itemFilaValido);
  if (validos.length !== lista.length) {
    Cofre.quarentenar(SYNC_ENCERRAR_KEY, {
      ruim: JSON.stringify(lista.filter((item) => !itemFilaValido(item))),
      motivo: "item-invalido",
      resto: validos.length ? JSON.stringify(validos) : null,
      dono: conta,
    });
  }
  return validos;
}

/** Lança erro se não couber: quem finaliza precisa saber que a súmula não foi guardada. */
function salvarFilaSyncEncerrar(itens, conta = Cofre.conta()) {
  if (!itens.length) {
    Cofre.remover(SYNC_ENCERRAR_KEY, conta);
    return;
  }
  try {
    Cofre.gravar(SYNC_ENCERRAR_KEY, JSON.stringify(itens), { dono: conta, avisarFalha: false });
  } catch (err) {
    // Sem espaço: o payload (que gera a súmula no servidor) vale mais que o resumo local
    console.warn("[sync] Fila de Finalizar sem espaço; guardando sem o resumo local", err);
    Cofre.gravar(SYNC_ENCERRAR_KEY, JSON.stringify(itens.map(({ resumo, ...resto }) => resto)), { dono: conta });
  }
}

function enfileirarSyncEncerrar(item) {
  const fila = lerFilaSyncEncerrar().filter((atual) => {
    if (item.peladaId == null || atual.peladaId == null) return true;
    return String(atual.peladaId) !== String(item.peladaId);
  });
  fila.push({ ...item, uid: novaChaveIdempotencia() });
  salvarFilaSyncEncerrar(fila);
}

function lerSyncEncerrarPendente() {
  return lerFilaSyncEncerrar()[0] || null;
}

/** Itens de versões anteriores não têm uid. */
function mesmoItemDaFila(a, b) {
  if (a.uid || b.uid) return a.uid === b.uid;
  return a.ts === b.ts && String(a.peladaId ?? "") === String(b.peladaId ?? "");
}

/** Pelo item, não pela posição: a fila pode mudar enquanto um envio está no ar. */
function tirarDaFilaEncerrar(item, conta) {
  const fila = lerFilaSyncEncerrar(conta);
  const resto = fila.filter((atual) => !mesmoItemDaFila(atual, item));
  if (resto.length === fila.length) return false;
  salvarFilaSyncEncerrar(resto, conta);
  return true;
}

/** Manda o item para o fim: uma súmula travada não segura as outras. Devolve false se não coube. */
function adiarNaFilaEncerrar(item, conta) {
  const fila = lerFilaSyncEncerrar(conta);
  const atual = fila.find((x) => mesmoItemDaFila(x, item));
  if (!atual) return true;
  try {
    salvarFilaSyncEncerrar([...fila.filter((x) => x !== atual), atual], conta);
    return true;
  } catch (err) {
    console.error("[sync] Sem espaço para reordenar a fila", err);
    return false;
  }
}

function atualizarNaFilaEncerrar(item, mudancas, conta) {
  salvarFilaSyncEncerrar(
    lerFilaSyncEncerrar(conta).map((atual) => (mesmoItemDaFila(atual, item) ? { ...atual, ...mudancas } : atual)),
    conta
  );
}

/** Motivo da quarentena quando a conta respondeu 404: dá para recriar a pelada com a súmula. */
const SUMULA_SEM_PELADA = "sem-pelada";
/** Cabe uma pelada aberta por conta: a súmula que precisa de uma nova espera a vez. */
const SUMULA_NA_ESPERA = "Súmula salva neste celular. Vai para a conta quando a pelada em aberto terminar.";

/** Súmulas guardadas cuja pelada não existe mais na conta: [{ nome, item }]. */
function sumulasSemPelada() {
  return Cofre.listarQuarentena()
    .filter((q) => q.motivo === SUMULA_SEM_PELADA)
    .map((q) => ({ nome: q.nome, item: JSON.parse(q.conteudo)[0] }));
}

/** Item que o servidor nunca aceitaria: sai da fila, mas fica guardado. */
function quarentenarItemDaFila(item, conta, motivo = "sumula-incompleta") {
  const resto = lerFilaSyncEncerrar(conta).filter((atual) => !mesmoItemDaFila(atual, item));
  return Cofre.quarentenar(SYNC_ENCERRAR_KEY, {
    ruim: JSON.stringify([item]),
    motivo,
    resto: resto.length ? JSON.stringify(resto) : null,
    dono: conta,
  });
}

/** IDs que o usuário encerrou neste aparelho — não voltam em "Continuar". */
const ENCERRADAS_LOCAL_KEY = "pelada_ids_encerradas_local";
/** Flag: usuário encerrou e Continuar deve sumir até criar/jogar de novo. */
const OCULTAR_CONTINUAR_KEY = "pelada_ocultar_continuar";

function lerIdsEncerradasLocal() {
  return Cofre.lerLista(ENCERRADAS_LOCAL_KEY).map(String);
}

function marcarPeladaEncerradaLocal(peladaId) {
  if (peladaId == null || peladaId === "") return;
  const id = String(peladaId);
  const ids = lerIdsEncerradasLocal().filter((x) => x !== id);
  ids.push(id);
  Cofre.tentar(ENCERRADAS_LOCAL_KEY, JSON.stringify(ids.slice(-80)));
}

function limparEncerradaLocal(peladaId) {
  if (peladaId == null || peladaId === "") return;
  const id = String(peladaId);
  const atuais = lerIdsEncerradasLocal();
  const ids = atuais.filter((x) => x !== id);
  if (ids.length !== atuais.length) Cofre.tentar(ENCERRADAS_LOCAL_KEY, JSON.stringify(ids));
}

function foiEncerradaNesteAparelho(peladaId) {
  if (peladaId == null || peladaId === "") return false;
  return lerIdsEncerradasLocal().includes(String(peladaId));
}

function marcarOcultarContinuar() {
  Cofre.tentar(OCULTAR_CONTINUAR_KEY, "1");
}

function limparOcultarContinuar() {
  Cofre.remover(OCULTAR_CONTINUAR_KEY);
}

function deveOcultarBoxContinuar() {
  return Cofre.ler(OCULTAR_CONTINUAR_KEY) === "1" || !!lerSyncEncerrarPendente()?.payload;
}

function syncEncerrarPendentePara(peladaId) {
  if (peladaId == null || peladaId === "") return false;
  return lerFilaSyncEncerrar().some(
    (item) => item?.peladaId != null && String(item.peladaId) === String(peladaId)
  );
}

/** Esconde Continuar se já Finalizou neste aparelho (viu súmula). */
function deveOcultarContinuar(peladaId) {
  if (peladaId == null || peladaId === "") return deveOcultarBoxContinuar();
  return peladaJaFinalizadaLocal(peladaId);
}

/**
 * Se Finalizou aqui mas o servidor ainda está EM_ANDAMENTO (sync perdeu o payload),
 * marca ENCERRADA sem apagar partidas (sync pobre + encerrar=true).
 */
async function garantirEncerradaNoServidor(peladaId) {
  if (!getToken() || peladaId == null) return false;
  // Payload vazio só é seguro se o servidor já tem times/rodadas desta pelada
  if (!snapshotConfirmado(peladaId)) {
    console.warn("[sync] Não encerra pelada", peladaId, "com payload vazio: snapshot não confirmado pelo servidor");
    return false;
  }
  try {
    await PeladaAPI.sincronizarCompleta(peladaId, {
      encerrar: true,
      jogadores: [],
      times: [],
      partidas: [],
      observacoes: [],
    });
    return true;
  } catch (err) {
    console.warn("[sync] Falha ao marcar pelada", peladaId, "como encerrada", err);
    return false;
  }
}

/** Sync do jogo que falhou — reenviado quando a rede voltar. */
const SYNC_JOGO_PENDENTE_KEY = "pelada_sync_jogo_pendente";
/** IDs de peladas cujo snapshot (times/rodadas) o servidor já confirmou. */
const SNAPSHOT_CONFIRMADO_KEY = "pelada_snapshot_confirmado_ids";

/** Outro aparelho gravou na conta depois que este a leu: só o usuário sabe qual versão fica. */
function ehConflitoDeRevisao(err) {
  return err?.codigo === "REVISAO_CONFLITO";
}

/** Rede ou servidor fora: tentar de novo resolve, então não é assunto para alerta. */
function falhaPassageira(err) {
  return !!err && (!(err.status >= 400 && err.status < 500) || err.status === 408 || err.status === 429);
}

let reenvioTimer = null;
let esperaReenvio = 0;

/** Depois de uma falha passageira: 20 s, 40 s... até 5 min, até dar certo. */
function agendarReenvio() {
  if (reenvioTimer) return;
  esperaReenvio = Math.min(esperaReenvio ? esperaReenvio * 2 : 20000, 300000);
  reenvioTimer = setTimeout(() => {
    reenvioTimer = null;
    enviarSumulasEmSegundoPlano();
    if (temSyncJogoPendente()) sincronizarJogoAgora().catch(() => {});
  }, esperaReenvio);
}

/** Quem está na Home vê a pelada entrar no histórico assim que ela chega à conta. */
async function enviarSumulasEmSegundoPlano() {
  try {
    if (!(await sincronizarEncerrarPendente()) || telaAtivaId() !== "tela-inicio") return;
    await carregarHistoricoPeladas();
    await atualizarHistoricoHome();
  } catch (err) {
    console.warn("[sync] Súmulas em segundo plano", err);
  }
}

function encerrarReenvio() {
  clearTimeout(reenvioTimer);
  reenvioTimer = null;
  esperaReenvio = 0;
}

/** Vale desde a mudança até a conta confirmar, mesmo se o app fechar no meio. */
function marcarSyncJogoPendente(peladaId, err, conta = Cofre.conta()) {
  if (!conta) return;
  Cofre.tentar(
    SYNC_JOGO_PENDENTE_KEY,
    JSON.stringify({
      peladaId,
      // Só a recusa da conta tem explicação útil; rede e pelada ausente se resolvem no próximo envio
      recusa: err && !falhaPassageira(err) && err.status !== 404 ? err.message : "",
      conflito: ehConflitoDeRevisao(err),
      id: novaChaveIdempotencia(),
    }),
    conta
  );
  atualizarFaixaEnvio();
}

function lerSyncJogoPendente() {
  try {
    return JSON.parse(Cofre.ler(SYNC_JOGO_PENDENTE_KEY) || "null");
  } catch (_) {
    return null;
  }
}

/** `marcaEnviada`: a marca de quando o envio começou; se mudou, há mudança mais nova por enviar. */
function limparSyncJogoPendente(peladaId, marcaEnviada) {
  const atual = lerSyncJogoPendente();
  if (atual && String(atual.peladaId) !== String(peladaId)) return;
  if (atual && marcaEnviada && atual.id !== marcaEnviada.id) return;
  Cofre.remover(SYNC_JOGO_PENDENTE_KEY);
  atualizarFaixaEnvio();
}

function temSyncJogoPendente() {
  return !!Cofre.ler(SYNC_JOGO_PENDENTE_KEY);
}

const TELAS_COM_FAIXA = ["tela-inicio", "tela-times", "tela-partida", "tela-classificacao"];

/** Finalizadas que ainda não estão na conta: as da fila e as que dependem de recriar a pelada. */
function sumulasPorEnviar() {
  return [...lerFilaSyncEncerrar(), ...sumulasSemPelada().map((q) => q.item)];
}

function sumulaPorEnviarDe(peladaId) {
  const id = String(peladaId ?? "");
  return (
    sumulasPorEnviar().find((x) => [x.peladaId, x.peladaIdLocal].some((y) => y !== undefined && String(y ?? "") === id)) ||
    null
  );
}

/** Súmula aberta na tela que ainda não está na conta. */
function sumulaDaTelaNaFila() {
  if (telaAtivaId() !== "tela-fim" || estado.sumulaManual) return null;
  return sumulaPorEnviarDe(estado.peladaId);
}

const quandoEnvia = () =>
  navigator.onLine === false
    ? "Enviaremos para a conta quando a internet voltar."
    : "Enviaremos para a conta em instantes.";

/** Faixa discreta enquanto o jogo aberto, ou a súmula na tela, ainda não foi confirmado pela conta. */
function atualizarFaixaEnvio() {
  const faixa = document.getElementById("faixa-envio");
  if (!faixa) return;
  const sumula = sumulaDaTelaNaFila();
  const marca = lerSyncJogoPendente();
  const local = TELAS_COM_FAIXA.includes(telaAtivaId()) ? jogoLocalAberto() : null;
  const naoCoube = !!local && LocalJogo.temNaoGravado();
  const jogo = !!marca && !!local?.peladaId && String(local.peladaId) === String(marca.peladaId);
  // O envio é trabalho do app: a Home só fala do que depende do usuário
  const conflito = !sumula && jogo && !!marca.conflito;
  const mostrar = !!sumula || naoCoube || (jogo && (conflito || telaAtivaId() !== "tela-inicio"));
  faixa.classList.toggle("oculto", !mostrar);
  // Na súmula, a faixa e o texto de status diriam a mesma coisa
  document.getElementById("status-sync-fim")?.classList.toggle("oculto", !!sumula || !statusFim.estado);
  if (!mostrar) return;
  // Abaixo do "voltar"/título da tela: acima dele, empurraria texto branco para o fundo claro
  const topo = [
    ...document.querySelectorAll(
      ".tela.ativa > .hero-copy, .tela.ativa > .btn-voltar-suave, .tela.ativa > .partida-topo-linha"
    ),
  ].pop();
  if (topo && topo.nextElementSibling !== faixa) topo.after(faixa);

  const enviando = sumula ? !!_envioFilaEncerrar : !!_envioJogo;
  const onde = sumula
    ? "Súmula salva neste celular."
    : naoCoube
      ? "Memória do celular cheia: não feche o app."
      : "Salvo neste celular.";
  const recusa = sumula ? statusFim.estado === "erro" && statusFim.texto : jogo && marca.recusa;
  let texto = `${onde} ${quandoEnvia()}`;
  if (enviando && navigator.onLine !== false) texto = `${onde} Enviando para a conta…`;
  else if (conflito) texto = `${onde} Esta pelada também mudou em outro aparelho.`;
  else if (recusa) texto = sumula ? recusa : `${onde} Falta enviar para a conta: ${recusa}`;
  document.getElementById("txt-faixa-envio").textContent = texto;
  faixa.dataset.estado = naoCoube || conflito || recusa ? "atencao" : enviando ? "enviando" : "pendente";
  document.getElementById("btn-escolher-versao").classList.toggle("oculto", !conflito || enviando);
}

function marcarSnapshotConfirmado(peladaId) {
  if (peladaId == null) return;
  const ids = Cofre.lerLista(SNAPSHOT_CONFIRMADO_KEY).map(String);
  const id = String(peladaId);
  if (ids.includes(id)) return;
  ids.push(id);
  Cofre.tentar(SNAPSHOT_CONFIRMADO_KEY, JSON.stringify(ids.slice(-50)));
}

function snapshotConfirmado(peladaId) {
  return Cofre.lerLista(SNAPSHOT_CONFIRMADO_KEY).map(String).includes(String(peladaId));
}

/**
 * Antes isso chamava POST /encerrar-ativas e matava pelada com times já salvos.
 * Continuar some só na UI (flag local) — nunca encerra jogo válido no servidor.
 */
async function encerrarResiduosAtivosNoServidor() {
  /* no-op de propósito: não encerrar peladas ativas no servidor pela home */
}

/** Último resultado do envio da súmula (a faixa usa o motivo da recusa). */
let statusFim = { estado: null, texto: "" };

function atualizarStatusSyncFim(estadoSync, texto) {
  statusFim = { estado: estadoSync || null, texto: texto || "" };
  const el = document.getElementById("status-sync-fim");
  if (!el) return;
  el.classList.remove("oculto", "ok", "erro", "enviando");
  if (estadoSync === "ok") {
    el.classList.add("ok");
    el.textContent = "Salvo na sua conta.";
  } else if (estadoSync === "enviando") {
    el.classList.add("enviando");
    el.textContent = "Súmula salva neste celular. Enviando para a conta…";
  } else if (estadoSync === "erro") {
    el.classList.add("erro");
    el.textContent = texto || `Súmula salva neste celular. ${quandoEnvia()}`;
  } else {
    el.classList.add("oculto");
    el.textContent = "";
  }
  atualizarFaixaEnvio();
}

/** Apaga no servidor em segundo plano (sem travar a tela). */
async function sincronizarApaguesPendentes() {
  if (!getToken()) return;
  const pendentes = lerApagarPendentes();
  if (!pendentes.length) return;
  for (const id of pendentes) {
    try {
      await PeladaAPI.apagar(id);
      limparApagarPendente(id);
    } catch (err) {
      const msg = String(err?.message || "").toLowerCase();
      // Já não existe no servidor — pode tirar da fila
      if (msg.includes("404") || msg.includes("não encontrada") || msg.includes("nao encontrada")) {
        limparApagarPendente(id);
      }
      // Rede/Render lento: tenta de novo depois
    }
  }
}

/** Abre a súmula deste celular enquanto ela não chega à conta. */
function abrirSumulaPendente(item) {
  estado.peladaId = item.peladaId || null;
  estado.resumoAtual = item.resumo;
  estado.sumulaManual = false;
  document.getElementById("box-atraso-fim")?.classList.add("oculto");
  renderResumoOficial(item.resumo);
  atualizarStatusSyncFim("enviando");
  mostrarTela("tela-fim");
  sincronizarEncerrarPendente().catch(() => {});
}

const CRIAR_PELADA_CHAVE_KEY = "pelada_criar_chave";

/**
 * A chave fica no celular até o servidor responder com a pelada: se a resposta se perder,
 * tocar de novo (mesmo após reabrir o app) devolve a que já foi criada.
 */
async function criarPeladaNaConta(dados) {
  const pedido = JSON.stringify([getUsuario()?.id ?? null, dados.nome, dados.quantidadeTimes]);
  let guardada = null;
  try {
    guardada = JSON.parse(Cofre.ler(CRIAR_PELADA_CHAVE_KEY) || "null");
  } catch (_) {
    /* ilegível: gera outra */
  }
  if (guardada?.pedido !== pedido || !guardada?.chave) {
    guardada = { chave: novaChaveIdempotencia(), pedido };
    Cofre.tentar(CRIAR_PELADA_CHAVE_KEY, JSON.stringify(guardada));
  }
  const pelada = await PeladaAPI.criar(dados, guardada.chave);
  Cofre.remover(CRIAR_PELADA_CHAVE_KEY);
  // Chave de uma tentativa antiga cuja pelada já terminou: agora é outra pelada
  if (pelada.status === "ENCERRADA") return criarPeladaNaConta(dados);
  if (pelada.status === "EM_ANDAMENTO") {
    throw erroHttp("Você já tem uma pelada em andamento. Continue e finalize antes de começar outra.", 409);
  }
  return pelada;
}

/**
 * Apaga o rascunho na conta. Só retorna se o servidor confirmou que ele não está mais aberto;
 * qualquer outra falha lança erro e quem chamou mantém o que está no celular.
 */
async function descartarRascunhoNaConta(peladaId) {
  if (!peladaId) return;
  if (!getToken()) throw new Error("Entre na conta para cancelar esta pelada");
  try {
    await PeladaAPI.descartar(peladaId);
  } catch (err) {
    if (err.status === 404) return;
    if (err.status === 409) {
      const atual = await PeladaAPI.buscar(peladaId).catch(() => null);
      if (atual?.status === "ENCERRADA") return;
    }
    throw err;
  }
}

/** A conta recusou a súmula: devolve o jogo para Continuar, se ainda estiver neste celular. */
function restaurarJogoRecusado(item, conta) {
  if (!jogoLocalEhDoItem(item)) return false;
  tirarDaFilaEncerrar(item, conta);
  limparEncerradaLocal(item.peladaId);
  limparOcultarContinuar();
  syncJogoBloqueadoPosEncerrar = false;
  return true;
}

/** Uma execução da fila por vez (boot, online, Home e Finalizar chamam juntos). */
let _envioFilaEncerrar = null;
function sincronizarEncerrarPendente() {
  if (_envioFilaEncerrar) return _envioFilaEncerrar;
  _envioFilaEncerrar = enviarFilaEncerrar().finally(() => {
    _envioFilaEncerrar = null;
    atualizarFaixaEnvio();
    atualizarBloqueiosDeJogo();
  });
  atualizarFaixaEnvio();
  return _envioFilaEncerrar;
}

/**
 * Criar pelada fecha o rascunho aberto na conta: só pode quando não há nada em aberto, nem aqui
 * nem lá. Na repetição, o rascunho com o nome da súmula é o que a resposta perdida criou.
 */
async function contaLivreParaSumula(item) {
  const livreAqui = () => !jogoLocalAberto() && !emVoo.has("nova-pelada");
  if (!livreAqui()) return false;
  const ativa = await PeladaAPI.ativa();
  const daSumula = !!item.chaveCriacao && ativa?.status === "AGUARDANDO" && ativa.nome === (item.nome || "Minha pelada");
  return (!ativa?.id || daSumula) && livreAqui();
}

/**
 * Súmula finalizada sem pelada na conta (jogo avulso, ou a pelada sumiu de lá): cria uma e põe a
 * súmula na fila. Uma por vez. Devolve false se precisa esperar a pelada em aberto terminar.
 */
async function darPeladaASumula(conta) {
  const perdida = sumulasSemPelada()[0];
  const item = perdida?.item || lerFilaSyncEncerrar(conta).find((x) => !x.peladaId);
  if (!item) return true;
  const guardar = (mudancas) => {
    if (!perdida) atualizarNaFilaEncerrar(item, mudancas, conta);
    else Cofre.gravarChave(perdida.nome, JSON.stringify([{ ...item, ...mudancas }]));
  };
  let peladaId = null;
  if (perdida) {
    // Se a pelada voltou a responder, é só enviar de novo: criar geraria uma segunda
    peladaId = await PeladaAPI.buscar(item.peladaId).then(
      () => item.peladaId,
      (err) => {
        if (err.status === 404) return null;
        throw err;
      }
    );
  }
  if (!peladaId) {
    if (!(await contaLivreParaSumula(item))) return false;
    if (Cofre.conta() !== conta) throw erroContaMudou();
    const chaveCriacao = item.chaveCriacao || novaChaveIdempotencia();
    // Chave gravada antes do pedido: se a resposta se perder, repetir não cria outra
    if (!item.chaveCriacao) guardar({ chaveCriacao });
    const criada = await PeladaAPI.criar(
      { nome: item.nome || "Minha pelada", quantidadeTimes: item.quantidadeTimes || 2, importarElenco: false },
      chaveCriacao
    ).catch((err) => {
      if (err.status === 409) return null;
      throw err;
    });
    if (!criada) return false;
    if (Cofre.conta() !== conta) throw erroContaMudou();
    peladaId = criada.id;
    marcarPeladaEncerradaLocal(peladaId);
  }
  if (perdida) {
    enfileirarSyncEncerrar({ ...item, peladaId, peladaIdLocal: item.peladaIdLocal !== undefined ? item.peladaIdLocal : item.peladaId });
    localStorage.removeItem(perdida.nome);
  } else {
    guardar({ peladaId, peladaIdLocal: item.peladaIdLocal ?? null });
  }
  return true;
}

/** Leva à conta tudo que foi finalizado aqui, sem depender de toque. Devolve se alguma chegou. */
async function enviarFilaEncerrar() {
  const conta = Cofre.conta();
  if (!conta || !getToken() || !sumulasPorEnviar().length) return false;
  let { enviou, seguir } = await enviarItensDaFila(conta);
  const semDestino = () => sumulasPorEnviar().filter((x) => !x.peladaId).length + sumulasSemPelada().length;
  for (let n = seguir ? semDestino() : 0; n > 0; n--) {
    try {
      if (!(await darPeladaASumula(conta))) {
        atualizarStatusSyncFim("erro", SUMULA_NA_ESPERA);
        break;
      }
    } catch (err) {
      console.warn("[sync] Súmula ainda sem pelada na conta", err);
      if (Cofre.conta() !== conta) break;
      const passageira = falhaPassageira(err);
      atualizarStatusSyncFim("erro", passageira ? "" : `Súmula salva neste celular. Falta enviar para a conta: ${err.message}`);
      if (passageira) agendarReenvio();
      break;
    }
    const vez = await enviarItensDaFila(conta);
    enviou = vez.enviou || enviou;
    if (!vez.seguir) break;
  }
  return enviou;
}

/** Envia peladas encerradas que ficaram na fila (rede caiu). Uma não apaga a outra. */
async function enviarItensDaFila(conta) {
  atualizarStatusSyncFim("enviando");
  let enviouAlgum = false;
  let adiados = 0;
  let recusa = null;

  while (lerFilaSyncEncerrar(conta).length > adiados) {
    const item = lerFilaSyncEncerrar(conta)[0];
    try {
      const peladaId = item.peladaId;
      if (!peladaId) {
        if (!adiarNaFilaEncerrar(item, conta)) break;
        adiados += 1;
        continue;
      }

      if (!payloadSyncEncerrarValido(item.payload)) {
        if (restaurarJogoRecusado(item, conta)) continue;
        recusa = "Esta pelada não tem times nem rodadas para enviar à conta.";
        if (!quarentenarItemDaFila(item, conta)) {
          if (!adiarNaFilaEncerrar(item, conta)) break;
          adiados += 1;
        }
        continue;
      }
      // Outra súmula, ou outro jogo, pode estar à vista enquanto esta sobe
      const naTela = telaAtivaId() === "tela-fim" && mesmoItemDaFila(sumulaDaTelaNaFila() || {}, item);
      const resumo = await PeladaAPI.sincronizarCompleta(peladaId, item.payload);
      marcarSnapshotConfirmado(peladaId);
      limparSyncJogoPendente(peladaId);
      // Conta confirmou a súmula: só agora o jogo sai do celular (se não foi finalizado de novo)
      if (tirarDaFilaEncerrar(item, conta) && jogoLocalEhDoItem(item)) LocalJogo.limpar();
      adiados = 0;
      marcarPeladaEncerradaLocal(peladaId);
      marcarOcultarContinuar();
      Cofre.tentarChave("pelada_ultima_id", String(peladaId));

      if (naTela || (telaAtivaId() !== "tela-fim" && !jogoLocalAberto())) estado.peladaId = peladaId;
      estado.peladaAtiva = null;
      await encerrarResiduosAtivosNoServidor().catch(() => {});
      estado.ultimaPelada = {
        id: peladaId,
        nome: resumo?.pelada?.nome || item.nome || "Minha pelada",
        status: "ENCERRADA",
        encerradaEm: resumo?.pelada?.encerradaEm,
      };

      if (naTela && telaAtivaId() === "tela-fim") {
        gravarPontoRetomada();
        estado.resumoAtual = resumo;
        estado.sumulaManual = false;
        renderResumoOficial(resumo);
        const boxAtraso = document.getElementById("box-atraso-fim");
        if (boxAtraso) boxAtraso.classList.remove("oculto");
        await carregarObservacoes(null, "atraso-jogador-fim").catch(() => {});
      }
      enviouAlgum = true;
    } catch (err) {
      console.error("[sync] Falha ao enviar pelada finalizada", item?.peladaId, err);
      // Saiu ou trocou de conta no meio do envio: o item continua na fila de quem finalizou
      if (Cofre.conta() !== conta) return { enviou: enviouAlgum, seguir: false };
      // Rede ou servidor fora: a fila inteira espera
      if (![400, 403, 404, 409, 422].includes(err.status)) {
        atualizarStatusSyncFim("erro");
        agendarReenvio();
        return { enviou: enviouAlgum, seguir: false };
      }
      if (err.status === 404 && quarentenarItemDaFila(item, conta, SUMULA_SEM_PELADA)) continue;
      if (ehConflitoDeRevisao(err) && !item.reconciliada && jogoLocalEhDoItem(item)) {
        try {
          if (await assumirSeContemAConta(item.peladaId, conta)) {
            const payloadNovo = LocalJogo.montarPayloadSync({ encerrar: true });
            atualizarNaFilaEncerrar(item, { payload: payloadNovo, reconciliada: true }, conta);
            continue;
          }
        } catch (falha) {
          console.warn("[sync] Não conferiu a conta", falha);
          if (Cofre.conta() !== conta) return { enviou: enviouAlgum, seguir: false };
          if (falhaPassageira(falha)) {
            atualizarStatusSyncFim("erro");
            agendarReenvio();
            return { enviou: enviouAlgum, seguir: false };
          }
        }
      }
      if (err.status !== 404 && restaurarJogoRecusado(item, conta)) {
        recusa = `A pelada voltou para Continuar. A conta não aceitou a súmula: ${err.message}`;
        if (ehConflitoDeRevisao(err)) {
          marcarSyncJogoPendente(item.peladaId, err, conta);
          recusa = "Esta pelada também mudou em outro aparelho. Na tela inicial, escolha a versão que fica e finalize de novo.";
        }
        toast(recusa);
        continue;
      }
      recusa = `Súmula salva neste celular. Falta enviar para a conta: ${err.message}`;
      if (!adiarNaFilaEncerrar(item, conta)) break;
      adiados += 1;
    }
  }

  if (recusa) {
    atualizarStatusSyncFim("erro", recusa);
    return { enviou: enviouAlgum, seguir: true };
  }
  encerrarReenvio();
  atualizarStatusSyncFim(enviouAlgum ? "ok" : null);
  return { enviou: enviouAlgum, seguir: true };
}

async function abrirSumulaPelada(peladaId) {
  const item = sumulaPorEnviarDe(peladaId);
  if (item?.resumo) return abrirSumulaPendente(item);
  await comLoading(async () => mostrarSumulaDaConta(peladaId, await PeladaAPI.resumo(peladaId)), "Carregando súmula...");
}

async function mostrarSumulaDaConta(peladaId, resumo) {
  estado.peladaId = peladaId;
  estado.resumoAtual = resumo;
  estado.sumulaManual = false;
  const boxAtraso = document.getElementById("box-atraso-fim");
  if (boxAtraso) boxAtraso.classList.remove("oculto");
  atualizarStatusSyncFim(null);
  renderResumoOficial(resumo);
  await carregarObservacoes(null, "atraso-jogador-fim").catch(() => {});
  mostrarTela("tela-fim");
}

async function continuarPeladaPorId(peladaId) {
  const pelada =
    (estado.historicoPeladas || []).find((p) => Number(p.id) === Number(peladaId)) ||
    (estado.peladaAtiva?.id === peladaId ? estado.peladaAtiva : null) ||
    (await PeladaAPI.buscar(peladaId).catch(() => null));

  if (!pelada?.id) {
    toast("Pelada não encontrada");
    return;
  }

  await comLoading(async () => {
    if (pelada.status === "ENCERRADA") {
      if (!podeContinuarPelada(pelada)) {
        throw new Error("Passou das 24 horas — só dá para ver a súmula");
      }
      // Finalizar ainda na fila fecharia a pelada de novo logo depois de reabrir
      if (syncEncerrarPendentePara(pelada.id)) await sincronizarEncerrarPendente();
      if (syncEncerrarPendentePara(pelada.id)) {
        throw new Error("A súmula ainda não chegou à conta. Tente continuar depois do envio.");
      }
      await PeladaAPI.reabrir(pelada.id);
      limparEncerradaLocal(pelada.id);
      limparOcultarContinuar();
      const payload = await PeladaAPI.retomarPorId(pelada.id);
      if (payload?.pelada) {
        await aplicarRetomada(payload);
      } else {
        await retomarPelada({ ...pelada, status: "EM_ANDAMENTO" });
      }
      toast("Pelada retomada — pode seguir com mais partidas");
      return;
    }

    estado.peladaAtiva = pelada;
    const doCelular = String(jogoLocalAberto()?.peladaId) === String(pelada.id);
    if (doCelular && (await abrirJogoDoCelular(pelada.id))) return;
    // Sem resposta não insiste por outras rotas; erro do servidor ainda pode usar as antigas
    const payload = await PeladaAPI.retomarPorId(pelada.id).catch((err) => {
      if (!err.status) throw err;
      return null;
    });
    if (payload?.pelada) {
      await aplicarRetomada(payload);
    } else {
      await retomarPelada(pelada);
    }
  }, "Abrindo pelada...");
}

async function apagarPeladaPorId(peladaId) {
  const pelada = (estado.historicoPeladas || []).find((p) => Number(p.id) === Number(peladaId));
  if (pelada && !peladaPodeApagar(pelada)) {
    toast("Encerre a pelada em andamento antes de apagar");
    return;
  }
  const nome = pelada?.nome || "esta pelada";
  if (
    !confirm(
      `Apagar "${nome}" do servidor?\n\nA súmula, partidas e dados desta pelada saem definitivamente do histórico e do relatório.\n\nNão dá para desfazer.`
    )
  ) {
    return;
  }

  await comLoading(async () => {
    // Se ainda está EM_ANDAMENTO no servidor mas já finalizou aqui, encerra antes de apagar
    if (getToken() && peladaJaFinalizadaLocal(peladaId) && pelada?.status === "EM_ANDAMENTO") {
      await garantirEncerradaNoServidor(peladaId);
    }
    if (getToken()) {
      await PeladaAPI.apagar(peladaId).catch((err) => {
        if (err.status !== 404) throw err;
      });
    }
    limparApagarPendente(peladaId);
    limparEncerradaLocal(peladaId);
    await tirarPeladaDaTela(peladaId);
  }, "Apagando pelada...");

  toast("Pelada apagada do servidor");
}

async function tirarPeladaDaTela(peladaId) {
  estado.historicoPeladas = (estado.historicoPeladas || []).filter(
    (p) => Number(p.id) !== Number(peladaId)
  );
  if (Number(localStorage.getItem(PELADA_KEY)) === Number(peladaId)) {
    localStorage.removeItem(PELADA_KEY);
  }
  const local = LocalJogo.obter();
  if (local?.peladaId && Number(local.peladaId) === Number(peladaId)) {
    LocalJogo.limpar();
  }
  // Apagada a pedido do usuário: a súmula dela não tem mais para onde ir
  const fila = lerFilaSyncEncerrar();
  const semEla = fila.filter((item) => String(item.peladaId ?? "") !== String(peladaId));
  if (semEla.length !== fila.length) salvarFilaSyncEncerrar(semEla);
  sumulasSemPelada()
    .filter(({ item }) => String(item.peladaId ?? "") === String(peladaId))
    .forEach((q) => localStorage.removeItem(q.nome));
  if (Number(localStorage.getItem("pelada_ultima_id")) === Number(peladaId)) {
    const prox = estado.historicoPeladas[0];
    if (prox?.id) Cofre.tentarChave("pelada_ultima_id", String(prox.id));
    else localStorage.removeItem("pelada_ultima_id");
    estado.ultimaPelada = prox || null;
  }
  if (estado.relatorioMensalAtual?.peladas) {
    estado.relatorioMensalAtual = null;
  }

  await atualizarHistoricoHome();
  const listaCompleta = document.getElementById("lista-historico-completo");
  if (listaCompleta && document.getElementById("tela-historico")?.classList.contains("ativa")) {
    renderHistoricoLista(listaCompleta, estado.historicoPeladas, null, { mostrarApagar: true });
  }
}

function desenharSetaHistoricoHome(aberto) {
  const btnToggle = document.getElementById("btn-toggle-peladas-home");
  if (!btnToggle) return;
  const path = btnToggle.querySelector("svg path");
  btnToggle.setAttribute("aria-expanded", aberto ? "true" : "false");
  btnToggle.setAttribute("title", aberto ? "Recolher peladas anteriores" : "Ver peladas anteriores");
  btnToggle.classList.toggle("aberto", !!aberto);
  if (path) {
    path.setAttribute("d", aberto ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6");
  }
}

function aplicarRecolherHistoricoHome(temMais) {
  const listaHome = document.getElementById("lista-historico-home");
  const btnToggle = document.getElementById("btn-toggle-peladas-home");
  if (!listaHome || !btnToggle) return;
  if (temMais) {
    listaHome.classList.add("recolhida");
    btnToggle.classList.remove("oculto");
    desenharSetaHistoricoHome(false);
  } else {
    listaHome.classList.remove("recolhida");
    btnToggle.classList.add("oculto");
    desenharSetaHistoricoHome(false);
  }
}

function configurarTogglePeladasHome() {
  const btnToggle = document.getElementById("btn-toggle-peladas-home");
  const listaHome = document.getElementById("lista-historico-home");
  if (!btnToggle || !listaHome || btnToggle._toggleBound) return;
  btnToggle._toggleBound = true;
  btnToggle.addEventListener("click", () => {
    const aberto = listaHome.classList.toggle("recolhida") === false;
    desenharSetaHistoricoHome(aberto);
  });
}

async function atualizarHistoricoHome() {
  const boxHistorico = document.getElementById("box-historico-recente");
  const listaHome = document.getElementById("lista-historico-home");
  if (!boxHistorico || !listaHome) return;

  // Só tira do histórico a pelada que está no box Continuar.
  // Antes usava PELADA_KEY/LocalJogo e, após Finalizar, a súmula sumia do início
  // (Continuar oculto + ID ainda no localStorage → excluída da lista).
  let idAtiva = null;
  if (estado.peladaAtiva?.id && !deveOcultarContinuar(estado.peladaAtiva.id)) {
    idAtiva = estado.peladaAtiva.id;
  }

  const recentes = peladasParaHistoricoHome(idAtiva);
  if (recentes.length) {
    renderHistoricoLista(listaHome, recentes, 5, { mostrarApagar: true });
    aplicarRecolherHistoricoHome(recentes.length > 1);
    boxHistorico.classList.remove("oculto");
  } else {
    boxHistorico.classList.add("oculto");
    listaHome.innerHTML = "";
    aplicarRecolherHistoricoHome(false);
  }
}

function configurarCliqueHistorico(listaEl) {
  if (!listaEl || listaEl._histBound) return;
  listaEl._histBound = true;
  listaEl.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-hist-acao]");
    if (!btn) return;
    const id = Number(btn.dataset.peladaId);
    const acao = btn.dataset.histAcao;
    try {
      if (acao === "continuar") await continuarPeladaPorId(id);
      else if (acao === "sumula") await abrirSumulaPelada(id);
      else if (acao === "apagar") await apagarPeladaPorId(id);
    } catch (err) {
      toast(err.message);
    }
  });
}

function estrelasTexto(n) {
  const nivel = Number(n) || 0;
  if (nivel <= 0) return "GK";
  return `${nivel}★`;
}

function montarSeletorEstrelas(boxId = "seletor-estrelas", numId = "nivel-num", campo = "estrelasSelecionadas") {
  const box = document.getElementById(boxId);
  if (!box) return;
  if (!Number(estado[campo])) estado[campo] = 5;
  box.innerHTML = "";
  for (let i = 1; i <= 10; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "estrela" + (i <= estado[campo] ? " ativa" : "");
    btn.dataset.estrela = String(i);
    btn.textContent = "★";
    btn.addEventListener("click", () => {
      estado[campo] = i;
      box.querySelectorAll(".estrela").forEach((b) => {
        b.classList.toggle("ativa", Number(b.dataset.estrela) <= i);
      });
      document.getElementById(numId).textContent = `${i} ★`;
    });
    box.appendChild(btn);
  }
  document.getElementById(numId).textContent = `${estado[campo]} ★`;
}

/* ---------- aba Elenco (elenco da conta, sem criar pelada) ---------- */

/** Rascunho em memória: não toca em pelada_jogo_local_v4 (pelada em andamento fica intacta). */
const elencoEdicao = { lista: [], sujo: false, seq: 0 };

function escHtml(texto) {
  return String(texto ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function prepararElencoEdicao(lista) {
  elencoEdicao.seq = 0;
  elencoEdicao.lista = deduplicarElencoLocal(lista).map((j) => ({ ...j, id: `ee-${++elencoEdicao.seq}` }));
  elencoEdicao.sujo = false;
}

function atualizarStatusElenco(tipo, texto) {
  const el = document.getElementById("elenco-status");
  if (!el) return;
  el.className = "status-elenco";
  if (!tipo) {
    el.classList.add("oculto");
    el.textContent = "";
    return;
  }
  const mensagens = {
    sujo: "Alterações não salvas",
    salvando: "Salvando na sua conta…",
    ok: "Elenco salvo na sua conta",
    offline: "Salvo neste celular. Enviaremos para a conta quando a internet voltar.",
    erro: "Salvo neste celular. Falta enviar para a conta: toque em Salvar elenco.",
    semEspaco: "Memória cheia e sem conexão com a conta: o elenco ainda NÃO foi salvo. Mantenha esta tela aberta e tente de novo.",
  };
  el.classList.add(tipo === "semEspaco" ? "erro" : tipo);
  el.textContent = texto || mensagens[tipo] || "";
}

function marcarElencoEdicaoSujo() {
  elencoEdicao.sujo = true;
  atualizarStatusElenco("sujo");
}

function itemElencoEdicaoHtml(j) {
  const nome = escHtml(j.nome);
  return `
      <li class="${j.apto === false ? "inapto" : ""}">
        <span>${nome}</span>
        <span class="meta-acoes">
          <span class="meta">${j.goleiro ? "goleiro" : estrelasTexto(j.estrelas)}</span>
          <button type="button" class="btn-apto ${j.apto === false ? "off" : ""}" data-elenco-apto="${j.id}">
            ${j.apto === false ? "Inapto" : "Apto"}
          </button>
          <button type="button" class="btn-editar" data-elenco-editar="${j.id}" aria-label="Editar ${nome}">Editar</button>
          <button type="button" class="btn-apagar" data-elenco-apagar="${j.id}" aria-label="Apagar ${nome}">Apagar</button>
        </span>
      </li>`;
}

function renderElencoEdicao() {
  const todos = elencoEdicao.lista;
  const linha = todos
    .filter((j) => !j.goleiro)
    .sort((a, b) => (a.estrelas || 0) - (b.estrelas || 0) || a.nome.localeCompare(b.nome));
  const goleiros = todos.filter((j) => j.goleiro).sort((a, b) => a.nome.localeCompare(b.nome));
  const aptos = todos.filter((j) => j.apto !== false).length;
  const contadores = document.getElementById("elenco-contadores");
  if (contadores) {
    contadores.textContent = `${linha.length} jogador(es) · ${goleiros.length} goleiro(s) · ${aptos} apto(s) para o sorteio`;
  }
  document.getElementById("elenco-lista-jogadores").innerHTML = linha.length
    ? linha.map(itemElencoEdicaoHtml).join("")
    : `<li><span>Nenhum jogador ainda</span><span class="meta">adicione acima</span></li>`;
  document.getElementById("elenco-lista-goleiros").innerHTML = goleiros.length
    ? goleiros.map(itemElencoEdicaoHtml).join("")
    : `<li><span>Nenhum goleiro ainda</span><span class="meta">adicione acima</span></li>`;
  document.getElementById("aviso-elenco-pelada")?.classList.toggle("oculto", !jogoLocalAberto());
}

function mapearElencoServidor(resposta) {
  return deduplicarElencoLocal(
    (Array.isArray(resposta) ? resposta : resposta?.jogadores || []).map((j) => ({
      nome: j.nome,
      estrelas: j.estrelas,
      goleiro: !!j.goleiro,
      apto: !(j.apto === false || j.apto === "false"),
    }))
  );
}

/** Servidor é a fonte; recuperar só com elenco vazio; pendente offline → vale o celular. */
async function carregarElencoDaConta() {
  const backup = lerElencoLocalBackup();
  // Sem backup legível, a conta é a única fonte: não mostra elenco vazio
  if (temElencoPendente() && backup.length) {
    reenviarElencoPendente().catch(() => {});
    return backup;
  }
  let lista = mapearElencoServidor(await PeladaAPI.listarElenco());
  if (!lista.length) {
    try {
      lista = mapearElencoServidor(await PeladaAPI.recuperarElenco());
    } catch (err) {
      console.warn("[elenco] Recuperar elenco falhou", err);
    }
  }
  if (!lista.length) return backup;
  salvarElencoLocalBackup(lista);
  return lista;
}

async function abrirTelaElenco() {
  montarSeletorEstrelas("elenco-seletor-estrelas", "elenco-nivel-num", "estrelasElenco");
  // Rascunho não salvo continua na tela (ex.: foi às Configurações e voltou)
  if (!elencoEdicao.sujo) {
    prepararElencoEdicao(lerElencoLocalBackup());
    atualizarStatusElenco(null);
  }
  renderElencoEdicao();
  mostrarTela("tela-elenco");
  if (elencoEdicao.sujo || !getToken()) return;
  try {
    const lista = await carregarElencoDaConta();
    if (!elencoEdicao.sujo && telaAtivaId() === "tela-elenco") {
      prepararElencoEdicao(lista);
      renderElencoEdicao();
    }
  } catch (err) {
    console.warn("[elenco] Falha ao carregar elenco da conta; usando o deste celular", err);
  }
}

function adicionarNoElencoEdicao({ nome, estrelas, goleiro }) {
  const limpo = String(nome || "").trim();
  if (!limpo) {
    toast("Informe o nome");
    return false;
  }
  const chave = chaveNomeElenco(limpo, goleiro);
  if (elencoEdicao.lista.some((j) => chaveNomeElenco(j.nome, j.goleiro) === chave)) {
    toast("Esse nome já está no elenco");
    return false;
  }
  elencoEdicao.lista.push({
    id: `ee-${++elencoEdicao.seq}`,
    nome: limpo,
    estrelas: goleiro ? 0 : Number(estrelas) || 5,
    goleiro: !!goleiro,
    apto: true,
  });
  marcarElencoEdicaoSujo();
  renderElencoEdicao();
  toast(`${goleiro ? "Goleiro" : "Jogador"} adicionado — toque em Salvar elenco`);
  return true;
}

async function acaoListaElenco(e) {
  const alvo = e.target.closest("[data-elenco-apto],[data-elenco-editar],[data-elenco-apagar]");
  if (!alvo) return;
  const id = alvo.dataset.elencoApto || alvo.dataset.elencoEditar || alvo.dataset.elencoApagar;
  const jogador = elencoEdicao.lista.find((j) => j.id === id);
  if (!jogador) return;

  if (alvo.dataset.elencoApto) {
    jogador.apto = jogador.apto === false;
  } else if (alvo.dataset.elencoEditar) {
    const dados = await pedirEdicaoJogador(jogador);
    if (!dados) return;
    const novaChave = chaveNomeElenco(dados.nome, jogador.goleiro);
    const mudouNome = novaChave !== chaveNomeElenco(jogador.nome, jogador.goleiro);
    if (mudouNome && elencoEdicao.lista.some((j) => j !== jogador && chaveNomeElenco(j.nome, j.goleiro) === novaChave)) {
      toast("Já existe alguém com esse nome no elenco");
      return;
    }
    jogador.nome = dados.nome.trim();
    if (!jogador.goleiro && dados.estrelas) jogador.estrelas = Number(dados.estrelas);
  } else {
    if (!confirm(`Tirar ${jogador.nome} do elenco da conta?`)) return;
    elencoEdicao.lista = elencoEdicao.lista.filter((j) => j !== jogador);
  }
  marcarElencoEdicaoSujo();
  renderElencoEdicao();
}

async function salvarElencoEdicao() {
  const btn = document.getElementById("btn-salvar-elenco");
  if (btn?.disabled) return;
  const itens = deduplicarElencoLocal(elencoEdicao.lista);
  if (!itens.length) {
    toast("Adicione pelo menos um jogador antes de salvar");
    return;
  }
  // 1) Celular primeiro: vale mesmo se a rede cair agora
  const noCelular = salvarElencoLocalBackup(itens) && marcarElencoPendente();
  // Sem espaço, o rascunho da tela é a única cópia: continua marcado como não salvo
  if (noCelular) elencoEdicao.sujo = false;

  if (!getToken()) {
    atualizarStatusElenco(noCelular ? "offline" : "semEspaco");
    return;
  }
  const conta = Cofre.conta();
  const marca = marcaElencoPendente();
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Salvando…";
  }
  atualizarStatusElenco("salvando");
  try {
    // 2) Lista completa (inclui inaptos) substitui o elenco da conta
    await enviarElencoConta(itens);
    if (Cofre.conta() !== conta) return;
    limparElencoPendente(marca);
    const mudouDepois = JSON.stringify(deduplicarElencoLocal(elencoEdicao.lista)) !== JSON.stringify(itens);
    if (!mudouDepois) elencoEdicao.sujo = false;
    atualizarStatusElenco(elencoEdicao.sujo ? "sujo" : "ok");
    toast("Elenco salvo na sua conta");
  } catch (err) {
    console.error("[elenco] Falha ao salvar elenco na conta", err);
    // A pendência gravada no passo 1 continua valendo; se a conta mudou, ela é da conta anterior
    if (Cofre.conta() !== conta) return;
    if (!noCelular) {
      atualizarStatusElenco("semEspaco");
      return;
    }
    const semRede = !navigator.onLine || /conex|failed|network/i.test(String(err?.message || ""));
    atualizarStatusElenco(semRede ? "offline" : "erro");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Salvar elenco";
    }
  }
}

/** Sair do Elenco com rascunho: confirma e descarta. */
function podeSairDoElenco() {
  if (!elencoEdicao.sujo) return true;
  if (!confirm("Você tem alterações não salvas no elenco. Sair sem salvar?")) return false;
  elencoEdicao.sujo = false;
  return true;
}

let modalEsperaResolve = null;
let modalAbertoEm = 0;

function abrirModal(titulo, corpoHtml) {
  // Nunca cobre escolha com a bolinha
  loadingCount = 0;
  const overlay = document.getElementById("loading-overlay");
  if (overlay) overlay.classList.add("oculto");

  modalAbertoEm = Date.now();
  document.getElementById("modal-titulo").textContent = titulo;
  document.getElementById("modal-corpo").innerHTML = corpoHtml;
  document.getElementById("modal").classList.remove("oculto");
}

function fecharModal() {
  const modal = document.getElementById("modal");
  modal.classList.add("oculto");
  modal.classList.remove("modal-paywall");
  document.getElementById("modal-corpo").innerHTML = "";
}

/** Fecha modal e resolve a Promise pendente (cancelar = null). */
function cancelarModalPendente() {
  // Ignora o toque que abriu o modal (click-through no fundo)
  if (Date.now() - modalAbertoEm < 400) return;

  if (typeof modalEsperaResolve === "function") {
    const done = modalEsperaResolve;
    modalEsperaResolve = null;
    fecharModal();
    done(null);
    return;
  }
  fecharModal();
}

function escolherOpcao(titulo, opcoes, opts = {}) {
  return new Promise((resolve) => {
    if (!opcoes.length) {
      toast("Nenhuma opção disponível");
      resolve(null);
      return;
    }

    const layout = opts.layout === "grade" ? "grade" : "lista";
    modalEsperaResolve = resolve;
    const html = `
      <div class="opcoes opcoes-${layout}">
        ${opcoes
          .map((o) => {
            const extra = [o.goleiro ? "opcao-goleiro" : "", o.outroTime ? "opcao-outro-time" : ""]
              .filter(Boolean)
              .join(" ");
            return `<button type="button" class="opcao${extra ? ` ${extra}` : ""}" data-id="${o.id}">${o.label}</button>`;
          })
          .join("")}
      </div>
    `;
    abrirModal(titulo, html);

    const corpo = document.getElementById("modal-corpo");
    const onClick = (e) => {
      const btn = e.target.closest(".opcao");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      corpo.removeEventListener("click", onClick);
      modalEsperaResolve = null;
      fecharModal();
      resolve(btn.dataset.id);
    };

    // Evita o mesmo toque do botão "Iniciar" fechar o modal na hora
    setTimeout(() => {
      if (modalEsperaResolve !== resolve) return;
      corpo.addEventListener("click", onClick);
    }, 280);
  });
}

function pedirTexto(titulo, valorInicial = "") {
  return new Promise((resolve) => {
    modalEsperaResolve = resolve;
    abrirModal(
      titulo,
      `<input type="text" id="modal-input" maxlength="40" value="${valorInicial.replace(/"/g, "&quot;")}" />
       <button type="button" class="btn btn-principal" id="modal-ok">Salvar</button>
       <p class="dica-modal">Deixe vazio para usar o jogador com mais estrelas.</p>`
    );
    const input = document.getElementById("modal-input");
    input.focus();
    const ok = () => {
      if (modalEsperaResolve !== resolve) return;
      modalEsperaResolve = null;
      const valor = input.value.trim();
      fecharModal();
      resolve(valor);
    };
    setTimeout(() => {
      if (modalEsperaResolve !== resolve) return;
      document.getElementById("modal-ok")?.addEventListener("click", ok, { once: true });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") ok();
      });
    }, 280);
  });
}

function pedirNumero(titulo, valorInicial = "", dica = "Use vírgula para centavos.") {
  return new Promise((resolve) => {
    modalEsperaResolve = resolve;
    const v = String(valorInicial ?? "").replace(/"/g, "&quot;");
    abrirModal(
      titulo,
      `<input type="text" id="modal-input" inputmode="decimal" value="${v}" />
       <button type="button" class="btn btn-principal" id="modal-ok">Confirmar</button>
       <p class="dica-modal">${dica}</p>`
    );
    const input = document.getElementById("modal-input");
    input.focus();
    input.select();
    const ok = () => {
      if (modalEsperaResolve !== resolve) return;
      modalEsperaResolve = null;
      const n = parseReais(input.value);
      fecharModal();
      resolve(n);
    };
    setTimeout(() => {
      if (modalEsperaResolve !== resolve) return;
      document.getElementById("modal-ok")?.addEventListener("click", ok, { once: true });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") ok();
      });
    }, 280);
  });
}

function parseReais(texto) {
  const bruto = String(texto || "").trim().replace(/[R$\s]/gi, "");
  if (!bruto) return null;
  const normalizado = bruto.includes(",")
    ? bruto.replace(/\./g, "").replace(",", ".")
    : bruto;
  const n = Number(normalizado);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

function formatarReais(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "R$ 0,00";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/* ---------- render ---------- */

function renderListasCadastro(todos) {
  const linha = todos
    .filter((j) => !j.goleiro)
    .sort((a, b) => (a.estrelas || 0) - (b.estrelas || 0) || a.nome.localeCompare(b.nome));
  const goleiros = todos
    .filter((j) => j.goleiro)
    .sort((a, b) => a.nome.localeCompare(b.nome));
  estado.goleiros = goleiros;

  const aptosLinha = linha.filter((j) => j.apto !== false).length;
  const aptosGk = goleiros.filter((j) => j.apto !== false).length;
  const contadores = document.getElementById("contadores-elenco");
  if (contadores) {
    contadores.textContent = `${linha.length} jogador(es) · ${goleiros.length} goleiro(s) · ${aptosLinha + aptosGk} apto(s) para o sorteio`;
  }

  const listaJ = document.getElementById("lista-jogadores");
  const listaG = document.getElementById("lista-goleiros");

  listaJ.innerHTML = linha.length
    ? linha
        .map(
          (j) => `
      <li class="${j.apto === false ? "inapto" : ""}">
        <span>${j.nome}</span>
        <span class="meta-acoes">
          <span class="meta">${estrelasTexto(j.estrelas)}</span>
          <button type="button" class="btn-apto ${j.apto === false ? "off" : ""}" data-apto-id="${j.id}" data-apto="${j.apto !== false}">
            ${j.apto === false ? "Inapto" : "Apto"}
          </button>
          <button type="button" class="btn-editar" data-editar-id="${j.id}" aria-label="Editar ${j.nome}">Editar</button>
          <button type="button" class="btn-apagar" data-apagar-id="${j.id}" aria-label="Apagar ${j.nome}">Apagar</button>
        </span>
      </li>`
        )
        .join("")
    : `<li><span>Nenhum jogador ainda</span><span class="meta">adicione acima</span></li>`;

  listaG.innerHTML = goleiros.length
    ? goleiros
        .map(
          (j) => `
      <li class="${j.apto === false ? "inapto" : ""}">
        <span>${j.nome}</span>
        <span class="meta-acoes">
          <span class="meta">goleiro</span>
          <button type="button" class="btn-apto ${j.apto === false ? "off" : ""}" data-apto-id="${j.id}" data-apto="${j.apto !== false}">
            ${j.apto === false ? "Inapto" : "Apto"}
          </button>
          <button type="button" class="btn-editar" data-editar-id="${j.id}" aria-label="Editar ${j.nome}">Editar</button>
          <button type="button" class="btn-apagar" data-apagar-id="${j.id}" aria-label="Apagar ${j.nome}">Apagar</button>
        </span>
      </li>`
        )
        .join("")
    : `<li><span>Nenhum goleiro ainda</span><span class="meta">adicione acima</span></li>`;
}

async function alternarApto(jogadorId, aptoAtual) {
  LocalJogo.atualizarJogador(jogadorId, { apto: !aptoAtual });
  await carregarCadastro();
  toast(!aptoAtual ? "Marcado como apto" : "Marcado como inapto (fora do sorteio)");
}

async function apagarJogador(jogadorId) {
  const ok = confirm("Tirar esta pessoa da pelada de hoje?");
  if (!ok) return;
  LocalJogo.removerJogador(jogadorId);
  await carregarCadastro();
  toast("Removido desta pelada");
}

function pedirEdicaoJogador(jogador) {
  return new Promise((resolve) => {
    const estrelasIniciais = Number(jogador.estrelas) || 5;
    const blocoEstrelas = jogador.goleiro
      ? `<p class="dica-modal">Goleiro não usa estrelas no sorteio.</p>`
      : `
        <label class="dica-modal">Estrelas (1 a 10)</label>
        <div class="modal-estrelas" id="modal-estrelas" role="group"></div>
        <p class="nivel-num" id="modal-nivel">${estrelasIniciais} ★</p>
      `;

    abrirModal(
      "Editar " + (jogador.goleiro ? "goleiro" : "jogador"),
      `<label>Nome
         <input type="text" id="modal-input" maxlength="80" value="${String(jogador.nome).replace(/"/g, "&quot;")}" />
       </label>
       ${blocoEstrelas}
       <button type="button" class="btn btn-principal" id="modal-ok">Salvar</button>`
    );

    let estrelas = estrelasIniciais;
    if (!jogador.goleiro) {
      const box = document.getElementById("modal-estrelas");
      for (let i = 1; i <= 10; i++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "estrela" + (i <= estrelas ? " ativa" : "");
        btn.dataset.estrela = String(i);
        btn.textContent = "★";
        btn.addEventListener("click", () => {
          estrelas = i;
          box.querySelectorAll(".estrela").forEach((b) => {
            b.classList.toggle("ativa", Number(b.dataset.estrela) <= i);
          });
          document.getElementById("modal-nivel").textContent = `${i} ★`;
        });
        box.appendChild(btn);
      }
    }

    const input = document.getElementById("modal-input");
    input.focus();
    input.select();

    const ok = () => {
      const nome = input.value.trim();
      if (!nome) {
        toast("Informe o nome");
        return;
      }
      fecharModal();
      resolve(jogador.goleiro ? { nome } : { nome, estrelas });
    };

    document.getElementById("modal-ok").addEventListener("click", ok);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") ok();
    });

    const onCancel = () => {
      fecharModal();
      resolve(null);
    };
    document.getElementById("modal-fechar").addEventListener("click", onCancel, { once: true });
    document.getElementById("modal-fundo").addEventListener("click", onCancel, { once: true });
  });
}

async function editarJogador(jogadorId) {
  const todos = LocalJogo.listarJogadores();
  const jogador = todos.find((j) => String(j.id) === String(jogadorId));
  if (!jogador) {
    toast("Jogador não encontrado");
    return;
  }

  const dados = await pedirEdicaoJogador(jogador);
  if (!dados) return;

  LocalJogo.atualizarJogador(jogadorId, dados);
  await carregarCadastro();
  toast("Atualizado");
}

/** Os times gravados no celular não têm o total: soma a linha quando ele faltar. */
function totalEstrelasTime(t) {
  if (Number.isFinite(t.totalEstrelas)) return t.totalEstrelas;
  return (t.jogadores || []).reduce((soma, j) => soma + (j.goleiro ? 0 : Number(j.estrelas) || 0), 0);
}

function renderTimes(times) {
  estado.times = times;
  const comGoleiro = times.filter((t) => t.goleiro).length;
  const semGoleiro = times.length - comGoleiro;
  const grade = document.getElementById("grade-times");
  grade.classList.toggle("cinco-times", (times || []).length >= 5);
  grade.innerHTML = `
    <p class="dica-times">
      Use <strong>Mover</strong> para passar um jogador de time.
      Pode desequilibrar as estrelas à vontade.
      ${semGoleiro > 0 ? ` · ${semGoleiro} time(s) sem goleiro (emprestam na partida).` : " · Todos têm goleiro."}
    </p>
    ${times
      .map((t) => {
        const linha = (t.jogadores || []).filter((j) => !j.goleiro);
        const gk = t.goleiro ? t.goleiro.nome : "sem goleiro — empresta na partida";
        return `
      <article class="time-card" style="border-left-color:${t.cor || "#1B5E20"}" data-time-id="${t.id}">
        <div class="time-topo">
          <h3>${t.nome || "Time"}</h3>
          <button type="button" class="btn-mini" data-acao="renomear" data-time-id="${t.id}">Renomear</button>
        </div>
        <p class="estrelas-total">${totalEstrelasTime(t)}★ linha · ${linha.length} jogadores</p>
        <p class="gk-linha">Goleiro: <strong>${gk}</strong>
          <button type="button" class="btn-mini" data-acao="goleiro" data-time-id="${t.id}">Trocar</button>
        </p>
        <ul class="lista-time-jogadores" data-time-id="${t.id}">
          ${ordenarPorEstrelasAsc(linha)
            .map(
              (j) => `
            <li class="jogador-time-item"
                data-jogador-id="${j.id}"
                data-time-origem="${t.id}">
              <span class="jogador-nome">${j.nome || "Jogador"}</span>
              <span class="meta">${Number(j.estrelas) || 0}★</span>
              <button type="button" class="btn-mini" data-acao="mover" data-jogador-id="${j.id}" data-time-origem="${t.id}">Mover</button>
            </li>`
            )
            .join("")}
        </ul>
      </article>`;
      })
      .join("")}
  `;
}

async function moverJogadorParaTime(jogadorId, timeDestinoId) {
  LocalJogo.moverJogadorLocal(jogadorId, timeDestinoId);
  renderTimes(LocalJogo.listarTimes());
  toast("Jogador movido");
  sincronizarJogoEmBackground();
}

async function escolherTimeParaMover(jogadorId, timeOrigemId) {
  const destinos = estado.times.filter((t) => String(t.id) !== String(timeOrigemId));
  if (!destinos.length) {
    toast("Só há um time");
    return;
  }
  const timeId = await escolherOpcao(
    "Mover para qual time?",
    destinos.map((t) => ({ id: t.id, label: `${t.nome || "Time"} (${totalEstrelasTime(t)}★)` })),
    { layout: "grade" }
  );
  if (!timeId) return;
  await moverJogadorParaTime(jogadorId, timeId);
}

/* ========== Cronômetros da partida — contínuos + persistentes ========== */
const CRONO_SEGUNDOS_PADRAO = 7 * 60;

function cronoEstadoVazio(duracao) {
  const d = duracao > 0 ? duracao : CRONO_SEGUNDOS_PADRAO;
  return { segundosBase: d, inicioMs: null, rodando: false, duracao: d };
}

/** Dois relógios independentes: [0] de baixo, [1] de cima. */
const cronos = [cronoEstadoVazio(CRONO_SEGUNDOS_PADRAO), cronoEstadoVazio(CRONO_SEGUNDOS_PADRAO)];
let cronoRaf = null;
/** Partida à qual o estado em memória está ligado (evita reset a cada gol). */
let cronoPartidaIdLigada = null;
let cronoUltimaPersistencia = 0;
const cartaoTimers = new Map();
let cartaoTimerInterval = null;

function cronoNormalizarMinutos(v) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return 7;
  return Math.min(99, Math.max(1, n));
}

function cronoDuracaoSegundos(idx) {
  const p = typeof ConfigApp !== "undefined" ? ConfigApp.lerPrefs() : null;
  return cronoNormalizarMinutos(p?.crono1Minutos) * 60;
}

function cronoDoisAtivos() {
  return false;
}

function cronoEls(idx) {
  if (idx === 1) {
    return {
      box: document.getElementById("cronometro-partida-2"),
      ring: document.getElementById("crono-ring-fg-2"),
      tempo: document.getElementById("cronometro-tempo-2"),
      btn: document.getElementById("btn-crono-toggle-2"),
    };
  }
  return {
    box: document.getElementById("cronometro-partida"),
    ring: document.getElementById("crono-ring-fg"),
    tempo: document.getElementById("cronometro-tempo"),
    btn: document.getElementById("btn-crono-toggle"),
  };
}

function cronoSegundosAgora(idx) {
  const c = cronos[idx];
  if (!c.rodando || c.inicioMs == null) return c.segundosBase;
  return c.segundosBase - (Date.now() - c.inicioMs) / 1000;
}

function algumCronoRodando() {
  return cronos.some((c) => c.rodando);
}

function formatarCrono(segundosFrac) {
  const negativo = segundosFrac < 0;
  const abs = Math.abs(segundosFrac);
  const total = Math.floor(abs);
  const m = Math.floor(total / 60);
  const s = total % 60;
  const base = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return negativo ? `-${base}` : base;
}

function progressoCrono(segundosFrac, duracao) {
  const d = duracao > 0 ? duracao : CRONO_SEGUNDOS_PADRAO;
  const decorrido = d - segundosFrac;
  return Math.min(1, Math.max(0, decorrido / d));
}

function atualizarAnelCrono(idx, segundosFrac) {
  const { ring, box } = cronoEls(idx);
  if (!ring) return;
  const p = progressoCrono(segundosFrac, cronos[idx].duracao);
  ring.style.width = `${Math.round(p * 1000) / 10}%`;
  if (box) box.classList.toggle("crono-overtime", segundosFrac <= 0);
}

function persistirCronometro(forcar) {
  const partidaId = estado.partidaAtual?.id || cronoPartidaIdLigada;
  if (!partidaId || !LocalJogo.temJogoLocal?.()) return;
  const agora = Date.now();
  if (!forcar && agora - cronoUltimaPersistencia < 800) return;
  cronoUltimaPersistencia = agora;
  try {
    LocalJogo.salvarCronometro({
      partidaId: String(partidaId),
      timers: cronos.map((c) => ({
        segundosBase: c.segundosBase,
        inicioMs: c.rodando ? c.inicioMs : null,
        rodando: !!c.rodando,
        duracao: c.duracao,
      })),
      cartoes: [...cartaoTimers.entries()].map(([id, t]) => ({
        id,
        startMs: t.startMs,
        duracaoMs: t.duracaoMs,
        tipo: t.tipo,
      })),
      segundosBase: cronos[0].segundosBase,
      inicioMs: cronos[0].rodando ? cronos[0].inicioMs : null,
      rodando: !!cronos[0].rodando,
      salvoEm: agora,
    });
  } catch (err) {
    // Falta de espaço já é avisada pelo LocalJogo; aqui chega snapshot danificado ou sessão encerrada
    console.error("[cronometro] Não gravou", err);
    toast(err.message);
  }
}

function atualizarUmCronoNaTela(idx) {
  const { tempo, btn } = cronoEls(idx);
  if (!tempo) return;

  const agora = cronoSegundosAgora(idx);
  const rodando = cronos[idx].rodando;
  tempo.textContent = formatarCrono(agora);
  tempo.classList.toggle("crono-zerado", agora <= 0);
  atualizarAnelCrono(idx, agora);

  if (btn) {
    const play = btn.querySelector(".crono-ico-play");
    const pause = btn.querySelector(".crono-ico-pause");
    if (play && pause) {
      play.classList.toggle("oculto", rodando);
      pause.classList.toggle("oculto", !rodando);
    }
    btn.setAttribute("aria-label", rodando ? "Pausar" : "Iniciar ou retomar");
  }
}

function atualizarCronoNaTela() {
  atualizarUmCronoNaTela(0);
  atualizarUmCronoNaTela(1);
  sincronizarVibracaoCrono();
  if (algumCronoRodando()) persistirCronometro(false);
}

let cronoVibrando = false;
let cronoVibraTimer = null;

function algumCronoEmAcrescimoRodando() {
  const dois = cronoDoisAtivos();
  return cronos.some((c, i) => {
    if (!c.rodando) return false;
    if (i === 1 && !dois) return false;
    return cronoSegundosAgora(i) <= 0;
  });
}

function pulsarVibracaoCrono() {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    navigator.vibrate([800, 180, 800, 180, 800]);
  } catch (_) {
    /* ignore */
  }
}

function iniciarVibracaoCrono() {
  if (cronoVibrando) return;
  cronoVibrando = true;
  pulsarVibracaoCrono();
  cronoVibraTimer = setInterval(pulsarVibracaoCrono, 2800);
}

function pararVibracaoCrono() {
  if (cronoVibraTimer != null) {
    clearInterval(cronoVibraTimer);
    cronoVibraTimer = null;
  }
  cronoVibrando = false;
  try {
    navigator.vibrate?.(0);
  } catch (_) {
    /* ignore */
  }
}

function sincronizarVibracaoCrono() {
  if (document.visibilityState === "hidden") {
    pararVibracaoCrono();
    return;
  }
  if (algumCronoEmAcrescimoRodando()) iniciarVibracaoCrono();
  else pararVibracaoCrono();
}

function pararLoopSeNinguemRodando() {
  if (!algumCronoRodando() && cronoRaf != null) {
    cancelAnimationFrame(cronoRaf);
    cronoRaf = null;
  }
}

function garantirLoopCrono() {
  if (!algumCronoRodando()) return;
  if (cronoRaf != null) cancelAnimationFrame(cronoRaf);
  cronoRaf = requestAnimationFrame(loopCrono);
}

function pausarCrono(idx) {
  const c = cronos[idx];
  if (c.rodando) c.segundosBase = cronoSegundosAgora(idx);
  c.rodando = false;
  c.inicioMs = null;
  pararLoopSeNinguemRodando();
}

function loopCrono() {
  atualizarCronoNaTela();
  if (algumCronoRodando()) {
    cronoRaf = requestAnimationFrame(loopCrono);
  } else {
    cronoRaf = null;
  }
}

function iniciarOuPausarCrono(idx) {
  const i = idx === 1 ? 1 : 0;
  if (cronos[i].rodando) {
    pausarCrono(i);
    atualizarCronoNaTela();
    persistirCronometro(true);
    return;
  }

  cronos[i].inicioMs = Date.now();
  cronos[i].rodando = true;
  atualizarCronoNaTela();
  garantirLoopCrono();
  persistirCronometro(true);
}

function reiniciarCronometro(idx) {
  const i = idx === 1 ? 1 : 0;
  pausarCrono(i);
  const d = cronoDuracaoSegundos(i);
  cronos[i].duracao = d;
  cronos[i].segundosBase = d;
  atualizarCronoNaTela();
  persistirCronometro(true);
}

function reiniciarTodosCronometros() {
  for (let i = 0; i < 2; i++) {
    pausarCrono(i);
    const d = cronoDuracaoSegundos(i);
    cronos[i].duracao = d;
    cronos[i].segundosBase = d;
  }
  atualizarCronoNaTela();
  persistirCronometro(true);
}

function aplicarVisibilidadeCronos() {
  atualizarCronoNaTela();
}

function aplicarDuracoesDasPrefs() {
  for (let i = 0; i < 2; i++) {
    const nova = cronoDuracaoSegundos(i);
    const c = cronos[i];
    const paradoNoInicio = !c.rodando && Math.abs(c.segundosBase - c.duracao) < 0.05;
    c.duracao = nova;
    if (paradoNoInicio) c.segundosBase = nova;
  }
  atualizarCronoNaTela();
  persistirCronometro(true);
}

function restaurarUmCrono(idx, salvo) {
  if (!salvo) {
    const d = cronoDuracaoSegundos(idx);
    cronos[idx] = cronoEstadoVazio(d);
    return;
  }
  let duracao = Number(salvo.duracao);
  if (!Number.isFinite(duracao) || duracao <= 0) duracao = cronoDuracaoSegundos(idx);
  let segundosBase = Number(salvo.segundosBase);
  if (!Number.isFinite(segundosBase)) segundosBase = duracao;
  const estavaRodando = !!salvo.rodando && salvo.inicioMs != null;
  cronos[idx] = {
    segundosBase,
    duracao,
    inicioMs: estavaRodando ? Number(salvo.inicioMs) : null,
    rodando: estavaRodando,
  };
}

/** Liga o cronômetro à partida atual (restaura do celular se existir). */
function sincronizarCronoComPartida(partida) {
  aplicarVisibilidadeCronos();
  if (!partida?.id) return;
  const id = String(partida.id);
  if (cronoPartidaIdLigada === id) return;

  cronoPartidaIdLigada = id;
  const salvo = LocalJogo.lerCronometro?.();
  if (salvo && String(salvo.partidaId) === id) {
    if (Array.isArray(salvo.timers) && salvo.timers.length) {
      restaurarUmCrono(0, salvo.timers[0]);
      restaurarUmCrono(1, salvo.timers[1] || null);
    } else {
      restaurarUmCrono(0, salvo);
      restaurarUmCrono(1, null);
    }
    atualizarCronoNaTela();
    garantirLoopCrono();
    restaurarTimersCartao(salvo.cartoes);
    return;
  }

  reiniciarTodosCronometros();
}

function zerarCronosDaMemoria() {
  for (let i = 0; i < 2; i++) pausarCrono(i);
  const d0 = cronoDuracaoSegundos(0);
  const d1 = cronoDuracaoSegundos(1);
  cronos[0] = cronoEstadoVazio(d0);
  cronos[1] = cronoEstadoVazio(d1);
  cronoPartidaIdLigada = null;
  cartaoTimers.clear();
  pararLoopCartao();
}

function limparCronoDaPartida() {
  zerarCronosDaMemoria();
  try {
    LocalJogo.limparCronometro?.();
  } catch (err) {
    console.error("[cronometro] Não limpou", err);
  }
  atualizarCronoNaTela();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") guardarAntesDeSair();
  else sincronizarVibracaoCrono();
});
window.addEventListener("pagehide", guardarAntesDeSair);
window.addEventListener("beforeunload", guardarAntesDeSair);

function chaveTimerCartao(e) {
  return String(e?.clientLanceId || e?.id || "");
}

function pararLoopCartao() {
  if (cartaoTimerInterval != null) {
    clearInterval(cartaoTimerInterval);
    cartaoTimerInterval = null;
  }
}

function garantirLoopCartao() {
  if (cartaoTimerInterval != null) return;
  cartaoTimerInterval = setInterval(() => {
    atualizarTimersCartaoNaTela();
    if (!cartaoTimers.size) pararLoopCartao();
  }, 200);
}

function iniciarTimerCartao(e) {
  if (e?.tipo !== "CARTAO_AMARELO" && e?.tipo !== "CARTAO_VERMELHO") return;
  const id = chaveTimerCartao(e);
  if (!id || cartaoTimers.has(id)) return;
  const p = typeof ConfigApp !== "undefined" ? ConfigApp.lerPrefs() : {};
  const min = e.tipo === "CARTAO_AMARELO" ? p.cartaoAmareloMinutos : p.cartaoVermelhoMinutos;
  cartaoTimers.set(id, {
    startMs: Date.now(),
    duracaoMs: cronoNormalizarMinutos(min) * 60 * 1000,
    tipo: e.tipo,
  });
  garantirLoopCartao();
  persistirCronometro(true);
}

function estadoTimerCartao(id) {
  const t = cartaoTimers.get(String(id));
  if (!t) return null;
  const rest = t.duracaoMs - (Date.now() - t.startMs);
  if (rest <= -20000) {
    cartaoTimers.delete(String(id));
    return null;
  }
  return { rest, zero: rest <= 0 };
}

function restaurarTimersCartao(lista) {
  cartaoTimers.clear();
  (lista || []).forEach((t) => {
    if (!t?.id || !Number.isFinite(Number(t.startMs)) || !Number.isFinite(Number(t.duracaoMs))) return;
    const rest = Number(t.duracaoMs) - (Date.now() - Number(t.startMs));
    if (rest <= -20000) return;
    cartaoTimers.set(String(t.id), {
      startMs: Number(t.startMs),
      duracaoMs: Number(t.duracaoMs),
      tipo: t.tipo,
    });
  });
  if (cartaoTimers.size) garantirLoopCartao();
}

function atualizarTimersCartaoNaTela() {
  document.querySelectorAll("[data-cartao-timer]").forEach((el) => {
    const st = estadoTimerCartao(el.dataset.cartaoTimer);
    if (!st) {
      el.replaceWith(document.createElement("span"));
      return;
    }
    el.textContent = formatarCrono(Math.max(0, st.rest / 1000));
    el.classList.toggle("cartao-timer-zero", st.zero);
  });
}

function partidaTemTimes(partida) {
  return partida?.id != null && partida.timeA?.id != null && partida.timeB?.id != null;
}

/** Sem os dois times não há placar para mostrar: leva à revisão e destrava "Nova rodada". */
function sairDePartidaIncompleta(partida) {
  console.error("[partida] Partida sem os times", partida);
  estado.partidaAtual = null;
  zerarCronosDaMemoria();
  const salva = LocalJogo.obter()?.partida;
  if (salva && !partidaTemTimes(salva)) LocalJogo.isolarPartidaAberta();
  const local = LocalJogo.obter();
  estado.times = LocalJogo.listarTimes();
  sairModoTabelaAoVivo();
  if (local?.rodadasFinalizadas.length) {
    renderClassificacao(estado.times, "tabela-classificacao");
    carregarPainelCorrecao().catch((err) => console.error("[partida] Painel de correção", err));
    mostrarTela("tela-classificacao");
    toast("A partida aberta estava sem os times. Confira as rodadas e comece a partida de novo.");
  } else if (estado.times.length) {
    renderTimes(estado.times);
    mostrarTela("tela-times");
    toast("A partida aberta estava sem os times. Confira os times e comece a partida de novo.");
  } else {
    mostrarTela("tela-inicio");
    toast("A partida aberta estava incompleta. Toque em Continuar para buscar a pelada na sua conta.");
  }
}

/** Devolve false se a partida não pôde ser mostrada (a tela já foi trocada). */
function renderPartida(partida) {
  if (!partidaTemTimes(partida)) {
    sairDePartidaIncompleta(partida);
    return false;
  }
  estado.partidaAtual = partida;
  LocalJogo.atualizarPartida(partida);
  document.getElementById("nome-time-a").textContent = partida.timeA.nome || "Time A";
  document.getElementById("nome-time-b").textContent = partida.timeB.nome || "Time B";
  document.getElementById("gols-a").textContent = Number(partida.golsTimeA) || 0;
  document.getElementById("gols-b").textContent = Number(partida.golsTimeB) || 0;
  document.getElementById("lado-a").style.color = partida.timeA.cor || "";
  document.getElementById("lado-b").style.color = partida.timeB.cor || "";
  document.getElementById("texto-rodada").textContent = `Rodada ${partida.numeroRodada || ""}`.trim();
  const nRodada = partida.numeroRodada || "";
  const rotuloAnular = document.getElementById("rotulo-anular-rodada");
  if (rotuloAnular) rotuloAnular.textContent = nRodada ? `Anular Rodada ${nRodada}` : "Anular Rodada";
  document.getElementById("btn-cancelar-partida-atual")?.setAttribute(
    "aria-label",
    nRodada ? `Anular rodada ${nRodada}` : "Anular rodada"
  );
  sincronizarCronoComPartida(partida);

  const lista = document.getElementById("lista-eventos");
  if (!partida.eventos || !partida.eventos.length) {
    lista.innerHTML = `<li><span>Sem eventos ainda</span><span class="meta">marque gol ou cartão</span></li>`;
    return true;
  }

  // Limita a lista na tela para não pesar em 15+ rodadas com muitos lances
  const eventos = [...partida.eventos].reverse();
  const MAX_EVT = 30;
  const visiveis = eventos.slice(0, MAX_EVT);
  const omitidos = eventos.length - visiveis.length;

  lista.innerHTML =
    visiveis
      .map((e) => {
        const chave = escHtml(chaveTimerCartao(e));
        const apagar = `<button type="button" class="btn-apagar-evento" data-apagar-evento="${chave}" aria-label="Apagar este lance">×</button>`;
        let texto = "";
        if (e.tipo === "GOL") {
          const ass = e.assistenciaNome ? ` · assist. ${e.assistenciaNome}` : "";
          texto = `Gol de ${e.jogadorNome} (${e.timeNome})${ass}${e.goleiroNome ? ` · GK ${e.goleiroNome}` : ""}`;
        } else if (e.tipo === "GOL_CONTRA") {
          texto = `Gol contra de ${e.jogadorNome} (${e.timeNome})`;
        } else if (e.tipo === "CARTAO_AMARELO" || e.tipo === "CARTAO_VERMELHO") {
          const id = chaveTimerCartao(e);
          const st = estadoTimerCartao(id);
          const timerHtml = st
            ? `<span class="cartao-timer${st.zero ? " cartao-timer-zero" : ""}" data-cartao-timer="${escHtml(id)}">${formatarCrono(Math.max(0, st.rest / 1000))}</span>`
            : `<span class="cartao-timer-slot"></span>`;
          const rotuloCartao = e.tipo === "CARTAO_AMARELO" ? "AMARELO" : "VERMELHO";
          return `<li class="evento-com-timer"><span class="evento-nome">${escHtml(e.jogadorNome || "")}</span>${timerHtml}<span class="meta">${rotuloCartao}</span>${apagar}</li>`;
        } else {
          texto = `Vermelho para ${e.jogadorNome}`;
        }
        return `<li class="evento-linha"><span>${escHtml(texto)}</span><span class="meta">${escHtml(e.tipo.replaceAll("_", " "))}</span>${apagar}</li>`;
      })
      .join("") +
    (omitidos > 0
      ? `<li><span class="meta">+ ${omitidos} evento(s) anteriores</span><span></span></li>`
      : "");
  if (cartaoTimers.size) garantirLoopCartao();
  return true;
}

function atualizarStatusSync() {
  /* status de sync removido da UI — jogo fica limpo */
}

let syncTimerSuave = null;
function agendarSyncSuave() {
  return;
}

function renderClassificacao(times, destinoId) {
  const ordenados = [...times].sort((a, b) => {
    if (b.pontos !== a.pontos) return b.pontos - a.pontos;
    const sgB = b.golsPro - b.golsContra;
    const sgA = a.golsPro - a.golsContra;
    if (sgB !== sgA) return sgB - sgA;
    return b.golsPro - a.golsPro;
  });

  const rows = ordenados.map((t, i) => {
    const jogos = t.vitorias + t.empates + t.derrotas;
    const sg = t.golsPro - t.golsContra;
    const apr = jogos === 0 ? 0 : Math.round(((t.pontos * 100) / (jogos * 3)) * 10) / 10;
    return {
      posicao: i + 1,
      nome: t.nome,
      cor: t.cor,
      pontos: t.pontos,
      jogos,
      vitorias: t.vitorias,
      empates: t.empates,
      derrotas: t.derrotas,
      golsPro: t.golsPro,
      golsContra: t.golsContra,
      saldo: sg,
      aproveitamento: apr,
    };
  });

  document.getElementById(destinoId).innerHTML = `
    <h3 class="lista-titulo" style="margin-top:0">Classificação</h3>
    ${tabelaBrasileirao(rows)}
  `;
}

/* ---------- ações ---------- */

async function carregarCadastro() {
  const todos = LocalJogo.listarJogadores();
  renderListasCadastro(todos);
  return todos;
}

async function sortearTimes() {
  const qtd = Number(LocalJogo.obter()?.quantidadeTimes) || 2;
  if (!exigirQtdTimesPro(qtd)) return;
  if (
    LocalJogo.temTimesOuRodadas() &&
    !LocalJogo.temRodadasOuPartida() &&
    !confirm("Sortear de novo?\n\nOs times atuais serão trocados.")
  ) {
    return;
  }
  LocalJogo.sortearTimesLocal();
  const times = LocalJogo.listarTimes();
  estado.goleiros = LocalJogo.listarGoleiros();
  renderTimes(times);
  mostrarTela("tela-times");
  // Times: só sobem no "Salvar times" (evita sync pesado duplicado e demora)
  const todos = LocalJogo.listarJogadores();
  const inaptos = todos.filter((j) => j.apto === false).length;
  const comGk = times.filter((t) => t.goleiro).length;
  let msg = comGk
    ? `Sorteado! ${comGk} goleiro(s) nos primeiros times`
    : "Times sorteados! Sem goleiros cadastrados";
  if (inaptos) msg += ` · ${inaptos} inapto(s) fora`;
  toast(msg);
}

/** Depois de organizar o sorteio: grava times no servidor para Continuar em qualquer aparelho. */
async function salvarTimesTemporariamente() {
  if (!getToken()) {
    toast("Entre na conta para salvar no servidor");
    return;
  }
  const times = LocalJogo.listarTimes();
  if (!times.length) {
    toast("Sorteie os times antes de salvar");
    return;
  }
  const peladaId = peladaIdDoJogoLocal();
  if (!peladaId) {
    toast("Pelada não encontrada — volte e abra de novo");
    return;
  }

  const btn = document.getElementById("btn-salvar-times");
  if (btn) btn.disabled = true;
  clearTimeout(syncJogoTimer);
  toast("Salvando times…");
  try {
    const { ok, erro } = await executarSyncJogo();
    // Sem rede os times já estão no celular; sem espaço, não estão em lugar nenhum
    const soNoCelular = !ok && falhaPassageira(erro) && !LocalJogo.temNaoGravado();
    if (!ok && !soNoCelular) throw erro || new Error("Nada para salvar — sorteie os times de novo");
    limparOcultarContinuar();
    toast(ok ? "Times salvos! Pode fechar o app" : `Times salvos neste celular. ${quandoEnvia()}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function renomearTime(timeId) {
  const time = estado.times.find((t) => String(t.id) === String(timeId));
  const novo = await pedirTexto("Nome do time", time ? time.nome : "");
  if (novo === null) return;

  LocalJogo.atualizarTimeLocal(timeId, {
    nome: novo,
    usarNomeAutomatico: novo === "",
  });
  const times = LocalJogo.listarTimes();
  renderTimes(times);
  const atualizado = times.find((t) => String(t.id) === String(timeId));
  toast(atualizado?.nomeManual ? "Nome atualizado" : "Nome automático (mais estrelas)");
  sincronizarJogoEmBackground();
}

async function trocarGoleiroTime(timeId) {
  const goleiros = LocalJogo.listarGoleiros();
  if (!goleiros.length) {
    toast("Cadastre goleiros antes");
    return;
  }

  const opcoes = goleiros.map((g) => ({
    id: g.id,
    label: g.timeId ? `${g.nome} (time ${String(g.timeId) === String(timeId) ? "deste" : "outro"})` : `${g.nome} (livre)`,
  }));

  const goleiroId = await escolherOpcao("Goleiro deste time", opcoes);
  if (!goleiroId) return;

  LocalJogo.atualizarTimeLocal(timeId, { goleiroId });
  const times = LocalJogo.listarTimes();
  renderTimes(times);
  toast("Goleiro definido (pode ser emprestado)");
  sincronizarJogoEmBackground();
}

async function iniciarPartidaComEscolha() {
  // Garante que nenhum spinner atrapalha a escolha
  loadingCount = 0;
  document.getElementById("loading-overlay")?.classList.add("oculto");

  let times = estado.times.length ? estado.times : [];
  if (times.length < 2) {
    times = LocalJogo.listarTimes();
  }
  estado.times = times;

  if (!times || times.length < 2) {
    toast("Precisa de pelo menos 2 times");
    return;
  }

  // Sempre pergunta Time A e Time B
  const timeAId = await escolherOpcao(
    "Quem joga? Time A",
    times.map((t) => ({ id: t.id, label: t.nome })),
    { layout: "grade" }
  );
  if (!timeAId) return;

  const restantes = times.filter((t) => String(t.id) !== String(timeAId));
  const timeBId = await escolherOpcao(
    "Quem joga? Time B",
    restantes.map((t) => ({ id: t.id, label: t.nome })),
    { layout: "grade" }
  );
  if (!timeBId) return;

  const partida = LocalJogo.iniciarPartidaLocal(timeAId, timeBId);
  // Nova rodada: força 07:00 (não restaura cronômetro antigo)
  cronoPartidaIdLigada = null;
  try {
    LocalJogo.limparCronometro?.();
  } catch (_) {
    /* ignore */
  }
  if (!renderPartida(partida)) return;
  mostrarTela("tela-partida");
  reiniciarTodosCronometros();
  cronoPartidaIdLigada = String(partida.id);
  persistirCronometro(true);
}

function ordenarPorEstrelasAsc(jogadores) {
  return [...(jogadores || [])].sort((a, b) => {
    const ea = Number(a.estrelas) || 0;
    const eb = Number(b.estrelas) || 0;
    if (ea !== eb) return ea - eb;
    return String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR");
  });
}

function mapaAptoLocal() {
  const m = new Map();
  (LocalJogo.listarJogadores() || []).forEach((j) => {
    m.set(String(j.id), j.apto !== false);
  });
  return m;
}

function estaAptoLance(j, mapaApto) {
  if (!j || j.id == null) return false;
  if (j.apto === false) return false;
  const id = String(j.id);
  if (mapaApto && mapaApto.has(id)) return mapaApto.get(id);
  return true;
}

function todosJogadoresAptosDaPelada() {
  const mapaApto = mapaAptoLocal();
  const mapa = new Map();
  (LocalJogo.listarJogadores() || []).forEach((j) => {
    if (!estaAptoLance(j, mapaApto)) return;
    mapa.set(String(j.id), { ...j });
  });
  (estado.times || []).forEach((t) => {
    (t.jogadores || []).forEach((j) => {
      if (!estaAptoLance(j, mapaApto)) return;
      const id = String(j.id);
      const atual = mapa.get(id) || { ...j };
      atual.timeId = atual.timeId || t.id;
      mapa.set(id, atual);
    });
    if (t.goleiro && estaAptoLance(t.goleiro, mapaApto)) {
      const id = String(t.goleiro.id);
      const atual = mapa.get(id) || { ...t.goleiro, goleiro: true };
      atual.goleiro = true;
      atual.timeId = atual.timeId || t.id;
      mapa.set(id, atual);
    }
  });
  return [...mapa.values()];
}

/** Todos os goleiros da pelada (emprestados entre times entram na lista de lances). */
function todosGoleirosDaPelada(partida) {
  const mapa = new Map();
  const adicionar = (lista) => {
    (lista || []).forEach((g) => {
      if (g?.id == null) return;
      const id = String(g.id);
      if (!mapa.has(id)) mapa.set(id, { ...g, goleiro: true });
    });
  };
  adicionar(partida?.goleirosPelada);
  try {
    adicionar(LocalJogo.listarGoleiros?.());
  } catch (_) {
    /* ignore */
  }
  return [...mapa.values()];
}

function nomeTimePorId(timeId) {
  if (timeId == null) return null;
  const t = (estado.times || []).find((x) => String(x.id) === String(timeId));
  return t?.nome || null;
}

function rotuloGoleiroLance(g, timeIdSelecionado) {
  const nomeTime = nomeTimePorId(g.timeId);
  const doTimeEscolhido = timeIdSelecionado != null && String(g.timeId) === String(timeIdSelecionado);
  if (doTimeEscolhido || !nomeTime) return `${g.nome} (goleiro)`;
  return `${g.nome} (goleiro · ${nomeTime})`;
}

/** Linha e goleiro do time escolhido (só aptos). Banco/reserva entra em “Outro time”. */
function elencoDoTimeParaLance(partida, timeId) {
  const mapaApto = mapaAptoLocal();
  const linha =
    (String(timeId) === String(partida.timeA.id)
      ? partida.jogadoresTimeA || partida.timeA.jogadores
      : partida.jogadoresTimeB || partida.timeB.jogadores) || [];
  const linhaSemGk = linha
    .filter((j) => !j.goleiro && estaAptoLance(j, mapaApto))
    .map((j) => ({ ...j, goleiro: false, timeId: j.timeId || timeId }));
  const idsLinha = new Set(linhaSemGk.map((j) => String(j.id)));
  const gksDoTime = todosGoleirosDaPelada(partida).filter(
    (g) => estaAptoLance(g, mapaApto) && String(g.timeId) === String(timeId) && !idsLinha.has(String(g.id))
  );
  const doLocal = todosJogadoresAptosDaPelada().filter(
    (j) => String(j.timeId) === String(timeId) && !idsLinha.has(String(j.id)) && !gksDoTime.some((g) => String(g.id) === String(j.id))
  );
  const gksLocal = doLocal.filter((j) => j.goleiro);
  const linhaLocal = doLocal.filter((j) => !j.goleiro);
  return [...gksDoTime, ...gksLocal, ...ordenarPorEstrelasAsc([...linhaSemGk, ...linhaLocal])];
}

function opcoesJogadoresLance(jogadores, timeId) {
  return jogadores.map((j) => ({
    id: j.id,
    label: j.goleiro
      ? rotuloGoleiroLance(j, timeId)
      : `${j.nome} · ${Number(j.estrelas) || 0}★`,
    goleiro: !!j.goleiro,
  }));
}

const ID_OUTRO_TIME = "__outro_time__";

async function escolherJogadorDoLance(titulo, partida, timeId, { excluirId, soLinha, incluirSem } = {}) {
  const filtrar = (lista) =>
    (lista || []).filter((j) => {
      if (excluirId != null && String(j.id) === String(excluirId)) return false;
      if (soLinha && j.goleiro) return false;
      return true;
    });

  const doTime = filtrar(elencoDoTimeParaLance(partida, timeId));
  const todos = filtrar(todosJogadoresAptosDaPelada()).sort((a, b) =>
    String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR")
  );

  const montarOpcoes = (lista, mostrarTime, comOutro, comSem = false) => {
    const ops = [];
    if (comSem) ops.push({ id: "__sem__", label: "Sem assistência" });
    lista.forEach((j) => {
      let label;
      if (mostrarTime) {
        const nt = nomeTimePorId(j.timeId);
        label = j.goleiro
          ? `${j.nome} (goleiro)${nt ? ` · ${nt}` : ""}`
          : `${j.nome}${nt ? ` · ${nt}` : ""} · ${Number(j.estrelas) || 0}★`;
      } else {
        label = j.goleiro
          ? rotuloGoleiroLance(j, timeId)
          : `${j.nome} · ${Number(j.estrelas) || 0}★`;
      }
      ops.push({ id: j.id, label, goleiro: !!j.goleiro });
    });
    if (comOutro) ops.push({ id: ID_OUTRO_TIME, label: "Outro jogador", outroTime: true });
    return ops;
  };

  if (!doTime.length && !todos.length && !incluirSem) {
    toast("Nenhum jogador apto");
    return null;
  }

  if (!doTime.length) {
    return escolherOpcao(titulo, montarOpcoes(todos, true, false, incluirSem));
  }

  const escolha = await escolherOpcao(titulo, montarOpcoes(doTime, false, true, incluirSem));
  if (escolha === ID_OUTRO_TIME) {
    return escolherOpcao("Outro jogador — quem?", montarOpcoes(todos, true, false, false));
  }
  return escolha;
}

/** Só filtra a lista da UI — não altera jogadores salvos. */
function goleirosAptosParaSofrerGol(partida) {
  const goleiros = todosGoleirosDaPelada(partida);
  if (!goleiros.length) return [];
  const aptoPorId = new Map(
    (LocalJogo.listarJogadores() || [])
      .filter((j) => j.goleiro)
      .map((j) => [String(j.id), j.apto !== false])
  );
  return goleiros.filter((g) => {
    const id = String(g.id);
    if (!aptoPorId.has(id)) return true;
    return aptoPorId.get(id);
  });
}

async function registrarEventoAoVivo(tipo) {
  const partida = estado.partidaAtual;
  if (!partida) return;

  if (
    (tipo === "CARTAO_AMARELO" || tipo === "CARTAO_VERMELHO") &&
    typeof PlanoApp !== "undefined" &&
    !PlanoApp.exigirPro("Cartão amarelo e vermelho fazem parte do Pelada Oficial Pro. Faça o upgrade para liberar.")
  ) {
    return;
  }

  let timeId;
  let jogadorId;
  let goleiroId = null;
  let goleiroNome = null;
  let assistenciaId = null;
  let assistenciaNome = null;
  let jogadoresDoTime = [];

  if (tipo === "GOL_CONTRA") {
    timeId = await escolherOpcao(
      "Time que sofreu o gol contra?",
      [
        { id: partida.timeA.id, label: partida.timeA.nome },
        { id: partida.timeB.id, label: partida.timeB.nome },
      ],
      { layout: "grade" }
    );
    if (!timeId) return;

    jogadoresDoTime = todosJogadoresAptosDaPelada();
    jogadorId = await escolherJogadorDoLance("Quem fez o gol contra?", partida, timeId);
    if (!jogadorId) return;

    // Goleiro do time que sofreu (mesmo time do autor do gol contra)
    const goleiros = goleirosAptosParaSofrerGol(partida);
    if (goleiros.length) {
      const ordenados = [...goleiros].sort((a, b) => {
        const aDoTime = String(a.timeId) === String(timeId) ? 0 : 1;
        const bDoTime = String(b.timeId) === String(timeId) ? 0 : 1;
        return aDoTime - bDoTime;
      });
      goleiroId = await escolherOpcao(
        "Goleiro que sofreu?",
        ordenados.map((g) => ({
          id: g.id,
          label: rotuloGoleiroLance(g, timeId),
          goleiro: true,
        }))
      );
      if (!goleiroId) return;
      goleiroNome = (ordenados.find((g) => String(g.id) === String(goleiroId)) || {}).nome;
    }
  } else {
    timeId = await escolherOpcao(
      "Qual time?",
      [
        { id: partida.timeA.id, label: partida.timeA.nome },
        { id: partida.timeB.id, label: partida.timeB.nome },
      ],
      { layout: "grade" }
    );
    if (!timeId) return;

    jogadoresDoTime = todosJogadoresAptosDaPelada();
    jogadorId = await escolherJogadorDoLance(
      tipo === "GOL" ? "Quem fez o gol?" : "Qual jogador?",
      partida,
      timeId
    );
    if (!jogadorId) return;

    if (tipo === "GOL") {
      // Inclui goleiros do time (e “Outro jogador”) — lançamento/saída do GK também conta
      const assistEscolhida = await escolherJogadorDoLance("Quem deu a assistência?", partida, timeId, {
        excluirId: jogadorId,
        incluirSem: true,
      });
      if (!assistEscolhida) return;
      if (String(assistEscolhida) !== "__sem__") {
        assistenciaId = assistEscolhida;
        assistenciaNome =
          (jogadoresDoTime.find((j) => String(j.id) === String(assistenciaId)) || {}).nome ||
          (elencoDoTimeParaLance(partida, timeId).find((j) => String(j.id) === String(assistenciaId)) || {})
            .nome ||
          null;
      }

      const timeDefensorId =
        String(timeId) === String(partida.timeA.id) ? partida.timeB.id : partida.timeA.id;
      const goleiros = goleirosAptosParaSofrerGol(partida);

      if (goleiros.length) {
        const ordenados = [...goleiros].sort((a, b) => {
          const aDoTime = String(a.timeId) === String(timeDefensorId) ? 0 : 1;
          const bDoTime = String(b.timeId) === String(timeDefensorId) ? 0 : 1;
          return aDoTime - bDoTime;
        });

        goleiroId = await escolherOpcao(
          "Goleiro que sofreu?",
          ordenados.map((g) => ({
            id: g.id,
            label: rotuloGoleiroLance(g, timeDefensorId),
            goleiro: true,
          }))
        );
        if (!goleiroId) return;
        goleiroNome = (ordenados.find((g) => String(g.id) === String(goleiroId)) || {}).nome;
      }
    }
  }

  const contexto = {
    tipo,
    timeId,
    jogadorId,
    goleiroId,
    goleiroNome,
    assistenciaId,
    assistenciaNome,
    jogadoresDoTime,
  };

  // Jogo no celular: placar na hora — sync só ao encerrar a pelada
  const clientLanceId = LocalJogo.novoClientLanceId();
  aplicarLanceLocal(partida.id, { ...contexto, clientLanceId });
  toast(tipo === "GOL" ? "Gol!" : tipo === "GOL_CONTRA" ? "Gol contra!" : "Cartão registrado");

  const jogadorNome =
    (jogadoresDoTime.find((j) => String(j.id) === String(jogadorId)) || {}).nome ||
    (elencoDoTimeParaLance(partida, timeId).find((j) => String(j.id) === String(jogadorId)) || {}).nome ||
    "";
  const timeNome =
    String(timeId) === String(partida.timeA.id) ? partida.timeA.nome : partida.timeB.nome;
  // Placar que aumentou: no gol é o timeId; no gol contra é o adversário do timeId (quem sofreu)
  const ehTimeA = String(timeId) === String(partida.timeA.id);
  const ladoGol =
    tipo === "GOL" ? (ehTimeA ? "A" : "B") : tipo === "GOL_CONTRA" ? (ehTimeA ? "B" : "A") : null;
  if (typeof Celebracao !== "undefined") {
    Celebracao.disparar({ tipo, jogadorNome, timeNome, ladoGol });
  }
}

function aplicarLanceLocal(partidaId, contexto) {
  const base = estado.partidaAtual;
  if (!base || String(base.id) !== String(partidaId)) return;

  const jogador = (contexto.jogadoresDoTime || []).find((j) => String(j.id) === String(contexto.jogadorId))
    || { id: contexto.jogadorId, nome: "Jogador" };
  const time = contexto.timeId && String(contexto.timeId) === String(base.timeA.id) ? base.timeA : base.timeB;
  const goleiro = todosGoleirosDaPelada(base).find((g) => String(g.id) === String(contexto.goleiroId)) || null;
  const assistencia = (contexto.jogadoresDoTime || []).find((j) => String(j.id) === String(contexto.assistenciaId))
    || (contexto.assistenciaId
      ? { id: contexto.assistenciaId, nome: contexto.assistenciaNome || "Assistência" }
      : null);
  const timeNome =
    String(contexto.timeId) === String(base.timeA.id) ? base.timeA.nome : base.timeB.nome;

  // Já existe este lance local? não soma de novo
  if (
    contexto.clientLanceId &&
    (base.eventos || []).some((e) => e.clientLanceId === contexto.clientLanceId)
  ) {
    return;
  }

  const atualizada = {
    ...base,
    golsTimeA: base.golsTimeA,
    golsTimeB: base.golsTimeB,
    eventos: [...(base.eventos || [])],
  };

  if (contexto.tipo === "GOL") {
    if (String(contexto.timeId) === String(base.timeA.id)) atualizada.golsTimeA += 1;
    else atualizada.golsTimeB += 1;
  } else if (contexto.tipo === "GOL_CONTRA") {
    if (String(contexto.timeId) === String(base.timeA.id)) atualizada.golsTimeB += 1;
    else atualizada.golsTimeA += 1;
  }

  atualizada.eventos.push({
    id: contexto.clientLanceId || `local-${Date.now()}`,
    clientLanceId: contexto.clientLanceId || null,
    _local: true,
    tipo: contexto.tipo,
    jogador,
    time,
    goleiro,
    assistencia,
    timeId: contexto.timeId,
    timeNome,
    jogadorId: contexto.jogadorId,
    jogadorNome: jogador.nome || "Jogador",
    goleiroId: contexto.goleiroId || null,
    goleiroNome: contexto.goleiroNome || null,
    assistenciaId: contexto.assistenciaId || null,
    assistenciaNome: contexto.assistenciaNome || null,
  });
  iniciarTimerCartao(atualizada.eventos[atualizada.eventos.length - 1]);

  // Só no celular — sync só ao finalizar rodada / encerrar
  renderPartida(atualizada);
}

/** Envio do jogo no ar e o próximo, que já está esperando por ele. */
let _envioJogo = null;
let _proximoEnvioJogo = null;
let syncJogoTimer = null;
/** Após tocar Finalizar: bloqueia sync "durante o jogo" (senão reabre ENCERRADA). */
let syncJogoBloqueadoPosEncerrar = false;

function peladaIdDoJogoLocal() {
  const local = LocalJogo.obter();
  // O snapshot é desta pelada; estado.peladaId pode ser a de uma súmula aberta no histórico
  return local?.peladaId || estado.peladaId || Number(localStorage.getItem(PELADA_KEY)) || null;
}

function payloadSyncDuranteJogo() {
  const payload = LocalJogo.montarPayloadSync({ encerrar: false });
  // Sem times e sem rodadas: não manda — sync vazio apagava súmula no servidor
  if (!(payload.partidas || []).length && !(payload.times || []).length) return null;
  if (!(payload.jogadores || []).length) return null;
  return payload;
}

function payloadSyncEncerrarValido(payload) {
  if (!payload) return false;
  if (!(payload.jogadores || []).length) return false;
  if (!(payload.times || []).length && !(payload.partidas || []).length) return false;
  return true;
}

function cancelarSyncDuranteJogo() {
  clearTimeout(syncJogoTimer);
  syncJogoTimer = null;
  syncJogoBloqueadoPosEncerrar = true;
}

/**
 * Backup no servidor: 1 envio por vez. Quem chega no meio espera e recebe o resultado do
 * próximo, que leva o snapshot mais novo. Nunca rejeita: devolve { ok, erro }.
 */
function executarSyncJogo() {
  if (!_envioJogo) return iniciarEnvioJogo();
  _proximoEnvioJogo ||= _envioJogo.then(() => {
    _proximoEnvioJogo = null;
    return iniciarEnvioJogo();
  });
  return _proximoEnvioJogo;
}

function iniciarEnvioJogo() {
  _envioJogo = enviarJogo().finally(() => {
    _envioJogo = null;
    atualizarFaixaEnvio();
  });
  atualizarFaixaEnvio();
  return _envioJogo;
}

/**
 * A conta recusou por revisão. Se tudo que está nela também está aqui, este celular pode seguir sem
 * perguntar; com qualquer diferença devolve false. Se ela mudar de novo até o envio, recusa outra vez.
 */
async function assumirSeContemAConta(peladaId, conta) {
  const pelada = await PeladaAPI.buscar(peladaId);
  const [times, jogadores, observacoes, resumos] = await Promise.all([
    PeladaAPI.listarTimes(peladaId),
    PeladaAPI.listarJogadores(peladaId),
    PeladaAPI.listarObservacoes(peladaId),
    PeladaAPI.listarPartidas(peladaId),
  ]);
  const partidas = await buscarRodadasCompletas(resumos);
  if (Cofre.conta() !== conta || String(LocalJogo.obter()?.peladaId) !== String(peladaId)) return false;
  if (!pelada?.revisao || !LocalJogo.contemTudoDe({ times, jogadores, observacoes, partidas })) return false;
  LocalJogo.assumirSobreConta(pelada.revisao, resumos.map((p) => p.id));
  return true;
}

/** Chave da pelada que substitui a que sumiu da conta: { peladaId (a antiga), chave }. */
const RELIGAR_KEY = "pelada_religar_chave";

/**
 * O jogo aberto aqui não existe mais na conta: cria outra pelada para ele e segue o jogo, sem
 * parar a partida. Devolve false se não havia o que religar.
 */
async function religarPeladaNaConta(idAntigo, conta) {
  const aindaVale = () => Cofre.conta() === conta && String(jogoLocalAberto()?.peladaId) === String(idAntigo);
  if (!aindaVale()) return false;
  try {
    await PeladaAPI.buscar(idAntigo);
    return false;
  } catch (err) {
    if (err.status !== 404) throw err;
  }
  let guardada = null;
  try {
    guardada = JSON.parse(Cofre.ler(RELIGAR_KEY) || "null");
  } catch (_) {
    /* ilegível: gera outra */
  }
  const repetindo = String(guardada?.peladaId) === String(idAntigo) && !!guardada.chave;
  const ativa = await PeladaAPI.ativa();
  // Criar fecharia o rascunho aberto na conta. Na repetição, o aberto é o que a resposta perdida criou
  if (ativa?.id && !repetindo) {
    throw erroHttp("Há outra pelada aberta na sua conta. Finalize ou cancele a outra primeiro.", 409);
  }
  if (!aindaVale()) return false;
  const chave = repetindo ? guardada.chave : novaChaveIdempotencia();
  // Chave gravada antes do pedido: se a resposta se perder, repetir não cria outra
  if (!repetindo && !Cofre.tentar(RELIGAR_KEY, JSON.stringify({ peladaId: idAntigo, chave }), conta)) return false;
  const local = LocalJogo.obter();
  const criada = await PeladaAPI.criar(
    { nome: local.nome || "Minha pelada", quantidadeTimes: local.quantidadeTimes || 2, importarElenco: false },
    chave
  );
  Cofre.remover(RELIGAR_KEY, conta);
  if (criada.status === "ENCERRADA" || !aindaVale()) return false;
  LocalJogo.religarPelada(criada);
  if (String(estado.peladaId) === String(idAntigo)) fixarPeladaAberta(criada.id);
  estado.peladaAtiva = criada;
  limparSyncJogoPendente(idAntigo);
  console.info("[sync] Pelada", idAntigo, "não existe mais na conta; o jogo segue na", criada.id);
  return true;
}

/** Recusa que dá para resolver sem o usuário: pelada ausente (404) ou conflito sem perda (409). */
async function reconciliarComAConta(peladaId, erro, conta) {
  if (erro.status === 404) return religarPeladaNaConta(peladaId, conta);
  if (ehConflitoDeRevisao(erro)) return assumirSeContemAConta(peladaId, conta);
  return false;
}

/** Único caminho do jogo aberto até a conta (rodada, Salvar times, segundo plano e ao fechar). */
async function enviarJogo({ aoSair = false, reconciliado = false } = {}) {
  if (syncJogoBloqueadoPosEncerrar || !getToken()) return { ok: false };
  const peladaId = peladaIdDoJogoLocal();
  if (!peladaId || !LocalJogo.temJogoLocal() || peladaJaFinalizadaLocal(peladaId)) return { ok: false };
  const conta = Cofre.conta();
  try {
    if (!LocalJogo.temMudancaParaEnviar()) {
      limparSyncJogoPendente(peladaId);
      return { ok: true };
    }
    const payload = payloadSyncDuranteJogo();
    if (!payload) return { ok: false };
    // Pendente até a resposta: se o app fechar no meio do envio, o aviso continua
    if (String(lerSyncJogoPendente()?.peladaId) !== String(peladaId)) marcarSyncJogoPendente(peladaId, null, conta);
    else atualizarFaixaEnvio();
    const marca = lerSyncJogoPendente();
    const resposta = await PeladaAPI.sincronizarCompleta(peladaId, payload, { aoSair });
    LocalJogo.confirmarEnvio(payload, resposta?.revisao);
    marcarSnapshotConfirmado(peladaId);
    limparSyncJogoPendente(peladaId, marca);
    encerrarReenvio();
    return { ok: true };
  } catch (falha) {
    let erro = falha;
    console.error("[sync] Falha ao sincronizar pelada", peladaId, erro);
    if (!aoSair && !reconciliado && Cofre.conta() === conta) {
      try {
        if (await reconciliarComAConta(peladaId, erro, conta)) return enviarJogo({ reconciliado: true });
      } catch (err) {
        console.warn("[sync] Não deu para reconciliar agora", err);
        // Um conflito continua sendo conflito se a conferência caiu
        if (!ehConflitoDeRevisao(erro)) erro = err;
      }
    }
    // A pendência é da conta que jogou, mesmo se a sessão caiu durante o envio
    marcarSyncJogoPendente(peladaId, erro, conta);
    if (!aoSair && (falhaPassageira(erro) || erro.status === 404)) agendarReenvio();
    return { ok: false, erro };
  }
}

function sincronizarJogoEmBackground() {
  if (syncJogoBloqueadoPosEncerrar) return;
  clearTimeout(syncJogoTimer);
  syncJogoTimer = setTimeout(() => {
    executarSyncJogo();
  }, 900);
}

async function sincronizarJogoAgora() {
  if (syncJogoBloqueadoPosEncerrar) return false;
  clearTimeout(syncJogoTimer);
  return (await executarSyncJogo()).ok;
}

/** Ao fechar: o envio comum pode morrer no meio, então sai mais um que o navegador termina sozinho. */
function enviarSyncKeepalive() {
  // Servidor sem revisão grava o último que chegar: aí não pode concorrer com outro envio
  if ((_envioJogo || temMutacaoSyncEmVoo()) && !LocalJogo.contaUsaRevisao()) return;
  enviarJogo({ aoSair: true });
}

/** Botão da faixa quando a conta recusou por conflito. Devolve o texto do aviso, ou null se desistiu. */
async function resolverConflitoDoJogo() {
  const local = jogoLocalAberto();
  if (!local?.peladaId) return null;
  const [pelada, rodadas] = await comLoading(
    () => Promise.all([PeladaAPI.buscar(local.peladaId), PeladaAPI.listarPartidas(local.peladaId)]),
    "Conferindo a conta..."
  );
  const contar = (n) => `${n} ${n === 1 ? "rodada" : "rodadas"}`;
  const escolha = await escolherOpcao("Qual versão da pelada fica?", [
    { id: "conta", label: `A da conta (${contar(rodadas.length)})` },
    { id: "celular", label: `A deste celular (${contar(local.rodadasFinalizadas.length)})` },
  ]);

  if (escolha === "celular") {
    if (!confirm("A versão deste celular vai substituir a que está na conta, e a da conta será perdida. Continuar?")) return null;
    // Se a conta mudar de novo até o envio, ela recusa e a pergunta volta
    LocalJogo.assumirSobreConta(pelada.revisao, rodadas.map((p) => p.id));
    const { ok, erro } = await executarSyncJogo();
    if (!ok && !falhaPassageira(erro)) throw erro || new Error("Esta pelada já foi finalizada");
    return ok ? "Versão deste celular salva na conta" : `Fica a versão deste celular. ${quandoEnvia()}`;
  }

  if (escolha === "conta") {
    const aberta = LocalJogo.temPartidaAberta() ? " A partida em andamento aqui também sai." : "";
    if (!confirm(`A versão da conta vai abrir no lugar da que está neste celular.${aberta} Continuar?`)) return null;
    await comLoading(async () => {
      if (pelada.status === "ENCERRADA") {
        guardarCopiaDoJogo();
        LocalJogo.limpar();
        limparSyncJogoPendente(pelada.id);
        await retomarPelada(pelada);
        return;
      }
      await importarPeladaDaConta(pelada, null, { guardarCopia: true });
      fixarPeladaAberta(pelada.id);
      tentarRetomarDoCelular(pelada.id);
    }, "Abrindo a versão da conta...");
    return "Versão da conta aberta neste celular";
  }
  return null;
}

function guardarCopiaDoJogo() {
  if (Cofre.guardarCopia(Cofre.DADOS[0], JSON.stringify(LocalJogo.obter()), "conflito")) return;
  throw erroRetomada("Sem espaço para guardar o jogo que está neste celular. Libere espaço e tente de novo.");
}

function somaJogosTimes(times) {
  return (times || []).reduce(
    (acc, t) => acc + (Number(t.vitorias) || 0) + (Number(t.empates) || 0) + (Number(t.derrotas) || 0),
    0
  );
}

async function finalizarPartidaAtual() {
  if (!estado.partidaAtual) return;
  const partida = estado.partidaAtual;

  limparCronoDaPartida();

  // Classificação local na hora
  const timesLocais = aplicarResultadoLocalNosTimes(estado.times, partida);
  estado.partidaAtual = null;
  if (timesLocais.length) {
    estado.times = timesLocais;
    renderClassificacao(timesLocais, "tabela-classificacao");
  }
  LocalJogo.finalizarPartidaLocal(partida, timesLocais);
  const peladaId = LocalJogo.obter()?.peladaId;
  if (peladaId) marcarSyncJogoPendente(peladaId);
  sincronizarJogoAgora().catch(() => {});

  sairModoTabelaAoVivo();
  mostrarTela("tela-classificacao");
  toast("Rodada finalizada");

  carregarPainelCorrecao().catch(() => {});
}

/** Aplica 3/1/0 e gols da partida atual nos times em memória (para a tela não depender da API). */
function aplicarResultadoLocalNosTimes(times, partida) {
  if (!Array.isArray(times) || !times.length || !partida?.timeA || !partida?.timeB) {
    return Array.isArray(times) ? times : [];
  }

  const golsA = Number(partida.golsTimeA) || 0;
  const golsB = Number(partida.golsTimeB) || 0;

  return times.map((t) => {
    const copia = { ...t };
    if (String(t.id) === String(partida.timeA.id)) {
      copia.golsPro = (t.golsPro || 0) + golsA;
      copia.golsContra = (t.golsContra || 0) + golsB;
      if (golsA > golsB) {
        copia.pontos = (t.pontos || 0) + 3;
        copia.vitorias = (t.vitorias || 0) + 1;
      } else if (golsA === golsB) {
        copia.pontos = (t.pontos || 0) + 1;
        copia.empates = (t.empates || 0) + 1;
      } else {
        copia.derrotas = (t.derrotas || 0) + 1;
      }
    } else if (String(t.id) === String(partida.timeB.id)) {
      copia.golsPro = (t.golsPro || 0) + golsB;
      copia.golsContra = (t.golsContra || 0) + golsA;
      if (golsB > golsA) {
        copia.pontos = (t.pontos || 0) + 3;
        copia.vitorias = (t.vitorias || 0) + 1;
      } else if (golsA === golsB) {
        copia.pontos = (t.pontos || 0) + 1;
        copia.empates = (t.empates || 0) + 1;
      } else {
        copia.derrotas = (t.derrotas || 0) + 1;
      }
    }
    return copia;
  });
}

function sairModoTabelaAoVivo() {
  estado.vendoTabelaAoVivo = false;
  document.getElementById("tela-classificacao")?.classList.remove("classificacao-ao-vivo");
}

function timesComRodadaAberta() {
  const times = LocalJogo.listarTimes();
  const partida = estado.partidaAtual;
  if (partida && partida.status !== "FINALIZADA" && partida.timeA && partida.timeB) {
    return aplicarResultadoLocalNosTimes(times, partida);
  }
  return times;
}

function htmlLinhaRodadaTabela(p, aoVivo) {
  const n = String(p.numeroRodada || "").padStart(2, "0");
  const corA = p.timeA?.cor || "#146b4a";
  const corB = p.timeB?.cor || "#146b4a";
  return `<li class="partida-resumo-item">
      <span class="rod">${n}ª</span>
      <div class="partida-linha">
        <span class="placar-mini">
          <strong style="color:${corA}">${p.timeA?.nome || "Time A"}</strong>
          <b>${Number(p.golsTimeA) || 0}</b>
          <i>x</i>
          <b>${Number(p.golsTimeB) || 0}</b>
          <strong style="color:${corB}">${p.timeB?.nome || "Time B"}</strong>
        </span>
        ${aoVivo ? `<p class="rodada-aberta-meta">em andamento</p>` : ""}
      </div>
    </li>`;
}

function renderRodadasTabelaAoVivo() {
  const el = document.getElementById("rodadas-tabela-ao-vivo");
  if (!el) return;
  const finalizadas = [...(LocalJogo.obter()?.rodadasFinalizadas || [])].sort(
    (a, b) => (a.numeroRodada || 0) - (b.numeroRodada || 0)
  );
  const aberta =
    estado.partidaAtual && estado.partidaAtual.status !== "FINALIZADA" ? estado.partidaAtual : null;
  const linhas = [
    ...finalizadas.map((p) => htmlLinhaRodadaTabela(p, false)),
    ...(aberta ? [htmlLinhaRodadaTabela(aberta, true)] : []),
  ];
  el.innerHTML = `
    <h3 class="lista-titulo">Rodadas</h3>
    ${
      linhas.length
        ? `<ul class="lista-partidas">${linhas.join("")}</ul>`
        : `<p class="vazio">Nenhuma rodada ainda.</p>`
    }`;
}

function abrirTabelaAoVivo() {
  if (!estado.partidaAtual) return;
  estado.vendoTabelaAoVivo = true;
  document.getElementById("tela-classificacao")?.classList.add("classificacao-ao-vivo");
  renderClassificacao(timesComRodadaAberta(), "tabela-classificacao");
  renderRodadasTabelaAoVivo();
  mostrarTela("tela-classificacao");
  const sub = document.getElementById("subtitulo-tela");
  if (sub) sub.textContent = "Tabela ao vivo";
}

function voltarParaRodadaAtual() {
  sairModoTabelaAoVivo();
  mostrarTela("tela-partida");
  atualizarCronoNaTela();
  garantirLoopCrono();
}

async function irParaClassificacao() {
  sairModoTabelaAoVivo();
  const times = LocalJogo.listarTimes();
  estado.times = times;
  renderClassificacao(times, "tabela-classificacao");
  await carregarPainelCorrecao();
  mostrarTela("tela-classificacao");
}

async function carregarPainelCorrecao() {
  const lista = document.getElementById("lista-partidas-corrigir");
  if (!lista) return;
  const partidas = LocalJogo.obter()?.rodadasFinalizadas || [];
  const ordenadas = [...(partidas || [])].sort((a, b) => a.numeroRodada - b.numeroRodada);
  if (!ordenadas.length) {
    lista.innerHTML = `<li><span>Nenhuma partida ainda</span><span class="meta">—</span></li>`;
    return;
  }
  lista.innerHTML = ordenadas
    .map(
      (p) => `
    <li>
      <span>${String(p.numeroRodada || "").padStart(2, "0")}ª · ${p.timeA?.nome || "Time A"} ${Number(p.golsTimeA) || 0} x ${Number(p.golsTimeB) || 0} ${p.timeB?.nome || "Time B"}</span>
      <span class="meta-acoes">
        <span class="meta">${p.status === "EM_ANDAMENTO" ? "aberta" : "ok"}</span>
        <button type="button" class="btn-apagar" data-cancelar-partida="${p.id}" aria-label="Cancelar partida ${p.numeroRodada}">Cancelar</button>
      </span>
    </li>`
    )
    .join("");
}

async function cancelarPartidaPorId(partidaId) {
  const ok = confirm("Cancelar esta partida? Placar, gols, cartões e pontos serão desfeitos.");
  if (!ok) return;
  LocalJogo.cancelarPartidaLocal(partidaId);
  if (estado.partidaAtual && String(estado.partidaAtual.id) === String(partidaId)) {
    estado.partidaAtual = null;
  }
  // Rodada que já estava na conta precisa sair de lá também
  if (LocalJogo.obter()?.peladaId && LocalJogo.temMudancaParaEnviar()) sincronizarJogoEmBackground();
  await irParaClassificacao();
  toast("Partida cancelada");
}

function textoDoEvento(e) {
  const nome = e?.jogadorNome || "jogador";
  if (e?.tipo === "GOL") return `o gol de ${nome}`;
  if (e?.tipo === "GOL_CONTRA") return `o gol contra de ${nome}`;
  if (e?.tipo === "CARTAO_AMARELO") return `o cartão amarelo de ${nome}`;
  if (e?.tipo === "CARTAO_VERMELHO") return `o cartão vermelho de ${nome}`;
  return "este lance";
}

async function apagarEventoDaPartida(chave) {
  if (!estado.partidaAtual || !chave) return;
  const base = estado.partidaAtual;
  const eventos = [...(base.eventos || [])];
  const indice = eventos.findIndex((e) => chaveTimerCartao(e) === String(chave));
  if (indice < 0) {
    toast("Esse lance já não está na partida");
    return;
  }
  const alvo = eventos[indice];
  if (!confirm(`Apagar ${textoDoEvento(alvo)}?\n\nO placar e os lances desta rodada serão ajustados.`)) return;

  eventos.splice(indice, 1);
  cartaoTimers.delete(chaveTimerCartao(alvo));

  let golsA = base.golsTimeA;
  let golsB = base.golsTimeB;
  if (alvo.tipo === "GOL") {
    if (String(alvo.timeId) === String(base.timeA.id)) golsA = Math.max(0, golsA - 1);
    else golsB = Math.max(0, golsB - 1);
  } else if (alvo.tipo === "GOL_CONTRA") {
    if (String(alvo.timeId) === String(base.timeA.id)) golsB = Math.max(0, golsB - 1);
    else golsA = Math.max(0, golsA - 1);
  }

  renderPartida({ ...base, eventos, golsTimeA: golsA, golsTimeB: golsB });
  toast("Lance apagado");
}

async function cancelarPartidaAtual() {
  if (!estado.partidaAtual) return;
  limparCronoDaPartida();
  await cancelarPartidaPorId(estado.partidaAtual.id);
}

async function carregarObservacoes(listaId, selectId) {
  const lista = document.getElementById(listaId);
  const select = document.getElementById(selectId);
  const jogoLocal = telaUsaJogoLocal();
  const jogadores = jogoLocal
    ? LocalJogo.listarJogadores()
    : await PeladaAPI.listarJogadores(estado.peladaId);
  const observacoes = jogoLocal
    ? LocalJogo.listarObservacoes()
    : await PeladaAPI.listarObservacoes(estado.peladaId);

  if (select) {
    const opcoes = [`<option value="">—</option>`].concat(
      jogadores.map((j) => `<option value="${j.id}">${j.nome}${j.goleiro ? " (GK)" : ""}</option>`)
    );
    select.innerHTML = opcoes.join("");
    select.value = "";
  }

  if (lista) {
    if (!observacoes.length) {
      lista.innerHTML = `<li><span>Nenhuma observação</span><span class="meta">—</span></li>`;
    } else {
      lista.innerHTML = observacoes
        .map((o) => {
          const linha = formatarLinhaObservacao(o);
          return `
        <li>
          <span>${linha}</span>
          <button type="button" class="btn-apagar" data-obs-id="${o.id}">Apagar</button>
        </li>`;
        })
        .join("");
    }
  }
}

function formatarLinhaObservacao(o) {
  const partes = [];
  if (o.jogadorNome) partes.push(o.jogadorNome);
  if (o.texto) partes.push(o.texto);
  if (o.horario) partes.push(`às ${o.horario}`);
  return partes.join(" — ") || "Observação";
}

async function salvarAtraso(sufixo = "") {
  const selectEl = document.getElementById(`atraso-jogador${sufixo}`);
  const jogadorId = (selectEl?.value || "").trim();
  const texto = document.getElementById(`atraso-texto${sufixo}`).value.trim();
  if (!texto) {
    toast("Digite a observação");
    return;
  }
  if (telaUsaJogoLocal()) {
    const jogador = jogadorId
      ? LocalJogo.listarJogadores().find((j) => String(j.id) === String(jogadorId))
      : null;
    LocalJogo.adicionarObservacaoLocal({
      jogadorId: jogadorId || null,
      jogadorNome: jogador?.nome || null,
      tipo: "OBSERVACAO",
      horario: null,
      texto,
    });
  } else {
    await PeladaAPI.adicionarObservacao(estado.peladaId, {
      jogadorId: jogadorId ? Number(jogadorId) : null,
      tipo: "OBSERVACAO",
      horario: null,
      texto,
    });
  }
  if (selectEl) selectEl.value = "";
  document.getElementById(`atraso-texto${sufixo}`).value = "";
  toast("Observação salva");

  await carregarObservacoes(
    sufixo === "-fim" ? null : "lista-observacoes",
    sufixo === "-fim" ? "atraso-jogador-fim" : "atraso-jogador"
  );
  if (sufixo === "-fim" && !telaUsaJogoLocal()) {
    const resumo = await PeladaAPI.resumo(estado.peladaId);
    estado.resumoAtual = resumo;
    renderResumoOficial(resumo);
  } else if (sufixo === "-fim") {
    const resumo = LocalJogo.montarResumoLocal();
    estado.resumoAtual = resumo;
    renderResumoOficial(resumo);
  }
}

/** Finaliza no celular e põe a súmula na fila. Devolve true se há súmula para enviar. */
async function encerrarPelada() {
  if (estado.partidaAtual || LocalJogo.temPartidaAberta()) {
    toast("Finalize ou cancele a partida aberta antes de finalizar a pelada");
    return false;
  }

  const local = LocalJogo.temJogoLocal() ? LocalJogo.obter() : null;
  const peladaId = local?.peladaId || estado.peladaId || null;
  const payload = local ? LocalJogo.montarPayloadSync() : null;
  if (!payloadSyncEncerrarValido(payload)) {
    await encerrarPelaConta(peladaId, (local?.rodadasFinalizadas || []).length);
    return false;
  }

  const ok = confirm(
    "Finalizar a pelada agora?\n\nA súmula abre na hora. O envio à sua conta roda em segundo plano (mesmo sem internet)."
  );
  if (!ok) return false;

  const resumo = LocalJogo.montarResumoLocal();
  // Fila gravada ANTES de qualquer rede. O jogo também fica no celular até a conta confirmar.
  enfileirarSyncEncerrar({
    peladaId,
    peladaIdLocal: local.peladaId || null,
    nome: local.nome || resumo?.pelada?.nome || "Minha pelada",
    quantidadeTimes: local.quantidadeTimes || 2,
    payload,
    resumo,
    ts: Date.now(),
  });
  // Para sync de rodada/keepalive que ainda estava no ar — senão reabria a pelada
  cancelarSyncDuranteJogo();
  mostrarPeladaFinalizada(peladaId, resumo, "enviando");
  return true;
}

/**
 * Este celular não consegue montar a súmula (ex.: pelada aberta em outro aparelho):
 * encerra com o que a conta já tem. O estado local só sai depois do OK do servidor.
 */
async function encerrarPelaConta(peladaId, rodadasSoAqui) {
  if (!peladaId) {
    toast("Nada para finalizar neste celular");
    return;
  }
  const ok = confirm(
    rodadasSoAqui
      ? `Este celular não tem o elenco completo desta pelada, então ${rodadasSoAqui} rodada(s) marcada(s) só aqui não podem ser enviadas.\n\nFinalizar com o que já está na sua conta e descartar essas rodadas?`
      : "Finalizar a pelada agora?\n\nA súmula usa o que já está na sua conta."
  );
  if (!ok) return;
  const resumo = await comLoading(() => PeladaAPI.encerrar(peladaId), "Finalizando...");
  cancelarSyncDuranteJogo();
  LocalJogo.limpar();
  mostrarPeladaFinalizada(peladaId, resumo, "ok");
}

function mostrarPeladaFinalizada(peladaId, resumo, statusSync) {
  marcarPeladaEncerradaLocal(peladaId);
  marcarOcultarContinuar();
  localStorage.removeItem(PELADA_KEY);
  estado.partidaAtual = null;
  estado.times = [];
  estado.peladaAtiva = null;
  estado.peladaId = peladaId;
  estado.resumoAtual = resumo;
  estado.sumulaManual = false;
  estado.ultimaPelada = {
    id: peladaId,
    nome: resumo?.pelada?.nome || "Minha pelada",
    status: "ENCERRADA",
    encerradaEm: resumo?.pelada?.encerradaEm,
  };

  document.getElementById("box-continuar")?.classList.add("oculto");
  document.getElementById("box-atraso-fim")?.classList.add("oculto");
  renderResumoOficial(resumo);
  atualizarStatusSyncFim(statusSync);
  mostrarTela("tela-fim");
  if (statusSync === "ok") toast("Pelada encerrada — súmula pronta");
  else toast("Pelada finalizada");
}

/* ---------- eventos ---------- */

const EMAIL_SUMULA_MANUAL = "raiankevinsouza@gmail.com";

function podeSumulaManual() {
  return (getUsuario()?.email || "").trim().toLowerCase() === EMAIL_SUMULA_MANUAL;
}

function atualizarVisibilidadeSumulaManual() {
  document.getElementById("cfg-sumula")?.classList.toggle("oculto", !podeSumulaManual());
}

function atualizarUserBar() {
  const bar = document.getElementById("user-bar");
  const usuario = getUsuario();
  if (!usuario) {
    bar.classList.add("oculto");
    if (typeof PlanoApp !== "undefined") PlanoApp.pintar();
    atualizarVisibilidadeSumulaManual();
    return;
  }
  bar.classList.remove("oculto");
  document.getElementById("user-nome").textContent = usuario.nome;
  if (typeof PlanoApp !== "undefined") PlanoApp.pintar();
  atualizarVisibilidadeSumulaManual();
}

/**
 * Box Continuar. Sem resposta da conta, aparece sempre que há algo deste usuário no celular:
 * jogo aberto ou a pelada em que ele estava (mesmo que o jogo não tenha dado para ler).
 */
function pintarContinuar(semConexao) {
  const box = document.getElementById("box-continuar");
  if (!box) return;
  const ativa = estado.peladaAtiva?.id && !deveOcultarContinuar(estado.peladaAtiva.id) ? estado.peladaAtiva : null;
  const local = jogoLocalAberto();
  const mostrarLocal =
    !!local && (semConexao || (!!local.peladaId && (!deveOcultarBoxContinuar() || LocalJogo.temTimesOuRodadas())));
  let texto = "";
  if (mostrarLocal && (semConexao || !ativa)) {
    if (local.peladaId) limparOcultarContinuar();
    texto = LocalJogo.temTimesOuRodadas() ? "Você tem uma pelada em andamento." : "Você tem uma pelada em preparação.";
  } else if (ativa) {
    texto =
      ativa.status === "AGUARDANDO"
        ? "Você tem uma pelada em preparação."
        : "Você tem uma pelada em andamento.";
  } else if (semConexao && lerPontoRetomada()?.tela !== "tela-fim" && lerPontoRetomada()?.peladaAtivaId) {
    texto = "Você tem uma pelada para continuar.";
  }
  box.classList.toggle("oculto", !texto);
  if (texto) {
    document.querySelector("#box-continuar .continuar-txt").textContent = semConexao
      ? `Sem conexão com a conta agora. ${texto}`
      : texto;
  }
}

function configurarHistorico() {
  configurarCliqueHistorico(document.getElementById("lista-historico-home"));
  configurarCliqueHistorico(document.getElementById("lista-historico-completo"));
  configurarTogglePeladasHome();
}

async function entrarNaHome() {
  atualizarUserBar();
  mostrarTela("tela-inicio");
  // Antes da rede: o que está neste celular não pode esperar a conta responder
  pintarContinuar(navigator.onLine === false);
  if (typeof PlanoApp !== "undefined") await PlanoApp.sincronizar();
  sincronizarApaguesPendentes().catch(() => {});
  // Espera a fila de Finalizar: se concluiu, some Continuar e vira súmula no histórico
  await sincronizarEncerrarPendente().catch(() => {});
  // Dados antigos sem dono: se forem desta conta, a Home é refeita com eles
  adotarDadosSemDono()
    .then((adotou) => (adotou && telaAtivaId() === "tela-inicio" ? entrarNaHome() : null))
    .catch((err) => console.warn("[armazenamento] Não conferiu dados sem dono", err));
  // Salvar da aba Elenco que ficou sem rede: sobe agora
  if (temElencoPendente()) reenviarElencoPendente().catch(() => {});
  document.getElementById("box-historico-recente")?.classList.add("oculto");

  configurarHistorico();

  const local = jogoLocalAberto();
  // Jogo em aberto aqui não pode ser tratado como já encerrado (marca antiga de pelada reaberta)
  if (local) limparEncerradaLocal(local.peladaId);

  let semConexao = false;
  try {
    const ativa = await PeladaAPI.ativa();
    if (ativa && ativa.id && deveOcultarContinuar(ativa.id)) {
      // Já Finalizou neste aparelho → NÃO é Continuar; é súmula no histórico
      estado.peladaAtiva = null;
      // Garante ENCERRADA no servidor se a fila perdeu o payload
      if (!syncEncerrarPendentePara(ativa.id)) {
        await garantirEncerradaNoServidor(ativa.id);
      }
    } else if (ativa && ativa.id) {
      // Jogo no meio das rodadas → Continuar
      limparOcultarContinuar();
      estado.peladaAtiva = ativa;
      estado.ultimaPelada = ativa;
    } else {
      estado.peladaAtiva = null;
      if (!lerSyncEncerrarPendente()?.payload) limparOcultarContinuar();
      if (!local) gravarPontoRetomada({ semPelada: true });
    }
    // A conta está respondendo: aproveita para mandar o jogo que ficou pendente
    if (temSyncJogoPendente()) sincronizarJogoEmBackground();
  } catch (err) {
    if (!getToken()) return;
    console.warn("[home] Conta sem resposta", err);
    semConexao = true;
  }
  pintarContinuar(semConexao);

  atualizarBloqueiosDeJogo();

  await carregarHistoricoPeladas();
  await atualizarHistoricoHome();
}

/** Erro que encerra a retomada: nada mudou no celular e só um novo toque tenta de novo. */
function erroRetomada(mensagem) {
  return Object.assign(new Error(mensagem), { retomadaAbortada: true });
}

/** A pelada `peladaId` está aberta na tela: o que for salvo daqui em diante é dela. */
function fixarPeladaAberta(peladaId) {
  estado.peladaId = peladaId;
  Cofre.tentarChave(PELADA_KEY, String(peladaId));
  syncJogoBloqueadoPosEncerrar = false;
}

/**
 * Cabe um jogo por conta neste celular. Antes de trocar, garante que o atual está inteiro na
 * conta; se não der para garantir, a troca não acontece.
 */
async function liberarJogoLocalPara(peladaId) {
  const local = jogoLocalAberto();
  if (!local) {
    soltarJogoLocalFinalizado();
    return;
  }
  if (String(local.peladaId) === String(peladaId) || !LocalJogo.temTimesOuRodadas()) return;
  if (!local.peladaId) {
    // Jogo avulso não tem para onde ir na conta: fica guardado
    if (!LocalJogo.temRodadasOuPartida()) return;
    if (Cofre.quarentenar(Cofre.DADOS[0], { ruim: JSON.stringify(local), motivo: "conflito" })) return;
    throw erroRetomada("Sem espaço para guardar o jogo que está neste celular. Libere espaço e tente de novo.");
  }
  let naConta = false;
  if (!LocalJogo.temPartidaAberta() && (await sincronizarJogoAgora())) {
    // O servidor responde ok mesmo quando ignora um envio com menos rodadas: confere
    const rodadas = await PeladaAPI.listarPartidas(local.peladaId).catch(() => null);
    naConta = rodadas?.length === local.rodadasFinalizadas.length;
  }
  if (!naConta) {
    throw erroRetomada(
      `"${local.nome}" tem mudanças que só estão neste celular. Na tela inicial, toque em Continuar e finalize essa pelada antes.`
    );
  }
}

/** Rodadas com os lances (a lista da conta vem só com o placar). Se uma falhar, falha tudo. */
async function buscarRodadasCompletas(resumos) {
  const completas = new Array(resumos.length);
  let proxima = 0;
  const buscar = async () => {
    while (proxima < resumos.length) {
      const i = proxima++;
      completas[i] = await PeladaAPI.buscarPartida(resumos[i].id);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, resumos.length) }, buscar));
  return completas;
}

/**
 * Traz a pelada inteira da conta para este celular. Tudo ou nada: qualquer falha aborta sem
 * gravar, porque o próximo envio substitui a conta pelo que estiver aqui.
 */
async function importarPeladaDaConta(pelada, payload, { guardarCopia = false } = {}) {
  const conta = Cofre.conta();
  try {
    const partidas = Array.isArray(payload?.partidas) ? payload.partidas : await PeladaAPI.listarPartidas(pelada.id);
    if (!Array.isArray(partidas)) throw new Error("A conta não devolveu as rodadas");
    const [times, jogadores, observacoes, rodadas] = await Promise.all([
      Array.isArray(payload?.times) ? payload.times : PeladaAPI.listarTimes(pelada.id),
      PeladaAPI.listarJogadores(pelada.id),
      PeladaAPI.listarObservacoes(pelada.id),
      buscarRodadasCompletas(partidas),
    ]);
    const dados = { pelada, times, jogadores, observacoes, partidas: rodadas };
    // Confere antes de mexer no jogo que está no celular
    LocalJogo.montarDoServidor(dados);
    await liberarJogoLocalPara(pelada.id);
    // Outro aparelho gravou no meio da leitura: as partes podem ser de versões diferentes
    if (pelada.revisao !== undefined && (await PeladaAPI.buscar(pelada.id)).revisao !== pelada.revisao) {
      throw new Error("A pelada mudou na conta durante a leitura");
    }
    if (Cofre.conta() !== conta) throw erroContaMudou();
    if (guardarCopia) guardarCopiaDoJogo();
    LocalJogo.hidratarTimesDoServidor(dados);
  } catch (err) {
    console.error("[retomada] Abortada", pelada.id, err);
    if (err.retomadaAbortada || !getToken()) throw err;
    throw erroRetomada("Não deu para carregar as rodadas desta pelada. Nada mudou neste celular. Toque de novo para tentar.");
  }
  marcarSnapshotConfirmado(pelada.id);
  limparSyncJogoPendente(pelada.id);
}

/**
 * Contrato: 1) jogo desta pelada neste celular vale mais que a conta, exceto se aqui não há
 * nenhuma rodada e lá há, ou se aqui não há nada por enviar e a conta já tem versão mais nova; 2) senão, importa tudo da conta; 3) se algo falhar, nada muda.
 */
async function retomarPelada(pelada, payload = null) {
  // Voltou a jogar: um "apagar" antigo na fila não pode levar a súmula depois
  limparApagarPendente(pelada.id);

  const desatualizado =
    ((payload?.partidas || []).length > 0 && !LocalJogo.temRodadasOuPartida()) || LocalJogo.atrasadoPara(pelada);
  if (!desatualizado && tentarRetomarDoCelular(pelada.id)) {
    fixarPeladaAberta(pelada.id);
    return;
  }

  if (pelada.status === "AGUARDANDO") {
    await liberarJogoLocalPara(pelada.id);
    const lista = await hidratarCadastroAoRetomar(pelada, payload);
    fixarPeladaAberta(pelada.id);
    await carregarCadastro();
    mostrarTela("tela-jogadores");
    toast(
      lista.length
        ? `Pelada retomada — ${lista.length} no cadastro`
        : "Pelada retomada — cadastro vazio"
    );
    return;
  }

  if (pelada.status === "EM_ANDAMENTO") {
    await importarPeladaDaConta(pelada, payload);
    fixarPeladaAberta(pelada.id);
    tentarRetomarDoCelular(pelada.id);
    return;
  }

  if (pelada.status === "ENCERRADA") {
    const resumo = await PeladaAPI.resumo(pelada.id);
    fixarPeladaAberta(pelada.id);
    estado.resumoAtual = resumo;
    renderResumoOficial(resumo);
    await carregarObservacoes(null, "atraso-jogador-fim");
    mostrarTela("tela-fim");
    return;
  }

  mostrarTela("tela-inicio");
}

/** Abre a pelada a partir do payload único de /ativa/retomar ou /{id}/retomar. */
async function aplicarRetomada(payload) {
  const pelada = payload?.pelada;
  if (!pelada || !pelada.id) {
    throw new Error("Nenhuma pelada ativa");
  }
  estado.peladaAtiva = pelada;
  await retomarPelada(pelada, payload);
}

/**
 * Abre o jogo deste celular. Se aqui só há cadastro ou times, pergunta antes à conta se outro
 * aparelho já marcou rodadas (uma tentativa curta: sem resposta, vale o celular).
 */
async function abrirJogoDoCelular(peladaId) {
  if (peladaId && getToken() && (!LocalJogo.temRodadasOuPartida() || LocalJogo.atrasadoPara(estado.peladaAtiva))) {
    const payload = await PeladaAPI.retomarPorId(peladaId, { retry: false, limiteMs: 6000 }).catch(() => null);
    const vale = (payload?.partidas || []).length || LocalJogo.atrasadoPara(payload?.pelada);
    if (payload?.pelada?.status === "EM_ANDAMENTO" && vale) {
      await aplicarRetomada(payload);
      return true;
    }
  }
  if (!tentarRetomarDoCelular(peladaId)) return false;
  if (peladaId) fixarPeladaAberta(peladaId);
  return true;
}

/** Retoma placar/partida salvos neste navegador (mesmo se a API estiver oscilando). */
function tentarRetomarDoCelular(peladaId, { silencioso = false } = {}) {
  const avisar = (texto) => !silencioso && toast(texto);
  const local = LocalJogo.obter();
  if (!local || String(local.peladaId) !== String(peladaId)) return false;

  estado.peladaId = local.peladaId;
  // Os times gravados não têm o total de estrelas e trazem o goleiro junto da linha
  const times = LocalJogo.listarTimes();
  if (times.length) estado.times = times;

  // Partida ainda aberta neste celular
  if (local.partida && local.partida.status !== "FINALIZADA") {
    if (!renderPartida(local.partida)) return true;
    mostrarTela("tela-partida");
    avisar("Partida retomada");
    return true;
  }

  // Já finalizou localmente → classificação local (não espera servidor)
  if (
    (local.rodadasFinalizadas || []).length ||
    (local.times && local.times.length && somaJogosTimes(local.times) > 0)
  ) {
    if (estado.times.length) {
      renderClassificacao(estado.times, "tabela-classificacao");
      carregarPainelCorrecao().catch((err) => console.error("[retomada] Painel de correção", err));
      mostrarTela("tela-classificacao");
      avisar("Classificação retomada");
      return true;
    }
  }

  // Times já sorteados (mesmo sem partida aberta) — NÃO voltar ao cadastro
  if (times.length) {
    renderTimes(times);
    mostrarTela("tela-times");
    avisar("Times retomados");
    return true;
  }

  if (local.status === "AGUARDANDO" || (local.jogadores || []).length) {
    renderListasCadastro(local.jogadores);
    mostrarTela("tela-jogadores");
    avisar("Cadastro retomado");
    return true;
  }

  return false;
}

/**
 * Abertura do app: volta à pelada e à tela em que o usuário estava, só com o que está no celular.
 * Devolve false se ele não estava numa pelada (ou se não há jogo aqui): aí abre a Home.
 */
function restaurarJogoDoCelular(ponto) {
  if (ponto && !TELAS_DA_PELADA.includes(ponto.tela)) return false;
  const local = jogoLocalAberto();
  if (!local) return false;
  // Sem ponto (primeira abertura desta versão), vale a regra antiga
  if (!ponto && (!local.peladaId || deveOcultarBoxContinuar())) return false;
  try {
    if (!tentarRetomarDoCelular(local.peladaId, { silencioso: true })) return false;
    if (local.peladaId) {
      fixarPeladaAberta(local.peladaId);
      limparEncerradaLocal(local.peladaId);
    }
    if (ponto && String(ponto.peladaAtivaId ?? "") === String(local.peladaId ?? "")) {
      if (local.revisao < ponto.revisao) {
        console.warn("[retomada] O jogo salvo está atrás do último visto:", local.revisao, "<", ponto.revisao);
      }
      reabrirTelaDaPelada(ponto);
    }
    return true;
  } catch (err) {
    console.error("[retomada] Não reabriu o jogo do celular", err);
    return false;
  }
}

/** O jogo já está aberto na tela que o estado dele pede; aqui vai para a que estava à vista. */
function reabrirTelaDaPelada({ tela, tabelaAoVivo }) {
  if (estado.partidaAtual) {
    if (tabelaAoVivo) abrirTabelaAoVivo();
    return;
  }
  if (tela === telaAtivaId()) return;
  if (tela === "tela-times" && estado.times.length) {
    renderTimes(estado.times);
    mostrarTela(tela);
  } else if (tela === "tela-classificacao" && estado.times.length) {
    renderClassificacao(estado.times, "tabela-classificacao");
    carregarPainelCorrecao().catch((err) => console.error("[retomada] Painel de correção", err));
    mostrarTela(tela);
  } else if (tela === "tela-jogadores" && !LocalJogo.temRodadasOuPartida()) {
    renderListasCadastro(LocalJogo.listarJogadores());
    mostrarTela(tela);
  }
}

/** Súmula que estava aberta há pouco: a deste celular na hora, ou a da conta se ela responder logo. */
async function restaurarSumula(ponto) {
  if (ponto?.tela !== "tela-fim" || !(Date.now() - ponto.ts < JANELA_SUMULA_MS)) return false;
  const item = sumulaPorEnviarDe(ponto.peladaAtivaId);
  if (item?.resumo) {
    abrirSumulaPendente(item);
    return true;
  }
  if (!ponto.peladaAtivaId || navigator.onLine === false) return false;
  const limite = new Promise((r) => setTimeout(() => r(null), 6000));
  const resumo = await comLoading(
    () => Promise.race([PeladaAPI.resumo(ponto.peladaAtivaId), limite]).catch(() => null),
    "Abrindo súmula..."
  );
  if (!resumo || !getToken()) return false;
  await mostrarSumulaDaConta(ponto.peladaAtivaId, resumo);
  return true;
}

/** Depois de reabrir pelo celular: confere a conta em segundo plano, sem mexer no que está em uso. */
async function conferirContaAposRetomar() {
  sincronizarApaguesPendentes().catch(() => {});
  await sincronizarEncerrarPendente().catch(() => {});
  const marca = () => {
    const s = jogoLocalAberto();
    return s && JSON.stringify([s.peladaId, s.revisao, !!s.partida, telaAtivaId()]);
  };
  const antes = marca();
  const peladaId = jogoLocalAberto()?.peladaId;
  if (!peladaId || !getToken()) return;
  try {
    const ativa = await PeladaAPI.ativa();
    estado.peladaAtiva = ativa?.id && !deveOcultarContinuar(ativa.id) ? ativa : null;
    const mesma = String(ativa?.id) === String(peladaId);
    const semRodadasAqui = ativa?.status === "EM_ANDAMENTO" && !LocalJogo.temRodadasOuPartida();
    if (mesma && (LocalJogo.atrasadoPara(ativa) || semRodadasAqui)) {
      const payload = await PeladaAPI.retomarPorId(peladaId);
      const contaNaFrente = (payload?.partidas || []).length || LocalJogo.atrasadoPara(payload?.pelada);
      if (contaNaFrente && marca() === antes) await aplicarRetomada(payload);
    }
  } catch (err) {
    if (!getToken()) return;
    console.warn("[retomada] Conta sem resposta; segue o jogo do celular", err);
  }
  atualizarBloqueiosDeJogo();
  if (temSyncJogoPendente()) sincronizarJogoEmBackground();
}

async function bootAuth() {
  // Remove backup legado que vazava elenco entre contas
  try {
    localStorage.removeItem(ELENCO_LOCAL_LEGACY);
  } catch (_) {
    /* ignore */
  }
  if (!getToken() || !getUsuario()) {
    limparSessao();
    mostrarTela("tela-auth");
    atualizarUserBar();
    return;
  }
  // Lido antes de qualquer tela aparecer: mostrar a Home já gravaria outro ponto
  const ponto = lerPontoRetomada();
  prepararContaNoCelular(getUsuario());

  // Já tem login salvo — mantém sessão mesmo se a API estiver acordando
  atualizarUserBar();
  if (typeof PlanoApp !== "undefined" && PlanoApp.temRetornoPagamento()) {
    await PlanoApp.aplicarRetornoPagamento();
    return;
  }
  if (typeof PlanoApp !== "undefined") PlanoApp.sincronizar().catch(() => {});
  configurarHistorico();
  try {
    if (restaurarJogoDoCelular(ponto)) await conferirContaAposRetomar();
    else if (!(await restaurarSumula(ponto))) await entrarNaHome();
  } catch (err) {
    console.error("[boot] Falha ao abrir", err);
  }
  if (!getToken()) toast("Faça login para continuar");
}

function telaAtivaId() {
  return document.querySelector(".tela.ativa")?.id || "";
}

function registrarBotaoVoltarAndroid() {
  if (typeof isAppNativo !== "function" || !isAppNativo()) return;
  const CapApp = window.Capacitor?.Plugins?.App;
  if (!CapApp?.addListener) return;

  CapApp.addListener("pause", guardarAntesDeSair);
  CapApp.addListener("backButton", () => {
    const tela = telaAtivaId();

    // Partida ao vivo: não cancela a rodada. Minimiza e mantém o jogo no celular.
    if (tela === "tela-partida") {
      if (typeof CapApp.minimizeApp === "function") {
        CapApp.minimizeApp();
      }
      return;
    }

    if (tela === "tela-classificacao" && estado.vendoTabelaAoVivo && estado.partidaAtual) {
      voltarParaRodadaAtual();
      return;
    }

    if (tela === "tela-times" || tela === "tela-classificacao") {
      entrarNaHome().catch(() => mostrarTela("tela-inicio"));
      return;
    }

    if (tela === "tela-jogadores") {
      entrarNaHome().catch(() => mostrarTela("tela-inicio"));
      return;
    }

    if (tela === "tela-elenco") {
      if (podeSairDoElenco()) entrarNaHome().catch(() => mostrarTela("tela-inicio"));
      return;
    }

    if (tela === "tela-configuracoes" || tela === "tela-planos" || tela === "tela-historico") {
      entrarNaHome().catch(() => mostrarTela("tela-inicio"));
      return;
    }

    if (tela === "tela-fim" || tela === "tela-pagamento-ok" || tela === "tela-pagamento-falhou") {
      entrarNaHome().catch(() => mostrarTela("tela-inicio"));
      return;
    }

    if (tela === "tela-auth" || tela === "tela-inicio") {
      // Minimiza em vez de matar o app (preserva o jogo na memória/localStorage)
      if (typeof CapApp.minimizeApp === "function") {
        CapApp.minimizeApp();
      } else if (typeof CapApp.exitApp === "function") {
        CapApp.exitApp();
      }
      return;
    }

    entrarNaHome().catch(() => mostrarTela("tela-inicio"));
  });
}

/* ---------- eventos auth ---------- */

document.querySelectorAll(".auth-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("ativa"));
    tab.classList.add("ativa");
    const modo = tab.dataset.auth;
    document.getElementById("form-login").classList.toggle("oculto", modo !== "login");
    document.getElementById("form-cadastro").classList.toggle("oculto", modo !== "cadastro");
    document.getElementById("form-esqueci")?.classList.add("oculto");
    document.querySelector(".auth-tabs")?.classList.remove("oculto");
    document.getElementById("google-login-wrap")?.classList.remove("oculto");
    document.querySelector(".auth-divisor")?.classList.remove("oculto");
  });
});

function mostrarEsqueciSenha(abrir) {
  document.getElementById("form-login").classList.toggle("oculto", !!abrir);
  document.getElementById("form-cadastro").classList.add("oculto");
  document.getElementById("form-esqueci")?.classList.toggle("oculto", !abrir);
  document.querySelector(".auth-tabs")?.classList.toggle("oculto", !!abrir);
  document.getElementById("google-login-wrap")?.classList.toggle("oculto", !!abrir);
  document.querySelector(".auth-divisor")?.classList.toggle("oculto", !!abrir);
  if (abrir) {
    const emailLogin = document.getElementById("login-email")?.value.trim();
    const campo = document.getElementById("esqueci-email");
    if (campo && emailLogin) campo.value = emailLogin;
  }
}

document.getElementById("btn-esqueci-senha")?.addEventListener("click", () => mostrarEsqueciSenha(true));
document.getElementById("btn-voltar-login")?.addEventListener("click", () => mostrarEsqueciSenha(false));
document.getElementById("form-esqueci")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await comLoading(async () => {
      const data = await AuthAPI.esqueciSenha({
        email: document.getElementById("esqueci-email").value.trim(),
      });
      toast(data.message || "Se existir uma conta com esse e-mail, enviamos as instruções.");
      mostrarEsqueciSenha(false);
    }, "Enviando...");
  } catch (err) {
    toast(err.message);
  }
});

document.querySelectorAll(".btn-olho").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.dataset.senha);
    if (!input) return;
    const mostrar = input.type === "password";
    input.type = mostrar ? "text" : "password";
    btn.setAttribute("aria-pressed", mostrar ? "true" : "false");
    btn.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
    btn.title = mostrar ? "Ocultar senha" : "Mostrar senha";
  });
});

document.getElementById("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await comLoading(async () => {
      const data = await AuthAPI.login({
        email: document.getElementById("login-email").value.trim(),
        senha: document.getElementById("login-senha").value,
      });
      salvarSessao(data.token, data.usuario);
      prepararContaNoCelular(data.usuario);
      toast(`Olá, ${data.usuario.nome}!`);
      await entrarNaHome();
    }, "Entrando...");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("form-cadastro").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await comLoading(async () => {
      const data = await AuthAPI.cadastro({
        nome: document.getElementById("cadastro-nome").value.trim(),
        email: document.getElementById("cadastro-email").value.trim(),
        senha: document.getElementById("cadastro-senha").value,
      });
      salvarSessao(data.token, data.usuario);
      prepararContaNoCelular(data.usuario);
      toast("Conta criada!");
      await entrarNaHome();
    }, "Criando conta...");
  } catch (err) {
    toast(err.message);
  }
});

const GOOGLE_CLIENT_ID =
  "14692725836-8n7a4aisfk1sjmvadnn400joq1j6rjdi.apps.googleusercontent.com";

async function entrarComGoogle(credential) {
  await comLoading(async () => {
    const data = await AuthAPI.google({ idToken: credential });
    salvarSessao(data.token, data.usuario);
    prepararContaNoCelular(data.usuario);
    toast(`Olá, ${data.usuario.nome}!`);
    await entrarNaHome();
  }, "Entrando com Google...");
}

function montarBotaoGoogle() {
  const alvo = document.getElementById("btn-google-login");
  if (!alvo || !window.google?.accounts?.id) return false;

  google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: async (resposta) => {
      if (!resposta?.credential) {
        toast("Google não retornou login");
        return;
      }
      try {
        await entrarComGoogle(resposta.credential);
      } catch (err) {
        toast(err.message || "Falha no login Google");
      }
    },
    auto_select: false,
    cancel_on_tap_outside: true,
  });

  const largura = Math.min(Math.floor(alvo.parentElement?.clientWidth || 320), 400);
  google.accounts.id.renderButton(alvo, {
    theme: "outline",
    size: "large",
    type: "standard",
    text: "continue_with",
    shape: "rectangular",
    logo_alignment: "left",
    width: largura,
    locale: "pt-BR",
  });
  return true;
}

function iniciarGoogleLogin() {
  if (montarBotaoGoogle()) return;
  let tentativas = 0;
  const timer = window.setInterval(() => {
    tentativas += 1;
    if (montarBotaoGoogle() || tentativas > 40) {
      window.clearInterval(timer);
    }
  }, 150);
}

/** O que ainda só existe neste celular. Lista vazia = pode sair sem perguntar. */
function pendenciasDaConta(jogoEnviado) {
  const itens = [];
  const sumulas = sumulasPorEnviar().length;
  if (sumulas) itens.push(`${sumulas} súmula(s) finalizada(s) que não chegaram à conta`);
  if (jogoLocalAberto() && !jogoEnviado) itens.push("uma pelada em aberto com mudanças não enviadas");
  if (temElencoPendente()) itens.push("elenco salvo que não chegou à conta");
  if (LocalJogo.temNaoGravado()) itens.push("mudanças que não couberam na memória (estas se perdem ao fechar o app)");
  return itens;
}

/**
 * Sair não apaga nada: jogo e filas ficam nas chaves desta conta e voltam no próximo login.
 * Com pendência, tenta enviar antes e só sai com confirmação explícita.
 */
async function sairConta() {
  if (!podeSairDoElenco()) return;
  persistirCronometro(true);
  let jogoEnviado = false;
  const comPartidaAberta = LocalJogo.temPartidaAberta();
  if (pendenciasDaConta(false).length) {
    const envio = (async () => {
      await sincronizarEncerrarPendente();
      await reenviarElencoPendente();
      // Partida em andamento nunca vai no envio: continua pendente
      jogoEnviado = (await sincronizarJogoAgora()) && !comPartidaAberta;
    })().catch((err) => console.warn("[sair] Envio antes de sair falhou", err));
    // A rede pode não responder: no máximo 8 s
    await comLoading(() => Promise.race([envio, new Promise((r) => setTimeout(r, 8000))]), "Enviando antes de sair...");
    if (!getToken()) return;
  }
  const pendencias = pendenciasDaConta(jogoEnviado);
  if (
    pendencias.length &&
    !confirm(
      `Ainda não foi enviado:\n\n• ${pendencias.join("\n• ")}\n\nSe sair, fica guardado neste celular e volta quando você entrar de novo com esta conta. Sair mesmo assim?`
    )
  ) {
    return;
  }
  limparSessao();
  esquecerContaDaMemoria();
  atualizarUserBar();
  mostrarTela("tela-auth");
  toast("Você saiu");
}

document.getElementById("cfg-sair")?.addEventListener("click", (e) => {
  comTrava("sair-conta", e.currentTarget, sairConta).catch((err) => toast(err.message));
});

document.getElementById("cfg-emails-semanais")?.addEventListener("change", async (e) => {
  const ligado = !!e.currentTarget.checked;
  try {
    const data = await AuthAPI.emailPrefs({ emailsSemanais: ligado });
    const atual = getUsuario() || {};
    salvarSessao(getToken(), { ...atual, emailsSemanais: data.emailsSemanais !== false });
    toast(ligado ? "Resumo semanal ligado" : "Resumo semanal desligado");
  } catch (err) {
    e.currentTarget.checked = !ligado;
    toast(err.message);
  }
});

document.getElementById("cfg-salvar-senha")?.addEventListener("click", async () => {
  const senhaNova = document.getElementById("cfg-senha-nova")?.value || "";
  const senhaAtual = document.getElementById("cfg-senha-atual")?.value || "";
  if (senhaNova.length < 6) {
    toast("A senha nova precisa ter pelo menos 6 caracteres");
    return;
  }
  try {
    await comLoading(async () => {
      const data = await AuthAPI.alterarSenha({ senhaAtual, senhaNova });
      document.getElementById("cfg-senha-atual").value = "";
      document.getElementById("cfg-senha-nova").value = "";
      const atual = getUsuario() || {};
      salvarSessao(getToken(), { ...atual, temSenha: true });
      toast(data.message || "Senha atualizada.");
    }, "Salvando senha...");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-escolher-versao")?.addEventListener("click", async (e) => {
  await comTrava("resolver-conflito", e.currentTarget, resolverConflitoDoJogo)
    .then((aviso) => aviso && toast(aviso))
    .catch((err) => toast(err.message));
  atualizarFaixaEnvio();
});

document.getElementById("btn-continuar").addEventListener("click", async () => {
  const btn = document.getElementById("btn-continuar");
  btn.disabled = true;
  try {
    await comLoading(async () => {
      const local = jogoLocalAberto();
      const idNaConta = estado.peladaAtiva?.id;
      // Rascunho deste celular não passa na frente de outra pelada já aberta na conta
      const outraNaConta = idNaConta && String(idNaConta) !== String(local?.peladaId);
      const usarLocal = local && (!outraNaConta || (local.peladaId && LocalJogo.temTimesOuRodadas()));
      if (usarLocal && (await abrirJogoDoCelular(local.peladaId))) return;

      // Só há súmula finalizada: continuar é enviá-la, não reabrir a pelada
      if (!local && lerFilaSyncEncerrar().length) {
        await sincronizarEncerrarPendente();
        if (lerFilaSyncEncerrar().length) {
          throw new Error(`Súmula salva neste celular. ${quandoEnvia()}`);
        }
        await entrarNaHome();
        return;
      }

      // api() já tenta de novo sozinha; daqui em diante, falhou = novo toque
      const payload = await PeladaAPI.retomar().catch((err) => {
        if (!err.status) throw err;
        return null;
      });
      if (payload?.pelada?.id) {
        await aplicarRetomada(payload);
        return;
      }
      const ativa = await PeladaAPI.ativa();
      if (!ativa?.id) {
        toast("Nenhuma pelada ativa");
        document.getElementById("box-continuar").classList.add("oculto");
        return;
      }
      estado.peladaAtiva = ativa;
      await retomarPelada(ativa);
    }, "Abrindo pelada...");
  } catch (err) {
    toast(err.message || "Não deu para continuar");
  } finally {
    btn.disabled = false;
  }
});

document.getElementById("btn-config")?.addEventListener("click", () => {
  const ativa = document.querySelector(".tela.ativa");
  estado.telaAntesConfig = ativa?.id || "tela-inicio";
  ConfigApp.sincronizarTelaConfig();
  mostrarTela("tela-configuracoes");
});

document.getElementById("btn-voltar-config")?.addEventListener("click", () => {
  mostrarTela(estado.telaAntesConfig || "tela-inicio");
});

document.getElementById("btn-salvar-prefs")?.addEventListener("click", () => {
  const nome = document.getElementById("cfg-nome-pelada")?.value?.trim();
  const qtd = parseInt(document.getElementById("cfg-qtd-times")?.value, 10);
  if (!exigirQtdTimesPro(qtd)) return;
  ConfigApp.salvarPrefs({
    nomePelada: nome || "Minha pelada",
    qtdTimes: Number.isFinite(qtd) ? qtd : 2,
  });
  toast("Padrões salvos");
});

document.getElementById("btn-salvar-crono")?.addEventListener("click", () => {
  const m1 = cronoNormalizarMinutos(document.getElementById("cfg-crono1-min")?.value);
  const am = cronoNormalizarMinutos(document.getElementById("cfg-cartao-amarelo-min")?.value);
  const vm = cronoNormalizarMinutos(document.getElementById("cfg-cartao-vermelho-min")?.value);
  ConfigApp.salvarPrefs({
    crono1Minutos: m1,
    cartaoAmareloMinutos: am,
    cartaoVermelhoMinutos: vm,
  });
  aplicarDuracoesDasPrefs();
  toast("Tempos salvos");
});

async function abrirHistoricoCompleto(origem) {
  estado.telaAntesHistorico = origem || "tela-inicio";
  try {
    await comLoading(async () => {
      const peladas = await carregarHistoricoPeladas();
      renderHistoricoLista(document.getElementById("lista-historico-completo"), peladas, null, {
        mostrarApagar: true,
      });
      mostrarTela("tela-historico");
    }, "Carregando histórico...");
  } catch (err) {
    toast(err.message);
  }
}

document.getElementById("cfg-historico")?.addEventListener("click", () => {
  abrirHistoricoCompleto("tela-configuracoes");
});

document.getElementById("cfg-sumula")?.addEventListener("click", () => {
  estado.telaAntesSumula = "tela-configuracoes";
  abrirTelaSumulaManual();
});

document.getElementById("btn-ver-historico")?.addEventListener("click", () => {
  abrirHistoricoCompleto("tela-inicio");
});

document.getElementById("btn-voltar-historico")?.addEventListener("click", () => {
  mostrarTela(estado.telaAntesHistorico || "tela-inicio");
});

montarSeletorEstrelas();
ConfigApp.init();
if (typeof PlanoApp !== "undefined") PlanoApp.init();
if (typeof initRelatorioMensal === "function") initRelatorioMensal();
if (typeof FotosPremios !== "undefined") FotosPremios.init();
if (typeof PenaltisApp !== "undefined") PenaltisApp.init();
aplicarVisibilidadeCronos();
bootAuth();
registrarBotaoVoltarAndroid();
iniciarGoogleLogin();
setTimeout(() => {
  sincronizarApaguesPendentes().catch(() => {});
  sincronizarEncerrarPendente().catch(() => {});
  reenviarElencoPendente().catch(() => {});
}, 2500);

window.addEventListener("online", () => {
  sincronizarApaguesPendentes().catch(() => {});
  enviarSumulasEmSegundoPlano();
  reenviarElencoPendente().catch(() => {});
  if (temSyncJogoPendente()) console.info("[sync] Rede voltou — reenviando sync pendente");
  sincronizarJogoEmBackground();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    sincronizarJogoAgora().catch(() => {});
  }
});

window.addEventListener("pagehide", () => {
  enviarSyncKeepalive();
});
function exigirQtdTimesPro(qtd) {
  const n = Number(qtd) || 2;
  if (n <= 3) return true;
  if (typeof PlanoApp === "undefined") return true;
  return PlanoApp.exigirPro("4 e 5 times fazem parte do Pelada Oficial Pro. Faça o upgrade para liberar.");
}

async function comecarPelada() {
  const quantidadeTimes = Number(document.getElementById("qtd-times").value);
  const nome = document.getElementById("nome-pelada").value.trim();
  if (!exigirQtdTimesPro(quantidadeTimes)) return;

  const situacao = situacaoParaNovaPelada();
  if (situacao === "jogo") {
    atualizarBloqueiosDeJogo();
    toast("Continue e finalize a pelada atual antes de começar outra");
    return;
  }
  if (
    situacao === "rascunho" &&
    !confirm("Você tem uma pelada em preparação.\n\nDescartar essa pelada e começar outra?")
  ) {
    return;
  }
  if (
    situacao === "avulso" &&
    !confirm(
      `Há um jogo neste celular sem ligação com a sua conta (${(LocalJogo.obter()?.rodadasFinalizadas || []).length} rodada(s) finalizada(s)).\n\nComeçar outra pelada apaga esse jogo. Continuar?`
    )
  ) {
    return;
  }

  try {
    await comLoading(async () => {
      // Súmula ainda na fila deixa a pelada anterior aberta na conta: envia antes
      if (lerFilaSyncEncerrar().length || _envioFilaEncerrar) {
        await sincronizarEncerrarPendente();
        if (situacaoParaNovaPelada() === "jogo") {
          throw new Error("A pelada anterior voltou para Continuar. Finalize antes de começar outra.");
        }
      }
      if (situacao === "rascunho") {
        const idLocal = jogoLocalAberto()?.peladaId || null;
        const idConta = estado.peladaAtiva?.id || null;
        await descartarRascunhoNaConta(idLocal || idConta);
        if (idLocal) LocalJogo.limpar();
        estado.peladaAtiva = null;
      }

      const pelada = await criarPeladaNaConta({ nome, quantidadeTimes, importarElenco: false });
      estado.peladaId = pelada.id;
      Cofre.tentarChave(PELADA_KEY, String(pelada.id));
      const jogadores = await carregarElencoParaNovaPelada();
      LocalJogo.iniciarPeladaLocal({
        peladaId: pelada.id,
        nome: pelada.nome || nome,
        quantidadeTimes,
        revisao: pelada.revisao,
        jogadores,
      });
      limparOcultarContinuar();
      syncJogoBloqueadoPosEncerrar = false;
      const todos = await carregarCadastro();
      mostrarTela("tela-jogadores");
      const inaptos = todos.filter((j) => j.apto === false).length;
      if (todos.length) {
        toast(
          inaptos
            ? `Elenco carregado: ${todos.length} · ${inaptos} inapto(s)`
            : `Elenco carregado: ${todos.length} pessoa(s)`
        );
      } else {
        toast("Pelada criada — cadastre os jogadores e sorteie os times");
      }
    }, "Criando pelada...");
  } catch (err) {
    // 409: a conta tem pelada aberta que esta tela não conhecia. A Home passa a mostrar Continuar.
    if (err.status === 409) await entrarNaHome();
    const sumulaNaFila = err.status === 409 && lerFilaSyncEncerrar().length;
    toast(
      sumulaNaFila
        ? "A súmula da pelada anterior ainda está indo para a conta. Tente de novo em instantes."
        : err.message
    );
  }
}

document.getElementById("form-nova-pelada").addEventListener("submit", (e) => {
  e.preventDefault();
  comTrava("nova-pelada", e.currentTarget.querySelector('[type="submit"]'), comecarPelada).catch((err) =>
    toast(err.message)
  );
});

function ligarFormCadastro(formId, inputId, goleiro) {
  document.getElementById(formId).addEventListener("submit", (e) => {
    e.preventDefault();
    comTrava("adicionar-jogador", e.currentTarget.querySelector('[type="submit"]'), async () => {
      const input = document.getElementById(inputId);
      LocalJogo.adicionarJogador({
        nome: input.value.trim(),
        estrelas: goleiro ? 0 : estado.estrelasSelecionadas,
        goleiro,
      });
      input.value = "";
      await carregarCadastro();
      toast(`${goleiro ? "Goleiro" : "Jogador"} adicionado nesta pelada`);
    }).catch((err) => toast(err.message));
  });
}
ligarFormCadastro("form-jogador", "nome-jogador", false);
ligarFormCadastro("form-goleiro", "nome-goleiro", true);

document.getElementById("lista-jogadores").addEventListener("click", async (e) => {
  const aptoBtn = e.target.closest("[data-apto-id]");
  if (aptoBtn) {
    try {
      await alternarApto(aptoBtn.dataset.aptoId, aptoBtn.dataset.apto === "true");
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  const editar = e.target.closest("[data-editar-id]");
  if (editar) {
    try {
      await editarJogador(editar.dataset.editarId);
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  const btn = e.target.closest("[data-apagar-id]");
  if (!btn) return;
  try {
    await apagarJogador(btn.dataset.apagarId);
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("lista-goleiros").addEventListener("click", async (e) => {
  const aptoBtn = e.target.closest("[data-apto-id]");
  if (aptoBtn) {
    try {
      await alternarApto(aptoBtn.dataset.aptoId, aptoBtn.dataset.apto === "true");
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  const editar = e.target.closest("[data-editar-id]");
  if (editar) {
    try {
      await editarJogador(editar.dataset.editarId);
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  const btn = e.target.closest("[data-apagar-id]");
  if (!btn) return;
  try {
    await apagarJogador(btn.dataset.apagarId);
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-voltar-jogadores").addEventListener("click", async () => {
  try {
    if (LocalJogo.temRodadasOuPartida()) {
      atualizarBloqueiosDeJogo();
      toast("A pelada já tem partidas. Não dá para voltar aos jogadores.");
      return;
    }
    if (!confirm("Voltar aos jogadores?\n\nOs times ficam como estão até você sortear de novo.")) return;
    await carregarCadastro();
    mostrarTela("tela-jogadores");
    toast("Pode editar, apagar ou marcar inapto — depois sorteie de novo");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-voltar-classificacao")?.addEventListener("click", () => {
  if (estado.partidaAtual) voltarParaRodadaAtual();
  else irParaClassificacao().catch((err) => toast(err.message));
});

document.getElementById("btn-cancelar-pelada")?.addEventListener("click", (e) => {
  comTrava("cancelar-pelada", e.currentTarget, cancelarPeladaEmCadastro).catch((err) =>
    toast(`${err.message || "Não deu para cancelar"} — a pelada continua salva`)
  );
});

/** Descarta a pelada em preparação. O celular só esquece depois que a conta confirmar. */
async function cancelarPeladaEmCadastro() {
  if (LocalJogo.temTimesOuRodadas()) {
    atualizarBloqueiosDeJogo();
    toast("Esta pelada já tem times. Use Finalizar pelada.");
    return;
  }
  const ok = confirm(
    "Cancelar esta pelada?\n\nEla não fica no histórico. O elenco da sua conta continua salvo."
  );
  if (!ok) return;

  const peladaId = peladaIdDoJogoLocal();
  await comLoading(() => descartarRascunhoNaConta(peladaId), "Cancelando...");

  LocalJogo.limpar();
  estado.peladaId = null;
  estado.peladaAtiva = null;
  estado.partidaAtual = null;
  estado.times = [];
  limparOcultarContinuar();
  localStorage.removeItem(PELADA_KEY);
  estado.historicoPeladas = (estado.historicoPeladas || []).filter((p) => Number(p.id) !== Number(peladaId));

  await entrarNaHome();
  toast("Pelada cancelada");
}

document.getElementById("btn-tabela-ao-vivo")?.addEventListener("click", () => {
  abrirTabelaAoVivo();
});

document.getElementById("btn-voltar-rodada-atual")?.addEventListener("click", () => {
  voltarParaRodadaAtual();
});

document.getElementById("btn-crono-toggle")?.addEventListener("click", () => {
  iniciarOuPausarCrono(0);
});

document.getElementById("btn-crono-reset")?.addEventListener("click", () => {
  reiniciarCronometro(0);
});

document.getElementById("btn-voltar-times-class")?.addEventListener("click", async () => {
  try {
    const times = LocalJogo.listarTimes();
    estado.times = times;
    renderTimes(times);
    mostrarTela("tela-times");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-voltar-inicio-fim")?.addEventListener("click", async () => {
  await entrarNaHome();
});

document.getElementById("btn-sortear").addEventListener("click", async () => {
  try {
    await comLoading(() => sortearTimes(), "Sorteando times...");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("nav-home")?.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-nav]");
  if (!btn || btn.dataset.nav === telaAtivaId()) return;
  try {
    if (btn.dataset.nav === "tela-elenco") {
      await abrirTelaElenco();
      window.scrollTo(0, 0);
      atualizarNavHomePresa();
      return;
    }
    if (!podeSairDoElenco()) return;
    await entrarNaHome();
    window.scrollTo(0, 0);
    atualizarNavHomePresa();
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("form-elenco-jogador")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("elenco-nome-jogador");
  if (adicionarNoElencoEdicao({ nome: input.value, estrelas: estado.estrelasElenco, goleiro: false })) {
    input.value = "";
  }
});

document.getElementById("form-elenco-goleiro")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("elenco-nome-goleiro");
  if (adicionarNoElencoEdicao({ nome: input.value, goleiro: true })) {
    input.value = "";
  }
});

["elenco-lista-jogadores", "elenco-lista-goleiros"].forEach((id) => {
  document.getElementById(id)?.addEventListener("click", (e) => {
    acaoListaElenco(e).catch((err) => toast(err.message));
  });
});

document.getElementById("btn-salvar-elenco")?.addEventListener("click", () => {
  salvarElencoEdicao().catch((err) => toast(err.message));
});

document.getElementById("btn-salvar-times")?.addEventListener("click", async () => {
  try {
    await salvarTimesTemporariamente();
  } catch (err) {
    toast(err.message || "Não deu para salvar os times");
  }
});

document.getElementById("btn-re-sortear").addEventListener("click", async () => {
  try {
    await comLoading(() => sortearTimes(), "Sorteando de novo...");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("grade-times").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-acao]");
  if (!btn) return;
  const timeId = btn.dataset.timeId;
  try {
    if (btn.dataset.acao === "renomear") await renomearTime(timeId);
    if (btn.dataset.acao === "goleiro") await trocarGoleiroTime(timeId);
    if (btn.dataset.acao === "mover") {
      await escolherTimeParaMover(btn.dataset.jogadorId, btn.dataset.timeOrigem);
    }
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-ir-partida").addEventListener("click", async () => {
  try {
    await iniciarPartidaComEscolha();
  } catch (err) {
    toast(err.message);
  }
});

document.querySelectorAll(".acoes-evento [data-evento]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    if (btn.disabled) return;
    const botoes = [...document.querySelectorAll(".acoes-evento [data-evento]")];
    botoes.forEach((b) => {
      b.disabled = true;
    });
    try {
      await registrarEventoAoVivo(btn.dataset.evento);
    } catch (err) {
      toast(err.message);
    } finally {
      botoes.forEach((b) => {
        b.disabled = false;
      });
    }
  });
});

document.getElementById("btn-finalizar-partida").addEventListener("click", async () => {
  const btn = document.getElementById("btn-finalizar-partida");
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    await finalizarPartidaAtual();
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById("lista-eventos").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-apagar-evento]");
  if (!btn) return;
  try {
    await apagarEventoDaPartida(btn.dataset.apagarEvento);
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-cancelar-partida-atual").addEventListener("click", async () => {
  try {
    await cancelarPartidaAtual();
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("lista-partidas-corrigir").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-cancelar-partida]");
  if (!btn) return;
  try {
    await cancelarPartidaPorId(btn.dataset.cancelarPartida);
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-salvar-atraso-fim").addEventListener("click", async () => {
  try {
    await salvarAtraso("-fim");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("btn-nova-rodada").addEventListener("click", async () => {
  try {
    await iniciarPartidaComEscolha();
  } catch (err) {
    toast(err.message || "Não deu para abrir a partida — tente de novo");
  }
});

const botoesFinalizarPelada = ["btn-encerrar-pelada-2", "btn-encerrar-pelada-times"].map((id) =>
  document.getElementById(id)
);
botoesFinalizarPelada.forEach((btn) =>
  btn?.addEventListener("click", async () => {
    try {
      // O envio fica fora da trava: rede lenta não pode segurar o botão
      const temSumulaParaEnviar = await comTrava("finalizar-pelada", botoesFinalizarPelada, encerrarPelada);
      if (temSumulaParaEnviar) await sincronizarEncerrarPendente();
    } catch (err) {
      toast(err.message);
    }
  })
);

document.getElementById("btn-nova-pelada").addEventListener("click", async () => {
  localStorage.removeItem(PELADA_KEY);
  estado.peladaId = null;
  estado.times = [];
  estado.goleiros = [];
  estado.partidaAtual = null;
  estado.resumoAtual = null;
  const eraManual = estado.sumulaManual;
  estado.sumulaManual = false;
  const boxAtraso = document.getElementById("box-atraso-fim");
  if (boxAtraso) boxAtraso.classList.remove("oculto");
  if (eraManual && !getUsuario()) {
    mostrarTela("tela-auth");
    return;
  }
  await entrarNaHome();
});

document.getElementById("btn-pdf")?.addEventListener("click", async () => {
  try {
    await baixarPdfResumo();
  } catch (err) {
    toast(err.message || "Não foi possível gerar o PDF");
  }
});

function abrirTelaSumulaManual() {
  if (!podeSumulaManual()) {
    toast("Essa ferramenta não está disponível nesta conta");
    return;
  }
  estado.telaAntesSumula = estado.telaAntesSumula || "tela-inicio";
  const ta = document.getElementById("texto-sumula-manual");
  if (ta && !ta.value.trim()) ta.value = EXEMPLO_SUMULA;
  mostrarTela("tela-sumula-manual");
}

function gerarSumulaManualAgora() {
  if (!podeSumulaManual()) {
    toast("Essa ferramenta não está disponível nesta conta");
    return;
  }
  try {
    const texto = document.getElementById("texto-sumula-manual").value;
    const resumo = montarResumoDeTexto(texto);
    estado.resumoAtual = resumo;
    estado.sumulaManual = true;
    const boxAtraso = document.getElementById("box-atraso-fim");
    if (boxAtraso) boxAtraso.classList.add("oculto");
    renderResumoOficial(resumo);
    mostrarTela("tela-fim");
    toast("Súmula pronta — baixe o PDF");
  } catch (err) {
    toast(err.message || "Não deu para ler o texto");
  }
}

document.getElementById("btn-sumula-voltar")?.addEventListener("click", () => {
  mostrarTela(estado.telaAntesSumula || "tela-inicio");
});
document.getElementById("btn-sumula-exemplo")?.addEventListener("click", () => {
  document.getElementById("texto-sumula-manual").value = EXEMPLO_SUMULA;
  toast("Exemplo da pelada de 20/07 carregado");
});
document.getElementById("btn-sumula-gerar")?.addEventListener("click", gerarSumulaManualAgora);

document.getElementById("modal-fechar").addEventListener("click", cancelarModalPendente);
document.getElementById("modal-fundo").addEventListener("click", cancelarModalPendente);
