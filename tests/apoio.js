const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const js = (nome) => fs.readFileSync(path.join(__dirname, "../frontend/js", nome), "utf8");

/** localStorage com cota (em caracteres, chave + valor), como no navegador. */
function memoria(inicial = {}) {
  const dados = new Map(Object.entries(inicial));
  const uso = () => [...dados].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    cota: Infinity,
    uso,
    chaves: () => [...dados.keys()].sort(),
    get length() {
      return dados.size;
    },
    key: (i) => [...dados.keys()][i] ?? null,
    getItem: (k) => (dados.has(k) ? dados.get(k) : null),
    setItem(k, v) {
      const valor = String(v);
      const atual = dados.has(k) ? k.length + dados.get(k).length : 0;
      if (uso() - atual + k.length + valor.length > this.cota) {
        const err = new Error("cota");
        err.name = "QuotaExceededError";
        throw err;
      }
      dados.set(k, valor);
    },
    removeItem: (k) => dados.delete(k),
  };
}

function elemento(id = "") {
  const classes = new Set();
  const el = {
    id,
    dataset: {},
    style: {},
    value: "",
    textContent: "",
    innerHTML: "",
    disabled: false,
    ouvintes: {},
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      contains: (c) => classes.has(c),
      toggle(c, sim = !classes.has(c)) {
        if (sim) classes.add(c);
        else classes.delete(c);
        return sim;
      },
    },
    addEventListener(tipo, fn) {
      (el.ouvintes[tipo] ||= []).push(fn);
    },
    querySelector: () => elemento(),
    querySelectorAll: () => [],
    closest: () => null,
    appendChild() {},
    setAttribute() {},
    removeAttribute() {},
    focus() {},
  };
  return el;
}

/** Contexto de navegador mínimo. `fetch` padrão: sem rede. */
function novoContexto({ storage = memoria(), usuario = { id: 1, nome: "Ana" } } = {}) {
  const elementos = new Map();
  const porSeletor = new Map();
  const ouvintes = {};
  const doc = {
    visibilityState: "visible",
    getElementById(id) {
      if (!elementos.has(id)) elementos.set(id, elemento(id));
      return elementos.get(id);
    },
    createElement: () => elemento(),
    querySelector: (sel) =>
      sel === ".tela.ativa"
        ? [...elementos.values()].find((e) => String(e.id).startsWith("tela-") && e.classList.contains("ativa")) || null
        : porSeletor.get(sel) || porSeletor.set(sel, elemento()).get(sel),
    querySelectorAll: (sel) => (sel === ".tela" ? [...elementos.values()].filter((e) => String(e.id).startsWith("tela-")) : []),
    addEventListener: (tipo, fn) => (ouvintes[tipo] ||= []).push(fn),
  };
  const c = {
    localStorage: storage,
    sessionStorage: memoria(),
    location: { hostname: "localhost", protocol: "http:", recarregou: 0, reload: () => c.location.recarregou++ },
    navigator: { onLine: true },
    document: doc,
    addEventListener: (tipo, fn) => (ouvintes[tipo] ||= []).push(fn),
    ouvintes,
    // Falhas esperadas escrevem no console do app; os testes conferem o resultado, não o log
    console: { log() {}, info() {}, warn() {}, error() {} },
    // Temporizadores do app não rodam sozinhos (avisos e reenvios agendados)
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    AbortController,
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
    confirmacoes: [],
    resposta: true,
    confirm(texto) {
      c.confirmacoes.push(texto);
      return c.resposta;
    },
  };
  c.window = c;
  vm.createContext(c);
  if (usuario) entrar(c, usuario, false);
  return c;
}

/** Grava a sessão direto (sem passar pelo app) ou pelo caminho real do login. */
function entrar(c, usuario, peloApp = true) {
  if (peloApp) {
    c.__u = usuario;
    vm.runInContext("salvarSessao('token-' + __u.id, __u); prepararContaNoCelular(__u);", c);
  } else {
    c.localStorage.setItem("pelada_token", `token-${usuario.id}`);
    c.localStorage.setItem("pelada_usuario", JSON.stringify(usuario));
  }
}

const rodar = (c, codigo) => vm.runInContext(codigo, c);

function carregarJogo(opcoes) {
  const c = novoContexto(opcoes);
  rodar(c, js("api.js"));
  rodar(c, js("local-jogo.js"));
  return { c, jogo: rodar(c, "LocalJogo"), cofre: rodar(c, "Cofre"), storage: c.localStorage };
}

/**
 * App reaberto depois de um force-stop: só sobrou o `storage`, e o boot roda já com a sessão.
 * `api` é código que troca chamadas de PeladaAPI antes do boot; os avisos ficam em `toasts`.
 */
async function reabrirApp({ storage, api = "", capacitor } = {}) {
  const c = novoContexto({ storage, usuario: null });
  if (capacitor) c.Capacitor = capacitor;
  rodar(c, `var ConfigApp = { init() {}, lerPrefs: () => ({}) }; var tabelaBrasileirao = () => '';
    var resumos = []; var renderResumoOficial = (x) => resumos.push(x); var toasts = [];`);
  rodar(c, js("api.js"));
  rodar(c, js("local-jogo.js"));
  rodar(c, api);
  rodar(c, js("app.js").replace("function toast(mensagem) {", "function toast(mensagem) {\n  toasts.push(mensagem);"));
  const t = { c, r: (codigo) => rodar(c, codigo), storage: c.localStorage };
  // Tela logo na abertura, antes de qualquer resposta da rede
  t.telaInicial = t.r("telaAtivaId()");
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  return t;
}

/** App inteiro. O boot roda sem sessão; o teste entra depois, pelo caminho do login. */
function carregarApp({ storage, usuario = { id: 1, nome: "Ana" } } = {}) {
  const c = novoContexto({ storage, usuario: null });
  rodar(c, "var ConfigApp = { init() {}, lerPrefs: () => ({}) }; var renderResumoOficial = () => {}; var tabelaBrasileirao = () => '';");
  ["api.js", "local-jogo.js", "app.js"].forEach((nome) => rodar(c, js(nome)));
  rodar(c, "var toasts = []; toast = (m) => toasts.push(m);");
  if (usuario) entrar(c, usuario);
  return { c, r: (codigo) => rodar(c, codigo), storage: c.localStorage };
}

module.exports = { js, memoria, novoContexto, entrar, rodar, carregarJogo, carregarApp, reabrirApp };
