/**
 * Comunicação com o backend Spring Boot + token JWT.
 *
 * A sessão fica no celular. Só desloga se o token estiver de fato inválido
 * (não por Render acordando / rede instável).
 */
const API_BASE_PROD = "https://147.15.38.121.sslip.io/api";

function isAppNativo() {
  try {
    return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function"
      ? window.Capacitor.isNativePlatform()
      : false);
  } catch (_) {
    return false;
  }
}

const API_BASE =
  localStorage.getItem("pelada_api") ||
  (isAppNativo()
    ? API_BASE_PROD
    : ["localhost", "127.0.0.1"].includes(location.hostname)
      ? "http://localhost:8080/api"
      : API_BASE_PROD);
const TOKEN_KEY = "pelada_token";
const USER_KEY = "pelada_usuario";
const PELADA_KEY = "peladaId";

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function getUsuario() {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

/** Quem usou este celular por último. Sobrevive ao logout: é o que diz de quem são os dados antigos. */
const DONO_KEY = "pelada_usuario_id_ativo";

/**
 * Armazenamento por conta: cada chave vira `<base>_u_<usuario.id>`.
 * Regra geral: nada que não foi lido ou confirmado é apagado; o que não dá para ler vai para a quarentena.
 */
const Cofre = (() => {
  /** Chaves que eram globais. As "dicas" só ajustam a tela e podem ser refeitas. */
  const DADOS = ["pelada_jogo_local_v4", "pelada_jogo_local_v3", "pelada_sync_encerrar_pendente"];
  const DICAS = [
    "pelada_apagar_pendente",
    "pelada_sync_jogo_pendente",
    "pelada_ids_encerradas_local",
    "pelada_ocultar_continuar",
    "pelada_snapshot_confirmado_ids",
    "pelada_criar_chave",
    "pelada_religar_chave",
    "pelada_retomada",
  ];
  const SEM_DONO = "_sem_dono";
  const QUARENTENA = "pelada_quarentena_u_";
  /** Conteúdo ilegível que não coube na quarentena: ninguém grava por cima. */
  const bloqueadas = new Set();

  function conta() {
    const id = getUsuario()?.id;
    return id == null || id === "" ? null : String(id);
  }

  function chave(base, dono = conta()) {
    return dono ? `${base}_u_${dono}` : null;
  }

  function donoDosLegados() {
    return localStorage.getItem(DONO_KEY) || conta();
  }

  function avisar(tipo, motivo) {
    if (typeof aoProblemaDeArmazenamento === "function") aoProblemaDeArmazenamento(tipo, motivo);
  }

  function escreverConfirmando(nome, valor) {
    localStorage.setItem(nome, valor);
    if (localStorage.getItem(nome) !== valor) throw new Error("Gravação não confirmada");
  }

  /**
   * Troca o conteúdo de `origem` por `resto` e guarda `valor` em `destino`. Se não couber em
   * dobro, libera a origem antes de copiar; se ainda assim falhar, devolve tudo como estava.
   */
  function transferir(origem, destino, valor, resto = null) {
    const original = localStorage.getItem(origem);
    const deixarResto = () =>
      resto === null ? localStorage.removeItem(origem) : escreverConfirmando(origem, resto);
    try {
      escreverConfirmando(destino, valor);
      deixarResto();
      return true;
    } catch (_) {
      try {
        localStorage.removeItem(destino);
        deixarResto();
        escreverConfirmando(destino, valor);
        return true;
      } catch (err) {
        localStorage.removeItem(destino);
        if (original !== null) localStorage.setItem(origem, original);
        console.error("[armazenamento] Sem espaço para mover", origem, err);
        return false;
      }
    }
  }

  /** Chave da conta ou, se a migração não coube, a global. */
  function ondeEsta(base, dono) {
    const nome = chave(base, dono);
    return localStorage.getItem(nome) === null && localStorage.getItem(base) !== null ? base : nome;
  }

  const nomeQuarentena = (base, motivo, dono) =>
    `${QUARENTENA}${dono || "sem_dono"}__${base}__${motivo}__${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  /** Cópia extra na quarentena, sem mexer no que está em uso. Devolve false se não coube. */
  function guardarCopia(base, valor, motivo) {
    const destino = nomeQuarentena(base, motivo, conta());
    try {
      escreverConfirmando(destino, valor);
    } catch (_) {
      localStorage.removeItem(destino);
      return false;
    }
    avisar("quarentena", motivo);
    return true;
  }

  /** Guarda `ruim` como estava. Devolve false (e bloqueia a chave) se não houve espaço. */
  function quarentenar(base, { ruim, motivo, resto = null, dono = conta(), origem = ondeEsta(base, dono) }) {
    const destino = nomeQuarentena(base, motivo, dono);
    const ok = transferir(origem, destino, ruim, resto);
    if (ok) bloqueadas.delete(origem);
    else bloqueadas.add(origem);
    console.error(`[armazenamento] ${base}: ${motivo}`, ok ? `guardado em ${destino}` : "sem espaço para a cópia");
    avisar(ok ? "quarentena" : "cota", motivo);
    return ok;
  }

  /** Migração controlada: a chave global vai para o dono conhecido, nunca para quem acabou de entrar. */
  function isolarLegado(base) {
    const raw = localStorage.getItem(base);
    if (raw === null) return;
    const dono = donoDosLegados();
    const dica = DICAS.includes(base);
    if (!dono && dica) {
      localStorage.removeItem(base);
      return;
    }
    const destino = dono ? chave(base, dono) : base + SEM_DONO;
    const atual = localStorage.getItem(destino);
    if (atual === null) transferir(base, destino, raw);
    else if (atual === raw || dica) localStorage.removeItem(base);
    else quarentenar(base, { ruim: raw, motivo: "conflito", dono, origem: base });
  }

  function isolarLegados() {
    [...DADOS, ...DICAS].forEach(isolarLegado);
  }

  /** Se a migração não coube, lê a chave global, mas só quando ela é desta conta. */
  function ler(base, dono = conta()) {
    if (!dono) return null;
    isolarLegado(base);
    const raw = localStorage.getItem(chave(base, dono));
    if (raw !== null) return raw;
    return donoDosLegados() === dono ? localStorage.getItem(base) : null;
  }

  /** Lança erro se não gravou. O valor anterior continua intacto. */
  function gravar(base, valor, { dono = conta(), avisarFalha = true } = {}) {
    if (!dono) throw new Error("Entre na conta para salvar neste celular");
    const nome = chave(base, dono);
    try {
      if (bloqueadas.has(nome) || bloqueadas.has(base)) throw new Error("Conteúdo danificado ainda sem cópia");
      escreverConfirmando(nome, valor);
    } catch (err) {
      console.error("[armazenamento] Não gravou", nome, err);
      if (avisarFalha) avisar("cota");
      throw new Error("Memória do celular cheia: não deu para salvar. Libere espaço e tente de novo.");
    }
    if (donoDosLegados() === dono) localStorage.removeItem(base);
  }

  /** Pelo nome completo da chave. Lança erro se não gravou. */
  function gravarChave(nome, valor) {
    if (!tentarChave(nome, valor)) throw new Error("Memória do celular cheia: não deu para salvar. Libere espaço e tente de novo.");
  }

  /** Para dados que não podem travar a tela: avisa e devolve false se não coube. */
  function tentar(base, valor, dono = conta()) {
    try {
      gravar(base, valor, { dono });
      return true;
    } catch (_) {
      return false;
    }
  }

  function tentarChave(nome, valor) {
    try {
      localStorage.setItem(nome, valor);
      return true;
    } catch (err) {
      console.error("[armazenamento] Não gravou", nome, err);
      avisar("cota");
      return false;
    }
  }

  function remover(base, dono = conta()) {
    if (!dono) return;
    const nome = chave(base, dono);
    if (bloqueadas.has(nome) || bloqueadas.has(base)) return;
    localStorage.removeItem(nome);
    if (donoDosLegados() === dono) localStorage.removeItem(base);
  }

  /** Lista em JSON. Ilegível: quarentena (ou recomeça, se for só dica de tela). */
  function lerLista(base, dono = conta()) {
    const raw = ler(base, dono);
    if (raw === null) return [];
    try {
      const lista = JSON.parse(raw);
      if (Array.isArray(lista)) return lista;
    } catch (_) {
      /* tratado abaixo */
    }
    if (DICAS.includes(base)) remover(base, dono);
    else quarentenar(base, { ruim: raw, motivo: "corrompido", dono });
    return [];
  }

  function listarQuarentena(dono = conta()) {
    if (!dono) return [];
    const prefixo = `${QUARENTENA}${dono}__`;
    const nomes = [];
    for (let i = 0; i < localStorage.length; i++) {
      const nome = localStorage.key(i);
      if (nome?.startsWith(prefixo)) nomes.push(nome);
    }
    return nomes.sort().map((nome) => {
      const [base, motivo] = nome.slice(prefixo.length).split("__");
      return { nome, base, motivo, conteudo: localStorage.getItem(nome) };
    });
  }

  function lerSemDono(base) {
    return localStorage.getItem(base + SEM_DONO);
  }

  /** Só chamar depois que o servidor confirmar que a pelada é desta conta. */
  function adotarSemDono(base, dono = conta()) {
    const raw = lerSemDono(base);
    if (raw === null || !dono) return false;
    if (localStorage.getItem(chave(base, dono)) === null) {
      return transferir(base + SEM_DONO, chave(base, dono), raw);
    }
    quarentenar(base, { ruim: raw, motivo: "conflito", dono, origem: base + SEM_DONO });
    return false;
  }

  return {
    DADOS,
    conta,
    chave,
    ler,
    lerLista,
    gravar,
    tentar,
    tentarChave,
    gravarChave,
    remover,
    quarentenar,
    guardarCopia,
    listarQuarentena,
    isolarLegados,
    lerSemDono,
    adotarSemDono,
  };
})();

function salvarSessao(token, usuario) {
  // Resposta atrasada depois do logout não pode recriar a sessão
  if (!token) return;
  // Antes de trocar de usuário: o que está nas chaves antigas é de quem estava aqui
  Cofre.isolarLegados();
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(usuario));
}

/** Encerra a sessão. Jogo, filas e marcador de dono ficam: pertencem à conta que saiu. */
function limparSessao() {
  Cofre.isolarLegados();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(PELADA_KEY);
  // Backup legado compartilhado — nunca deve sobreviver a logout
  localStorage.removeItem("pelada_elenco_conta_local");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function forcarLogout(mensagem) {
  limparSessao();
  if (typeof mostrarTela === "function") {
    mostrarTela("tela-auth");
  }
  if (typeof atualizarUserBar === "function") {
    atualizarUserBar();
  }
  throw new Error(mensagem || "Faça login para continuar");
}

/** Erro com o status HTTP: quem chama separa recusa definitiva (4xx) de rede/servidor fora. */
function erroHttp(mensagem, status, texto) {
  const err = new Error(mensagem);
  err.status = status;
  try {
    // Só os erros que a tela trata de forma própria têm código (ex.: REVISAO_CONFLITO)
    err.codigo = JSON.parse(texto).codigo;
  } catch (_) {
    /* sem corpo em JSON */
  }
  return err;
}

function novaChaveIdempotencia() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

function pareceServidorAcordando(resposta, corpoTexto) {
  if ([502, 503, 504].includes(resposta.status)) return true;
  if (resposta.status === 404) {
    const ct = resposta.headers.get("content-type") || "";
    if (!ct.includes("json") && (corpoTexto || "").trim() === "Not Found") return true;
  }
  return false;
}

/** Sem resposta completa nesse tempo, o pedido é cancelado e conta como falha de rede. */
const LIMITE_RESPOSTA_MS = 20000;

/** fetch com limite de tempo; o corpo também precisa chegar dentro dele. Falha de rede nunca tem `status`. */
async function pedir(url, opcoes, limiteMs = LIMITE_RESPOSTA_MS) {
  const controle = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controle ? setTimeout(() => controle.abort(), limiteMs) : null;
  try {
    const resposta = await fetch(url, controle ? { ...opcoes, signal: controle.signal } : opcoes);
    const texto = resposta.status === 204 ? "" : await resposta.text();
    return { resposta, texto };
  } catch (_) {
    const esgotou = !!controle?.signal.aborted;
    const err = new Error(esgotou ? "O servidor demorou para responder. Tente de novo." : "Sem conexão com o servidor");
    err.tempoEsgotado = esgotou;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Confirma se o token ainda vale (chamada leve).
 * Rede/servidor dormindo → assume que ainda vale (não desloga).
 */
async function sessaoAindaValida() {
  const token = getToken();
  if (!token) return false;
  try {
    const { resposta } = await pedir(`${API_BASE}/peladas/ativa`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Pelada-Client": isAppNativo() ? "android" : "web",
      },
    });
    if (resposta.status === 401 || resposta.status === 403) {
      return false;
    }
    // 502/503/404 plain = Render reiniciando — mantém sessão
    if ([502, 503, 504, 404].includes(resposta.status)) {
      return true;
    }
    return true;
  } catch (_) {
    return true;
  }
}

function mensagemDeErro(resposta, texto) {
  const padrao = `Erro HTTP ${resposta.status}`;
  try {
    const erro = JSON.parse(texto);
    return erro.message || erro.error || padrao;
  } catch (_) {
    return texto && texto.length < 160 ? texto : padrao;
  }
}

function ehRotaPublica(caminho) {
  const p = String(caminho || "");
  return (
    p.startsWith("/auth/") ||
    p === "/planos" ||
    p.startsWith("/assinatura/webhook") ||
    p === "/health" ||
    p === "/debug-auth"
  );
}

function erroContaMudou() {
  return new Error(getToken() ? "A conta mudou durante o envio" : "Faça login para continuar");
}

async function api(caminho, opcoes = {}) {
  const maxTentativas = opcoes.retry === false ? 1 : 6;
  let ultimoErro = null;
  let esgotados = 0;
  const rotaPublica = ehRotaPublica(caminho);
  // O pedido inteiro (com as novas tentativas) pertence à conta que o iniciou
  const token = getToken();
  const contaMudou = () => !rotaPublica && getToken() !== token;

  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    if (contaMudou()) throw erroContaMudou();
    let resposta;
    let texto;
    try {
      const headers = {
        "Content-Type": "application/json",
        "X-Pelada-Client": isAppNativo() ? "android" : "web",
        ...(opcoes.headers || {}),
      };
      if (token && !rotaPublica) {
        headers.Authorization = `Bearer ${token}`;
      }

      const fetchOpts = { ...opcoes, headers };
      delete fetchOpts.retry;
      delete fetchOpts.limiteMs;

      ({ resposta, texto } = await pedir(`${API_BASE}${caminho}`, fetchOpts, opcoes.limiteMs));
    } catch (err) {
      ultimoErro = err;
      if (err.tempoEsgotado) esgotados += 1;
      // Servidor travado: uma nova tentativa basta, senão a tela esperaria minutos
      if (tentativa < maxTentativas && esgotados < 2) {
        await sleep(1200 * tentativa);
        continue;
      }
      throw ultimoErro;
    }

    if (contaMudou()) throw erroContaMudou();

    if (resposta.status === 401 || resposta.status === 403) {
      const mensagem = mensagemDeErro(resposta, texto);
      if (rotaPublica || !getToken()) {
        throw new Error(mensagem);
      }
      const valida = await sessaoAindaValida();
      if (contaMudou()) throw erroContaMudou();
      if (!valida) {
        forcarLogout("Sessão expirada. Entre de novo: o que estava neste celular continua guardado.");
      }
      throw erroHttp(mensagem || "Conexão oscilou. Toque de novo em Continuar.", resposta.status);
    }

    if ([502, 503, 504].includes(resposta.status) && tentativa < maxTentativas) {
      await sleep(2000 * tentativa);
      continue;
    }

    if (!resposta.ok) {
      const acordando = pareceServidorAcordando(resposta, texto);
      if (acordando && tentativa < maxTentativas) {
        await sleep(2000 * tentativa);
        continue;
      }
      // 404 do proxy não é "pelada não existe"
      throw erroHttp(mensagemDeErro(resposta, texto), acordando ? 503 : resposta.status, texto);
    }

    if (!texto) {
      return null;
    }
    return JSON.parse(texto);
  }

  throw ultimoErro || new Error("Servidor indisponível. Tente de novo.");
}

/** Sync e elenco passam por uma fila única: nunca há duas gravações em voo. */
let _filaMutacaoSync = Promise.resolve();
let _mutacoesSyncPendentes = 0;

function emFilaMutacaoSync(fn) {
  _mutacoesSyncPendentes++;
  // Esperou na fila e a conta mudou: não envia dados de uma conta com o login de outra
  const token = getToken();
  const tarefa = () => {
    if (getToken() !== token) throw erroContaMudou();
    return fn();
  };
  const run = _filaMutacaoSync.then(tarefa, tarefa).finally(() => {
    _mutacoesSyncPendentes--;
  });
  _filaMutacaoSync = run.catch(() => {});
  return run;
}

function temMutacaoSyncEmVoo() {
  return _mutacoesSyncPendentes > 0;
}

const AuthAPI = {
  cadastro: (dados) => api("/auth/cadastro", { method: "POST", body: JSON.stringify(dados), retry: false }),
  login: (dados) => api("/auth/login", { method: "POST", body: JSON.stringify(dados), retry: false }),
  google: (dados) => api("/auth/google", { method: "POST", body: JSON.stringify(dados), retry: false }),
  esqueciSenha: (dados) => api("/auth/esqueci-senha", { method: "POST", body: JSON.stringify(dados), retry: false }),
  tokenRedefinicao: (token) => api(`/auth/redefinir-senha?token=${encodeURIComponent(token)}`, { retry: false }),
  redefinirSenha: (dados) => api("/auth/redefinir-senha", { method: "POST", body: JSON.stringify(dados), retry: false }),
  alterarSenha: (dados) => api("/me/senha", { method: "POST", body: JSON.stringify(dados), retry: false }),
  emailPrefs: (dados) => api("/me/email-prefs", { method: "POST", body: JSON.stringify(dados), retry: false }),
  me: () => api("/me"),
};

const PeladaAPI = {
  /** Sem retry automático; reenviar com a mesma chave devolve a mesma pelada. */
  criar: (dados, chaveIdempotencia) =>
    api("/peladas", {
      method: "POST",
      body: JSON.stringify(dados),
      headers: chaveIdempotencia ? { "Idempotency-Key": chaveIdempotencia } : {},
      retry: false,
    }),
  listarMinhas: () => api("/peladas"),
  ativa: () => api("/peladas/ativa"),
  retomar: () => api("/peladas/ativa/retomar"),
  buscar: (id) => api(`/peladas/${id}`),
  adicionarJogador: (peladaId, dados) =>
    api(`/peladas/${peladaId}/jogadores`, { method: "POST", body: JSON.stringify(dados) }),
  atualizarJogador: (peladaId, jogadorId, dados) =>
    api(`/peladas/${peladaId}/jogadores/${jogadorId}`, {
      method: "PATCH",
      body: JSON.stringify(dados),
    }),
  listarJogadores: async (peladaId) => {
    try {
      return await api(`/peladas/${peladaId}/jogadores`);
    } catch (err) {
      if (!err.status) throw err;
      // Fallback se /jogadores falhar (proxy/rota instável)
      return api(`/peladas/${peladaId}/atletas`);
    }
  },
  listarElenco: () => api("/peladas/elenco"),
  recuperarElenco: () => api("/peladas/elenco/recuperar", { method: "POST", body: "{}" }),
  salvarElenco: (itens) =>
    emFilaMutacaoSync(() =>
      api("/peladas/elenco", { method: "POST", body: JSON.stringify(itens), retry: false })
    ),
  removerJogador: (peladaId, jogadorId) =>
    api(`/peladas/${peladaId}/jogadores/${jogadorId}`, { method: "DELETE" }),
  sortear: (peladaId) => api(`/peladas/${peladaId}/sortear`, { method: "POST", body: "{}" }),
  listarTimes: (peladaId) => api(`/peladas/${peladaId}/times`),
  atualizarTime: (peladaId, timeId, dados) =>
    api(`/peladas/${peladaId}/times/${timeId}`, { method: "PATCH", body: JSON.stringify(dados) }),
  moverJogador: (peladaId, jogadorId, timeDestinoId) =>
    api(`/peladas/${peladaId}/jogadores/${jogadorId}/mover`, {
      method: "POST",
      body: JSON.stringify({ timeDestinoId }),
    }),
  listarGoleiros: (peladaId) => api(`/peladas/${peladaId}/goleiros`),
  encerrar: (peladaId) => api(`/peladas/${peladaId}/encerrar`, { method: "POST", body: "{}" }),
  salvarGoleiroCampeaoPenaltis: (peladaId, nome, penaltis) =>
    api(`/peladas/${peladaId}/goleiro-campeao-penaltis`, {
      method: "POST",
      body: JSON.stringify({ nome, penaltis: penaltis || null }),
    }),
  encerrarAtivas: () => api(`/peladas/encerrar-ativas`, { method: "POST", body: "{}" }),
  /**
   * `aoSair`: a página está fechando e não dá para esperar a fila. O pedido sai na hora e quem
   * decide a ordem é a revisão do snapshot, no servidor.
   */
  sincronizarCompleta: (peladaId, dados, { aoSair = false } = {}) => {
    const enviar = () =>
      api(`/peladas/${peladaId}/sincronizar-completa`, {
        method: "POST",
        body: JSON.stringify(dados),
        retry: false,
        ...(aoSair ? { keepalive: true } : {}),
      });
    return aoSair ? enviar() : emFilaMutacaoSync(enviar);
  },
  reabrir: (peladaId) => api(`/peladas/${peladaId}/reabrir`, { method: "POST", body: "{}" }),
  apagar: (peladaId) =>
    api(`/peladas/${peladaId}`, { method: "DELETE", retry: 2 }),
  descartar: (peladaId) =>
    api(`/peladas/${peladaId}/descartar`, { method: "DELETE", retry: false }),
  retomarPorId: (peladaId, opcoes) => api(`/peladas/${peladaId}/retomar`, opcoes),
  resumo: async (peladaId) => {
    try {
      return await api(`/peladas/${peladaId}/sumula`);
    } catch (_) {
      try {
        return await api(`/peladas/${peladaId}/resumo`);
      } catch (_) {
        return api(`/peladas/${peladaId}/relatorio`);
      }
    }
  },
  publicarSumulaPublica: (peladaId) =>
    api(`/peladas/${peladaId}/sumula-publica`, { method: "POST", body: "{}", retry: false }),
  revogarSumulaPublica: (peladaId) =>
    api(`/peladas/${peladaId}/sumula-publica/revogar`, { method: "POST", body: "{}", retry: false }),
  iniciarPartida: (peladaId, dados) =>
    api(`/peladas/${peladaId}/partidas`, {
      method: "POST",
      body: JSON.stringify(dados),
      retry: 8,
    }),
  listarPartidas: (peladaId) => api(`/peladas/${peladaId}/partidas`),
  buscarPartida: async (partidaId) => {
    try {
      return await api(`/partidas/${partidaId}`);
    } catch (err) {
      if (!err.status) throw err;
      return api(`/jogos/${partidaId}`);
    }
  },
  registrarEvento: async (partidaId, dados) => {
    // Uma rota só + clientLanceId: evita gravar o mesmo gol em /lances e de novo em /eventos
    const body = JSON.stringify(dados);
    return api(`/partidas/${partidaId}/lances`, { method: "POST", body, retry: 2 });
  },
  finalizarPartida: async (partidaId) => {
    const opts = { method: "POST", body: "{}", retry: 2 };
    const caminhos = [
      `/partidas/${partidaId}/fechar`,
      `/partidas/${partidaId}/encerrar-rodada`,
      `/jogos/${partidaId}/fechar`,
      `/partidas/${partidaId}/finalizar`,
      `/jogos/${partidaId}/finalizar`,
    ];
    let ultimoErro = null;
    for (const caminho of caminhos) {
      try {
        return await api(caminho, opts);
      } catch (err) {
        ultimoErro = err;
      }
    }
    throw ultimoErro || new Error("Não deu para finalizar a partida");
  },
  desfazerUltimoEvento: (partidaId) =>
    api(`/partidas/${partidaId}/desfazer-evento`, { method: "POST", body: "{}" }),
  cancelarPartida: (partidaId) => api(`/partidas/${partidaId}`, { method: "DELETE" }),
  adicionarObservacao: (peladaId, dados) =>
    api(`/peladas/${peladaId}/observacoes`, { method: "POST", body: JSON.stringify(dados) }),
  listarObservacoes: (peladaId) => api(`/peladas/${peladaId}/observacoes`),
  removerObservacao: (peladaId, observacaoId) =>
    api(`/peladas/${peladaId}/observacoes/${observacaoId}`, { method: "DELETE" }),
  me: () => api("/me"),
  planos: () => api("/planos"),
  checkoutAssinatura: (planoId) =>
    api("/assinatura/checkout", { method: "POST", body: JSON.stringify({ planoId }), retry: false }),
  verificarCompraPlay: (dados) =>
    api("/assinatura/play/verificar", {
      method: "POST",
      body: JSON.stringify(dados || {}),
      retry: false,
    }),
  recuperarCompraPlay: (dados) =>
    api("/assinatura/play/recuperar", {
      method: "POST",
      body: JSON.stringify(dados || {}),
      retry: false,
    }),
  relatorioMensal: (ano, mes, extras) => {
    const q = new URLSearchParams();
    if (ano != null) q.set("ano", String(ano));
    if (mes != null) q.set("mes", String(mes));
    if (extras && typeof extras === "object") {
      Object.entries(extras).forEach(([k, v]) => {
        if (v != null && v !== "") q.set(k, String(v));
      });
    }
    return api(`/relatorio-mensal?${q.toString()}`);
  },
};
