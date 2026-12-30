/**
 * Pelada offline-first: elenco, times e rodadas ficam locais;
 * backup na conta ao sortear, finalizar rodada (imediato no app) ou sair da aba.
 */
const LocalJogo = (() => {
  /** Uma por conta (`_u_<usuario.id>`, ver Cofre em api.js). */
  const STORE_KEY = "pelada_jogo_local_v4";
  const V3_KEY = "pelada_jogo_local_v3";
  /** Formatos que nenhuma versão atual lê. */
  const LEGACY_KEYS = [
    "pelada_jogo_local_v2",
    "pelada_jogo_local_v1",
    "pelada_fila_lances",
    "pelada_fila_finalizar",
  ];
  const LISTAS = ["jogadores", "times", "rodadasFinalizadas", "observacoes"];

  /** O que o envio leva: cronômetro e partida aberta mudam sem criar revisão nova. */
  const conteudoEnviado = (s) => JSON.stringify(LISTAS.map((k) => s[k] || []));

  const CORES = ["#1B5E20", "#0D47A1", "#B71C1C", "#E65100", "#4A148C", "#006064"];

  function snapshotVazio(extra = {}) {
    return {
      versao: 4,
      modoOffline: true,
      peladaId: null,
      nome: "Minha pelada",
      quantidadeTimes: 2,
      status: "AGUARDANDO",
      jogadores: [],
      times: [],
      partida: null,
      rodadasFinalizadas: [],
      observacoes: [],
      cronometro: null,
      seqJogador: 0,
      seqTime: 0,
      seqPartida: 0,
      lancesPendentes: [],
      finalizarPendente: false,
      syncPausadoAte: 0,
      // Versão do que vai para a conta (ver gravar e confirmarEnvio)
      revisao: 0,
      revisaoBase: 0,
      origem: null,
      partidasCanceladas: [],
      atualizadoEm: Date.now(),
      ...extra,
    };
  }

  /** Último snapshot válido visto nesta sessão: { chave, raw }. */
  let bom = null;
  /** Mudança mais nova que não coube no celular; vale até uma gravação dar certo: { chave, raw }. */
  let naoGravado = null;
  /** Conta cujo v3 já está em uso, mas ainda não coube no formato v4. */
  let v3EmUso = null;
  /** A última leitura encontrou um snapshot ilegível e não havia como recuperar. */
  let perdeuSnapshot = false;

  /** Dados do snapshot ou null se não der para confiar neles. */
  function interpretar(raw) {
    let dados;
    try {
      dados = JSON.parse(raw);
    } catch (_) {
      return null;
    }
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) return null;
    if (LISTAS.some((k) => dados[k] != null && !Array.isArray(dados[k]))) return null;
    if (dados.partida != null && typeof dados.partida !== "object") return null;
    return dados;
  }

  function completar(dados) {
    const s = { ...snapshotVazio(), ...dados, versao: 4, modoOffline: true };
    LISTAS.forEach((k) => (s[k] = s[k] || []));
    return s;
  }

  function ler() {
    perdeuSnapshot = false;
    const conta = Cofre.conta();
    if (!conta) return null;
    const chave = Cofre.chave(STORE_KEY, conta);
    if (naoGravado?.chave === chave) return completar(JSON.parse(naoGravado.raw));

    const raw = Cofre.ler(STORE_KEY, conta);
    if (raw === null) return migrarV3(conta, chave);
    const dados = interpretar(raw);
    if (dados) {
      bom = { chave, raw };
      return completar(dados);
    }

    // Ilegível: guarda o original e volta ao último snapshot bom desta sessão, se houver
    const recuperado = bom?.chave === chave ? bom.raw : null;
    isolarIlegivel(STORE_KEY, conta, raw, recuperado);
    if (recuperado) return completar(JSON.parse(recuperado));
    perdeuSnapshot = true;
    return null;
  }

  function isolarIlegivel(base, conta, raw, resto = null) {
    return Cofre.quarentenar(base, { ruim: raw, motivo: "corrompido", resto, dono: conta });
  }

  /** v3 → v4: o v3 só sai depois que o v4 foi gravado e conferido. */
  function migrarV3(conta, chave) {
    const v3 = Cofre.ler(V3_KEY, conta);
    if (v3 === null) return null;
    const antigo = interpretar(v3);
    if (!antigo) {
      isolarIlegivel(V3_KEY, conta, v3);
      perdeuSnapshot = true;
      return null;
    }
    const novo = converterV3(antigo);
    const raw = JSON.stringify(novo);
    try {
      Cofre.gravar(STORE_KEY, raw, { dono: conta });
      Cofre.remover(V3_KEY, conta);
      bom = { chave, raw };
    } catch (_) {
      v3EmUso = conta;
    }
    return novo;
  }

  function converterV3(antigo) {
    const times = antigo.times || [];
    const rodadas = antigo.rodadasFinalizadas || [];
    const jogadores = (antigo.jogadores || []).length ? antigo.jogadores : jogadoresDosTimes(times);
    // Continua a numeração (lj-3, lp-2…) para não repetir id
    const seq = (atual, itens) =>
      Math.max(Number(atual) || 0, ...itens.map((x) => Number(/^l\w+-(\d+)$/.exec(x?.id)?.[1]) || 0));
    return completar({
      ...antigo,
      jogadores,
      times,
      rodadasFinalizadas: rodadas,
      seqJogador: seq(antigo.seqJogador, jogadores),
      seqTime: seq(antigo.seqTime, times),
      seqPartida: seq(antigo.seqPartida, [...rodadas, antigo.partida]),
      lancesPendentes: [],
      finalizarPendente: false,
      quantidadeTimes: antigo.quantidadeTimes || Math.max(2, times.length),
      status: antigo.partida || times.length || rodadas.length ? "EM_ANDAMENTO" : "AGUARDANDO",
    });
  }

  /** O v3 não tinha lista de jogadores: eles só existiam dentro dos times. */
  function jogadoresDosTimes(times) {
    const mapa = new Map();
    const incluir = (j, time, goleiro) => {
      if (j?.id == null || mapa.has(String(j.id))) return;
      mapa.set(String(j.id), {
        ...j,
        estrelas: goleiro ? 0 : Number(j.estrelas) || 3,
        goleiro,
        apto: j.apto !== false,
        timeId: time.id,
      });
    };
    times.forEach((t) => {
      incluir(t?.goleiro, t, true);
      (t?.jogadores || []).forEach((j) => incluir(j, t, !!j?.goleiro));
    });
    return [...mapa.values()];
  }

  /** Antes de escrever ou apagar: se o que está lá é ilegível, vai para a quarentena. */
  function protegerAtual(conta, chave) {
    const raw = Cofre.ler(STORE_KEY, conta);
    if (raw === null || (bom?.chave === chave && bom.raw === raw) || interpretar(raw)) return;
    isolarIlegivel(STORE_KEY, conta, raw);
  }

  /**
   * Sem espaço, o último snapshot bom fica como está no celular e o novo vale na memória
   * (o jogo e o envio à conta continuam); cada gravação seguinte tenta de novo.
   * `revisao` sobe quando muda algo que vai para a conta; `origem` identifica esta cópia do jogo.
   */
  function gravar(dados, { manterRevisao = false } = {}) {
    const conta = Cofre.conta();
    if (!conta) throw new Error("Entre na conta para salvar a pelada neste celular");
    const chave = Cofre.chave(STORE_KEY, conta);
    protegerAtual(conta, chave);
    dados.origem = dados.origem || novaChaveIdempotencia();
    if (!manterRevisao) {
      const anterior = interpretar(naoGravado?.chave === chave ? naoGravado.raw : Cofre.ler(STORE_KEY, conta));
      const mesma = anterior?.origem === dados.origem;
      const atual = Math.max(Number(dados.revisao) || 0, (mesma && Number(anterior.revisao)) || 0);
      dados.revisao = atual > 0 && mesma && conteudoEnviado(anterior) === conteudoEnviado(dados) ? atual : atual + 1;
    }
    dados.atualizadoEm = Date.now();
    dados.versao = 4;
    dados.modoOffline = true;
    const raw = JSON.stringify(dados);
    try {
      Cofre.gravar(STORE_KEY, raw, { dono: conta });
    } catch (_) {
      naoGravado = { chave, raw };
      avisarMudanca(dados);
      return;
    }
    if (naoGravado?.chave === chave) naoGravado = null;
    bom = { chave, raw };
    if (v3EmUso === conta) {
      Cofre.remover(V3_KEY, conta);
      v3EmUso = null;
    }
    avisarMudanca(dados);
  }

  /** O app guarda pelada e revisão no ponto de retomada (app.js). */
  function avisarMudanca({ peladaId, revisao }) {
    if (typeof aoMudarJogo === "function") aoMudarJogo({ peladaId, revisao });
  }

  /** Falso só quando a conta confirmou exatamente o que está aqui. */
  function temMudancaParaEnviar() {
    const s = ler();
    return !!s && (!s.revisaoBase || s.revisao > s.revisaoBase);
  }

  /** O servidor ordena os envios desta pelada pela revisão (a versão antiga dele não devolvia). */
  function contaUsaRevisao() {
    return !!ler()?.revisaoBase;
  }

  /** Aqui não há nada por enviar e a conta já andou: vale a conta. */
  function atrasadoPara(pelada) {
    const s = ler();
    if (!s?.revisaoBase || !pelada?.id || String(s.peladaId) !== String(pelada.id)) return false;
    return pelada.revisao > s.revisaoBase && !temMudancaParaEnviar() && !temPartidaAberta();
  }

  /**
   * A conta gravou `payload` como `revisaoConta`. O que mudou aqui durante o envio continua
   * à frente dela. Resposta de um envio antigo, ou de outra cópia do jogo, não conta.
   */
  function confirmarEnvio(payload, revisaoConta) {
    const s = ler();
    if (!s || !revisaoConta || s.origem !== payload.origem || revisaoConta <= s.revisaoBase) return;
    s.revisao = revisaoConta + Math.max(0, s.revisao - payload.revisao);
    s.revisaoBase = revisaoConta;
    gravar(s, { manterRevisao: true });
  }

  /** Conflito resolvido por este celular: parte da revisão atual e autoriza tirar as rodadas de lá. */
  function assumirSobreConta(revisaoConta, idsDasRodadas) {
    const s = ler();
    s.revisaoBase = revisaoConta;
    s.revisao = Math.max(s.revisao, revisaoConta) + 1;
    s.partidasCanceladas = [...new Set([...(s.partidasCanceladas || []), ...idsDasRodadas.map(String)])];
    gravar(s, { manterRevisao: true });
  }

  /** A pelada sumiu da conta e foi criada de novo: o mesmo jogo passa a ser enviado para a nova. */
  function religarPelada({ id, revisao }) {
    const s = ler();
    s.peladaId = id;
    s.revisaoBase = revisao || 0;
    s.revisao = Math.max(Number(s.revisao) || 0, s.revisaoBase) + 1;
    s.partidasCanceladas = [];
    gravar(s, { manterRevisao: true });
  }

  /**
   * Tudo que está na conta também está aqui? Só então este celular pode substituí-la sem perguntar.
   * Compara por nome porque os ids da conta não são os daqui; qualquer diferença responde não.
   */
  function contemTudoDe({ times, jogadores, observacoes, partidas }) {
    const s = ler();
    if (!s || ![times, jogadores, observacoes, partidas].every(Array.isArray)) return false;
    const chave = (...partes) => JSON.stringify(partes.map((p) => (typeof p === "string" ? p.trim() : p ?? null)));
    const incluiTodos = (daqui, daConta) => {
      const sobra = [...daqui];
      return daConta.every((x) => {
        const i = sobra.indexOf(x);
        return i >= 0 && !!sobra.splice(i, 1);
      });
    };
    const deJogador = (j) => chave(j.nome, !!j.goleiro, j.goleiro ? 0 : Number(j.estrelas) || 3, j.apto !== false);
    const deTime = (t) => {
      const nomes = [...(t.jogadores || []), ...(t.goleiro ? [t.goleiro] : [])].map((j) => String(j.nome).trim());
      return chave(t.nome, [...new Set(nomes)].sort());
    };
    const deLance = (e) => chave(e.tipo, e.jogadorNome, e.goleiroNome || null, e.assistenciaNome || null);
    const deRodada = (p) =>
      chave(
        Number(p.numeroRodada),
        p.timeA?.nome,
        Number(p.golsTimeA) || 0,
        p.timeB?.nome,
        Number(p.golsTimeB) || 0,
        (p.eventos || []).map(deLance).sort()
      );
    // Repetida na conta vale por uma, como na importação
    const deObservacao = (o) => chave(o.tipo || "OBSERVACAO", o.texto || null);
    return (
      partidas.every((p) => p.status !== "EM_ANDAMENTO") &&
      incluiTodos((s.jogadores || []).map(deJogador), jogadores.map(deJogador)) &&
      incluiTodos((s.times || []).map(deTime), times.map(deTime)) &&
      incluiTodos((s.rodadasFinalizadas || []).map(deRodada), partidas.map(deRodada)) &&
      incluiTodos((s.observacoes || []).map(deObservacao), [...new Set(observacoes.map(deObservacao))])
    );
  }

  /** Há mudança que só existe na memória do app (fechar agora perderia). */
  function temNaoGravado() {
    const conta = Cofre.conta();
    return !!conta && naoGravado?.chave === Cofre.chave(STORE_KEY, conta);
  }

  /** Apaga só o jogo da conta ativa. */
  function limpar() {
    const conta = Cofre.conta();
    if (!conta) return;
    const chave = Cofre.chave(STORE_KEY, conta);
    protegerAtual(conta, chave);
    if (naoGravado?.chave === chave) naoGravado = null;
    if (bom?.chave === chave) bom = null;
    Cofre.remover(STORE_KEY, conta);
    // v3 em uso é este mesmo jogo; v3 que nunca foi lido não pode sumir nem voltar como jogo atual
    const v3 = Cofre.ler(V3_KEY, conta);
    if (v3EmUso === conta) Cofre.remover(V3_KEY, conta);
    else if (v3 !== null) Cofre.quarentenar(V3_KEY, { ruim: v3, motivo: "conflito", dono: conta });
    v3EmUso = null;
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
  }

  function obter() {
    return ler();
  }

  function iniciarPeladaLocal({ peladaId, nome, quantidadeTimes, jogadores, revisao }) {
    const snap = snapshotVazio({
      peladaId: peladaId || null,
      nome: nome || "Minha pelada",
      quantidadeTimes: quantidadeTimes || 2,
      revisao: revisao || 0,
      revisaoBase: revisao || 0,
      status: "AGUARDANDO",
      jogadores: (jogadores || []).map((j, i) => ({
        id: j.id || `lj-${i + 1}`,
        nome: j.nome,
        estrelas: j.goleiro ? 0 : Number(j.estrelas) || 3,
        goleiro: !!j.goleiro,
        apto: j.apto !== false,
        gols: 0,
        golsContra: 0,
        assistencias: 0,
        cartoesAmarelos: 0,
        cartoesVermelhos: 0,
        golsSofridos: 0,
        timeId: null,
      })),
      seqJogador: (jogadores || []).length,
    });
    gravar(snap);
    return snap;
  }

  function mutar(fn) {
    const lido = ler();
    if (!lido && perdeuSnapshot) {
      throw new Error("Volte à tela inicial e toque em Continuar para abrir a pelada de novo.");
    }
    const atual = lido || snapshotVazio();
    const next = fn(atual) || atual;
    gravar(next);
    return next;
  }

  function listarJogadores() {
    return (ler()?.jogadores || []).slice();
  }

  /** Mesmo critério do elenco da conta: nome (sem caixa/espaços) + linha/goleiro. */
  function exigirNomeLivre(s, nome, goleiro, ignorarId = null) {
    const chave = (n) => String(n || "").trim().toLowerCase();
    if (!chave(nome)) throw new Error("Informe o nome");
    const repetido = (s.jogadores || []).some(
      (j) => String(j.id) !== String(ignorarId) && !!j.goleiro === !!goleiro && chave(j.nome) === chave(nome)
    );
    if (repetido) throw new Error(`${String(nome).trim()} já está nesta pelada`);
  }

  function adicionarJogador({ nome, estrelas, goleiro }) {
    return mutar((s) => {
      exigirNomeLivre(s, nome, goleiro);
      s.seqJogador = (s.seqJogador || 0) + 1;
      const id = `lj-${s.seqJogador}`;
      s.jogadores.push({
        id,
        nome: String(nome || "").trim(),
        estrelas: goleiro ? 0 : Number(estrelas) || 3,
        goleiro: !!goleiro,
        apto: true,
        gols: 0,
        golsContra: 0,
        assistencias: 0,
        cartoesAmarelos: 0,
        cartoesVermelhos: 0,
        golsSofridos: 0,
        timeId: null,
      });
      return s;
    });
  }

  function atualizarJogador(jogadorId, patch) {
    return mutar((s) => {
      s.jogadores = (s.jogadores || []).map((j) => {
        if (String(j.id) !== String(jogadorId)) return j;
        const next = { ...j, ...patch };
        if (patch.nome !== undefined && patch.nome !== j.nome) {
          exigirNomeLivre(s, next.nome, next.goleiro, j.id);
        }
        if (next.goleiro) next.estrelas = 0;
        return next;
      });
      return s;
    });
  }

  function removerJogador(jogadorId) {
    return mutar((s) => {
      const outro = (j) => String(j.id) !== String(jogadorId);
      s.jogadores = (s.jogadores || []).filter(outro);
      // Sai do time também: o servidor recusa time com jogador que não está na lista
      s.times = (s.times || []).map((t) => ({
        ...t,
        jogadores: (t.jogadores || []).filter(outro),
        goleiro: t.goleiro && outro(t.goleiro) ? t.goleiro : null,
      }));
      renomearAutomaticos(s.times);
      return s;
    });
  }

  function indiceTimeMaisFraco(somaEstrelas, qtdJogadores) {
    let minQtd = qtdJogadores[0];
    for (let i = 1; i < qtdJogadores.length; i++) {
      if (qtdJogadores[i] < minQtd) minQtd = qtdJogadores[i];
    }
    let minSoma = Infinity;
    for (let i = 0; i < qtdJogadores.length; i++) {
      if (qtdJogadores[i] !== minQtd) continue;
      if (somaEstrelas[i] < minSoma) minSoma = somaEstrelas[i];
    }
    const idxs = [];
    for (let i = 0; i < qtdJogadores.length; i++) {
      if (qtdJogadores[i] === minQtd && somaEstrelas[i] === minSoma) idxs.push(i);
    }
    return idxs[Math.floor(Math.random() * idxs.length)] || 0;
  }

  /** Troca 1x1 entre times para aproximar as estrelas, sem mudar a quantidade. */
  function equilibrarPorTrocas(times, soma) {
    const linhaDe = (t) => (t.jogadores || []).filter((j) => !j.goleiro);
    for (let round = 0; round < 24; round++) {
      let melhorou = false;
      for (let i = 0; i < times.length; i++) {
        for (let j = i + 1; j < times.length; j++) {
          const diff = soma[i] - soma[j];
          if (Math.abs(diff) <= 1) continue;
          const high = diff > 0 ? i : j;
          const low = diff > 0 ? j : i;
          const d = soma[high] - soma[low];
          let bestH = null;
          let bestL = null;
          let bestAbs = Math.abs(d);
          for (const ph of linhaDe(times[high])) {
            for (const pl of linhaDe(times[low])) {
              const delta = (ph.estrelas || 0) - (pl.estrelas || 0);
              if (delta <= 0) continue;
              const novoAbs = Math.abs(d - 2 * delta);
              if (novoAbs < bestAbs) {
                bestAbs = novoAbs;
                bestH = ph;
                bestL = pl;
              }
            }
          }
          if (!bestH || !bestL) continue;
          const th = times[high];
          const tl = times[low];
          th.jogadores = th.jogadores.filter((x) => String(x.id) !== String(bestH.id));
          tl.jogadores = tl.jogadores.filter((x) => String(x.id) !== String(bestL.id));
          const copiaH = { ...bestH, timeId: tl.id };
          const copiaL = { ...bestL, timeId: th.id };
          th.jogadores.push(copiaL);
          tl.jogadores.push(copiaH);
          soma[high] += (bestL.estrelas || 0) - (bestH.estrelas || 0);
          soma[low] += (bestH.estrelas || 0) - (bestL.estrelas || 0);
          melhorou = true;
        }
      }
      if (!melhorou) break;
    }
  }

  function nomeAutomaticoTime(jogadoresDoTime) {
    const linha = (jogadoresDoTime || []).filter((j) => !j.goleiro);
    if (!linha.length) return null;
    const chave = (j) => [semAcento(j.nome), String(j.nome)];
    linha.sort((a, b) => {
      const [x, y] = [chave(a), chave(b)];
      return (b.estrelas || 0) - (a.estrelas || 0) || comparar(x[0], y[0]) || comparar(x[1], y[1]);
    });
    return linha[0].nome;
  }

  // Sem localeCompare: ele muda com o aparelho, e o servidor (Time.java) precisa chegar ao mesmo nome
  const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const semAcento = (nome) => String(nome).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

  function renomearAutomaticos(times) {
    (times || []).forEach((t) => {
      if (!t.nomeManual) t.nome = nomeAutomaticoTime(t.jogadores) || t.nome;
    });
  }

  function sortearTimesLocal() {
    const s = ler();
    if (!s) throw new Error("Nenhuma pelada local");
    if (temRodadasOuPartida()) {
      throw new Error("A pelada já tem partidas. Não dá para sortear de novo.");
    }
    const qtd = Math.min(5, Math.max(2, Number(s.quantidadeTimes) || 2));
    const linha = (s.jogadores || []).filter((j) => !j.goleiro && j.apto !== false);
    const goleiros = (s.jogadores || []).filter((j) => j.goleiro && j.apto !== false);
    if (linha.length < qtd) {
      throw new Error(`Cadastre pelo menos ${qtd} jogadores aptos de linha`);
    }

    s.seqTime = 0;
    const times = [];
    for (let i = 0; i < qtd; i++) {
      s.seqTime += 1;
      times.push({
        id: `lt-${s.seqTime}`,
        nome: `Time ${String.fromCharCode(65 + i)}`,
        cor: CORES[i % CORES.length],
        nomeManual: false,
        pontos: 0,
        vitorias: 0,
        empates: 0,
        derrotas: 0,
        golsPro: 0,
        golsContra: 0,
        jogadores: [],
        goleiro: null,
      });
    }

    const embaralhados = [...linha].sort(() => Math.random() - 0.5);
    embaralhados.sort((a, b) => (b.estrelas || 0) - (a.estrelas || 0));
    const soma = times.map(() => 0);
    const qtds = times.map(() => 0);

    const porId = new Map((s.jogadores || []).map((j) => [String(j.id), j]));
    (s.jogadores || []).forEach((j) => {
      j.timeId = null;
    });

    for (const j of embaralhados) {
      const idx = indiceTimeMaisFraco(soma, qtds);
      const time = times[idx];
      const jog = porId.get(String(j.id));
      if (!jog) continue;
      jog.timeId = time.id;
      time.jogadores.push({ ...jog });
      soma[idx] += jog.estrelas || 0;
      qtds[idx] += 1;
    }

    equilibrarPorTrocas(times, soma);
    times.forEach((t) => {
      (t.jogadores || []).forEach((j) => {
        const orig = porId.get(String(j.id));
        if (orig) orig.timeId = t.id;
      });
    });

    const gkMix = [...goleiros].sort(() => Math.random() - 0.5);
    const nGk = Math.min(gkMix.length, times.length);
    for (let i = 0; i < nGk; i++) {
      const gk = porId.get(String(gkMix[i].id));
      if (!gk) continue;
      gk.timeId = times[i].id;
      times[i].jogadores.push({ ...gk });
      times[i].goleiro = { id: gk.id, nome: gk.nome, golsSofridos: 0 };
    }

    renomearAutomaticos(times);

    s.times = times;
    s.jogadores = [...porId.values()];
    s.status = "EM_ANDAMENTO";
    s.partida = null;
    s.rodadasFinalizadas = s.rodadasFinalizadas || [];
    gravar(s);
    return times.map(enriquecerTime);
  }

  function enriquecerTime(t) {
    const jogadores = (t.jogadores || []).slice();
    const linha = jogadores.filter((j) => !j.goleiro);
    const gk = jogadores.find((j) => j.goleiro) || t.goleiro || null;
    return {
      ...t,
      nome: t.nome || "Time",
      jogadores: linha,
      goleiro: gk ? { id: gk.id, nome: gk.nome, golsSofridos: gk.golsSofridos || 0 } : null,
      totalEstrelas: linha.reduce((acc, j) => acc + (Number(j.estrelas) || 0), 0),
    };
  }

  function listarTimes() {
    return (ler()?.times || []).map(enriquecerTime);
  }

  function listarGoleiros() {
    return (ler()?.jogadores || [])
      .filter((j) => j.goleiro)
      .map((g) => ({
        id: g.id,
        nome: g.nome,
        timeId: g.timeId || null,
        golsSofridos: g.golsSofridos || 0,
      }));
  }

  function atualizarTimeLocal(timeId, patch) {
    return mutar((s) => {
      s.times = (s.times || []).map((t) => {
        if (String(t.id) !== String(timeId)) return t;
        const next = { ...t };
        if (patch.nome !== undefined) {
          const nome = String(patch.nome || "").trim();
          if (!nome || patch.usarNomeAutomatico) {
            next.nomeManual = false;
            next.nome = nomeAutomaticoTime(next.jogadores) || next.nome;
          } else {
            next.nome = nome;
            next.nomeManual = true;
          }
        }
        if (patch.goleiroId) {
          const gk = (s.jogadores || []).find((j) => String(j.id) === String(patch.goleiroId));
          if (gk) {
            // remove gk antigo deste time
            next.jogadores = (next.jogadores || []).filter((j) => !j.goleiro);
            // tira gk de outros times
            s.times.forEach((ot) => {
              if (String(ot.id) === String(timeId)) return;
              ot.jogadores = (ot.jogadores || []).filter((j) => String(j.id) !== String(gk.id));
              if (ot.goleiro && String(ot.goleiro.id) === String(gk.id)) ot.goleiro = null;
            });
            (s.jogadores || []).forEach((j) => {
              if (String(j.id) === String(gk.id)) j.timeId = timeId;
            });
            const gkCopy = { ...gk, timeId };
            next.jogadores.push(gkCopy);
            next.goleiro = { id: gk.id, nome: gk.nome, golsSofridos: gk.golsSofridos || 0 };
          }
        }
        if (patch.removerGoleiro) {
          next.jogadores = (next.jogadores || []).filter((j) => !j.goleiro);
          next.goleiro = null;
        }
        return next;
      });
      return s;
    });
  }

  function moverJogadorLocal(jogadorId, timeDestinoId) {
    return mutar((s) => {
      const jog = (s.jogadores || []).find((j) => String(j.id) === String(jogadorId));
      if (!jog || jog.goleiro) return s;
      s.times = (s.times || []).map((t) => ({
        ...t,
        jogadores: (t.jogadores || []).filter((j) => String(j.id) !== String(jogadorId)),
      }));
      const dest = (s.times || []).find((t) => String(t.id) === String(timeDestinoId));
      if (dest) {
        jog.timeId = dest.id;
        dest.jogadores = [...(dest.jogadores || []), { ...jog }];
      }
      renomearAutomaticos(s.times);
      return s;
    });
  }

  function iniciarPartidaLocal(timeAId, timeBId) {
    const s = ler();
    if (!s) throw new Error("Nenhuma pelada local");
    if (s.partida && s.partida.status === "EM_ANDAMENTO") {
      throw new Error("Já existe uma partida em andamento");
    }
    const times = listarTimes();
    const timeA = times.find((t) => String(t.id) === String(timeAId));
    const timeB = times.find((t) => String(t.id) === String(timeBId));
    if (!timeA || !timeB) throw new Error("Times inválidos");

    s.seqPartida = (s.seqPartida || 0) + 1;
    const numero = (s.rodadasFinalizadas || []).length + 1;
    const partida = {
      id: `lp-${s.seqPartida}`,
      numeroRodada: numero,
      status: "EM_ANDAMENTO",
      golsTimeA: 0,
      golsTimeB: 0,
      timeA: {
        id: timeA.id,
        nome: timeA.nome,
        cor: timeA.cor,
        jogadores: (timeA.jogadores || []).map((j) => ({ ...j })),
      },
      timeB: {
        id: timeB.id,
        nome: timeB.nome,
        cor: timeB.cor,
        jogadores: (timeB.jogadores || []).map((j) => ({ ...j })),
      },
      eventos: [],
      goleirosPelada: listarGoleiros(),
      _local: true,
    };
    s.partida = partida;
    s.lancesPendentes = [];
    s.finalizarPendente = false;
    gravar(s);
    return partida;
  }

  function salvarPartida(peladaId, partida, times) {
    mutar((s) => {
      if (peladaId) s.peladaId = peladaId;
      s.partida = partida;
      if (times && times.length) s.times = times;
      return s;
    });
  }

  function atualizarPartida(partida) {
    mutar((s) => {
      s.partida = partida;
      return s;
    });
  }

  function salvarTimes(times) {
    mutar((s) => {
      s.times = times || [];
      if ((times || []).length) s.status = "EM_ANDAMENTO";
      return s;
    });
  }

  /**
   * Monta o jogo local a partir da conta (Continuar em outro aparelho), sem gravar.
   * Exige as rodadas completas: o próximo envio substitui o que está na conta, então faltar
   * lance, jogador ou observação aqui apagaria lá. Qualquer furo lança erro.
   */
  function montarDoServidor({ pelada, times: timesApi, partidas, jogadores: cadastro, observacoes }) {
    if (![timesApi, partidas, cadastro, observacoes].every(Array.isArray) || !timesApi.length) {
      throw new Error("Dados da pelada incompletos");
    }
    const jogadores = new Map();
    const incluir = (j, goleiro, timeId) => {
      const id = String(j.id);
      if (!jogadores.has(id)) {
        jogadores.set(id, {
          id: j.id,
          nome: j.nome || "Jogador",
          estrelas: goleiro ? 0 : Number(j.estrelas) || 3,
          goleiro,
          apto: j.apto !== false,
          timeId,
        });
      }
      return jogadores.get(id);
    };

    const times = timesApi.map((t) => {
      const linha = (t.jogadores || []).map((j) => incluir(j, false, t.id));
      const gk = t.goleiro ? incluir(t.goleiro, true, t.id) : null;
      return {
        id: t.id,
        nome: t.nome || "Time",
        cor: t.cor || "#1B5E20",
        nomeManual: t.nomeManual !== false,
        jogadores: [...linha, ...(gk ? [gk] : [])].map((j) => ({ ...j })),
        goleiro: gk ? { id: gk.id, nome: gk.nome, golsSofridos: 0 } : null,
      };
    });
    // Quem ficou fora dos times também: sem eles o envio os apagaria da conta
    cadastro.forEach((j) => incluir(j, !!j.goleiro, null));

    const goleirosPelada = [...jogadores.values()].filter((j) => j.goleiro).map((j) => ({ ...j }));
    const converter = (p) => {
      const lado = (time) => {
        const t = times.find((x) => time?.id != null && String(x.id) === String(time.id));
        if (!t) throw new Error(`Rodada ${p?.numeroRodada} sem os times`);
        return { id: t.id, nome: t.nome, cor: t.cor, jogadores: t.jogadores.filter((j) => !j.goleiro) };
      };
      const timeA = lado(p.timeA);
      const timeB = lado(p.timeB);
      if (!Array.isArray(p.eventos)) throw new Error(`Rodada ${p.numeroRodada} sem os lances`);
      p.eventos.forEach((e) => {
        const conhecido = (id) => id == null || jogadores.has(String(id));
        const doJogo = [timeA.id, timeB.id].some((id) => String(id) === String(e.timeId));
        if (!doJogo || e.jogadorId == null || ![e.jogadorId, e.goleiroId, e.assistenciaId].every(conhecido)) {
          throw new Error(`Rodada ${p.numeroRodada} com lance de outra versão da pelada`);
        }
      });
      return {
        id: p.id,
        numeroRodada: p.numeroRodada,
        status: p.status,
        golsTimeA: Number(p.golsTimeA) || 0,
        golsTimeB: Number(p.golsTimeB) || 0,
        timeA,
        timeB,
        eventos: [...p.eventos].sort((x, y) => x.id - y.id).map((e) => ({ ...e, _local: true })),
        goleirosPelada,
        _local: true,
      };
    };
    const rodadas = partidas.map(converter).sort((x, y) => (x.numeroRodada || 0) - (y.numeroRodada || 0));

    // O servidor pode repetir a mesma observação a cada envio: importa uma só
    const vistas = new Set();
    const observacoesUnicas = observacoes.filter((o) => {
      const chave = JSON.stringify([o.jogadorId ?? null, o.tipo, o.horario ?? null, o.texto]);
      return !vistas.has(chave) && vistas.add(chave);
    });

    const s = snapshotVazio({
      peladaId: pelada.id,
      nome: pelada.nome || "Minha pelada",
      criadaEm: pelada.criadaEm,
      quantidadeTimes: pelada.quantidadeTimes || Math.max(2, times.length),
      revisao: pelada.revisao || 0,
      revisaoBase: pelada.revisao || 0,
      status: "EM_ANDAMENTO",
      jogadores: [...jogadores.values()],
      times,
      partida: rodadas.find((p) => p.status === "EM_ANDAMENTO") || null,
      rodadasFinalizadas: rodadas.filter((p) => p.status !== "EM_ANDAMENTO"),
      observacoes: observacoesUnicas.map(({ id, jogadorId, jogadorNome, tipo, horario, texto }) => ({
        id,
        jogadorId,
        jogadorNome,
        tipo,
        horario,
        texto,
      })),
    });
    // Pontos e gols saem das rodadas, como no resto do app
    recalcularTimesDasRodadas(s);
    return s;
  }

  /** Substitui o jogo desta conta neste celular pelo que está no servidor. */
  function hidratarTimesDoServidor(dados) {
    // Igual à conta: nada novo para enviar
    gravar(montarDoServidor(dados), { manterRevisao: true });
    return listarTimes();
  }

  /** Partida aberta sem os times não abre em tela nenhuma: sai do jogo e fica guardada. */
  function isolarPartidaAberta() {
    const s = ler();
    if (!s?.partida) return true;
    const conta = Cofre.conta();
    const ok = Cofre.quarentenar(STORE_KEY, {
      ruim: JSON.stringify(s.partida),
      motivo: "partida-incompleta",
      resto: JSON.stringify({ ...s, partida: null, cronometro: null }),
      dono: conta,
    });
    if (ok && naoGravado?.chave === Cofre.chave(STORE_KEY, conta)) naoGravado = null;
    return ok;
  }

  function limparPartidaAberta() {
    mutar((s) => {
      s.partida = null;
      s.cronometro = null;
      s.lancesPendentes = [];
      s.finalizarPendente = false;
      return s;
    });
  }

  function salvarCronometro(dados) {
    mutar((s) => {
      s.cronometro = dados || null;
      return s;
    });
  }

  function lerCronometro() {
    return ler()?.cronometro || null;
  }

  function limparCronometro() {
    mutar((s) => {
      s.cronometro = null;
      return s;
    });
  }

  function finalizarPartidaLocal(partidaAtualizada, timesAtualizados) {
    return mutar((s) => {
      const p = { ...partidaAtualizada, status: "FINALIZADA" };
      s.rodadasFinalizadas = [...(s.rodadasFinalizadas || []), p];
      if (timesAtualizados) {
        s.times = (s.times || []).map((time) => {
          const atualizado = timesAtualizados.find((t) => String(t.id) === String(time.id));
          return atualizado ? { ...time, ...atualizado, jogadores: time.jogadores } : time;
        });
      }
      s.partida = null;
      s.cronometro = null;
      s.lancesPendentes = [];
      s.finalizarPendente = false;
      // aplica stats de jogadores a partir dos eventos
      (p.eventos || []).forEach((ev) => {
        const j = (s.jogadores || []).find((x) => String(x.id) === String(ev.jogador?.id || ev.jogadorId));
        const gk = (s.jogadores || []).find((x) => String(x.id) === String(ev.goleiro?.id || ev.goleiroId));
        if (!j) return;
        if (ev.tipo === "GOL") {
          j.gols = (j.gols || 0) + 1;
          if (gk) gk.golsSofridos = (gk.golsSofridos || 0) + 1;
          const ass = (s.jogadores || []).find(
            (x) => String(x.id) === String(ev.assistencia?.id || ev.assistenciaId)
          );
          if (ass) ass.assistencias = (ass.assistencias || 0) + 1;
        } else if (ev.tipo === "GOL_CONTRA") {
          j.golsContra = (j.golsContra || 0) + 1;
        } else if (ev.tipo === "CARTAO_AMARELO") {
          j.cartoesAmarelos = (j.cartoesAmarelos || 0) + 1;
        } else if (ev.tipo === "CARTAO_VERMELHO") {
          j.cartoesVermelhos = (j.cartoesVermelhos || 0) + 1;
        }
      });
      return s;
    });
  }

  function cancelarPartidaLocal(partidaId) {
    return mutar((s) => {
      if (s.partida && String(s.partida.id) === String(partidaId)) {
        s.partida = null;
        s.cronometro = null;
        s.lancesPendentes = [];
        s.finalizarPendente = false;
        return s;
      }
      // remove rodada finalizada e reverte pontos dos times (simplificado: recalcula do zero)
      s.rodadasFinalizadas = (s.rodadasFinalizadas || []).filter((p) => String(p.id) !== String(partidaId));
      // Sem este aviso, a conta recusa um envio com menos rodadas do que ela tem
      s.partidasCanceladas = [...(s.partidasCanceladas || []), String(partidaId)];
      recalcularTimesDasRodadas(s);
      return s;
    });
  }

  function recalcularTimesDasRodadas(s) {
    (s.times || []).forEach((t) => {
      t.pontos = 0;
      t.vitorias = 0;
      t.empates = 0;
      t.derrotas = 0;
      t.golsPro = 0;
      t.golsContra = 0;
    });
    (s.jogadores || []).forEach((j) => {
      j.gols = 0;
      j.golsContra = 0;
      j.assistencias = 0;
      j.cartoesAmarelos = 0;
      j.cartoesVermelhos = 0;
      j.golsSofridos = 0;
    });
    (s.rodadasFinalizadas || []).forEach((p) => {
      aplicarResultadoNosTimes(s.times, p);
      (p.eventos || []).forEach((ev) => {
        const j = (s.jogadores || []).find((x) => String(x.id) === String(ev.jogador?.id || ev.jogadorId));
        const gk = (s.jogadores || []).find((x) => String(x.id) === String(ev.goleiro?.id || ev.goleiroId));
        if (!j) return;
        if (ev.tipo === "GOL") {
          j.gols += 1;
          if (gk) gk.golsSofridos += 1;
          const ass = (s.jogadores || []).find(
            (x) => String(x.id) === String(ev.assistencia?.id || ev.assistenciaId)
          );
          if (ass) ass.assistencias = (ass.assistencias || 0) + 1;
        } else if (ev.tipo === "GOL_CONTRA") j.golsContra += 1;
        else if (ev.tipo === "CARTAO_AMARELO") j.cartoesAmarelos += 1;
        else if (ev.tipo === "CARTAO_VERMELHO") j.cartoesVermelhos += 1;
      });
    });
  }

  function aplicarResultadoNosTimes(times, partida) {
    const golsA = Number(partida.golsTimeA) || 0;
    const golsB = Number(partida.golsTimeB) || 0;
    const idA = partida.timeA?.id;
    const idB = partida.timeB?.id;
    (times || []).forEach((t) => {
      if (String(t.id) === String(idA)) {
        t.golsPro = (t.golsPro || 0) + golsA;
        t.golsContra = (t.golsContra || 0) + golsB;
        if (golsA > golsB) {
          t.pontos = (t.pontos || 0) + 3;
          t.vitorias = (t.vitorias || 0) + 1;
        } else if (golsA === golsB) {
          t.pontos = (t.pontos || 0) + 1;
          t.empates = (t.empates || 0) + 1;
        } else t.derrotas = (t.derrotas || 0) + 1;
      } else if (String(t.id) === String(idB)) {
        t.golsPro = (t.golsPro || 0) + golsB;
        t.golsContra = (t.golsContra || 0) + golsA;
        if (golsB > golsA) {
          t.pontos = (t.pontos || 0) + 3;
          t.vitorias = (t.vitorias || 0) + 1;
        } else if (golsA === golsB) {
          t.pontos = (t.pontos || 0) + 1;
          t.empates = (t.empates || 0) + 1;
        } else t.derrotas = (t.derrotas || 0) + 1;
      }
    });
  }

  function adicionarObservacaoLocal(obs) {
    return mutar((s) => {
      s.observacoes = s.observacoes || [];
      s.observacoes.push({
        id: `lo-${Date.now()}`,
        ...obs,
      });
      return s;
    });
  }

  function listarObservacoes() {
    return (ler()?.observacoes || []).slice();
  }

  function removerObservacaoLocal(id) {
    return mutar((s) => {
      s.observacoes = (s.observacoes || []).filter((o) => String(o.id) !== String(id));
      return s;
    });
  }

  function montarPayloadSync({ encerrar = true } = {}) {
    let s = ler();
    if (!s) throw new Error("Nada para sincronizar");
    // Jogo gravado por uma versão anterior do app: ganha a identificação agora
    if (!s.origem) s = mutar((x) => x);
    // Partida aberta não entra: só vai para a conta depois de finalizada
    const partidas = [...(s.rodadasFinalizadas || [])];
    const semTimes = partidas.find((p) => p.timeA?.id == null || p.timeB?.id == null);
    if (semTimes) {
      // 422: não é rede, repetir o envio não resolve
      throw Object.assign(
        new Error(
          `A rodada ${semTimes.numeroRodada || ""} está sem os times. Cancele essa rodada em Corrigir partidas e marque de novo.`
        ),
        { status: 422 }
      );
    }
    return {
      encerrar: !!encerrar,
      revisao: Math.max(1, s.revisao),
      revisaoBase: s.revisaoBase || 0,
      origem: s.origem,
      partidasCanceladas: [...(s.partidasCanceladas || [])],
      jogadores: (s.jogadores || []).map((j) => ({
        clientId: String(j.id),
        nome: j.nome,
        estrelas: j.goleiro ? 0 : Number(j.estrelas) || 3,
        goleiro: !!j.goleiro,
        apto: j.apto !== false,
      })),
      times: (s.times || []).map((t) => {
        const ids = [];
        const visto = new Set();
        for (const j of t.jogadores || []) {
          const id = String(j.id);
          if (!id || visto.has(id)) continue;
          visto.add(id);
          ids.push(id);
        }
        // Goleiro pode estar só em t.goleiro (após enriquecer / API)
        if (t.goleiro?.id) {
          const gid = String(t.goleiro.id);
          if (!visto.has(gid)) ids.push(gid);
        }
        return {
          clientId: String(t.id),
          nome: t.nome,
          cor: t.cor,
          nomeManual: !!t.nomeManual,
          jogadorClientIds: ids,
          pontos: t.pontos || 0,
          vitorias: t.vitorias || 0,
          empates: t.empates || 0,
          derrotas: t.derrotas || 0,
          golsPro: t.golsPro || 0,
          golsContra: t.golsContra || 0,
        };
      }),
      partidas: partidas.map((p) => ({
        clientId: String(p.id),
        numeroRodada: p.numeroRodada,
        timeAClientId: String(p.timeA.id),
        timeBClientId: String(p.timeB.id),
        golsTimeA: Number(p.golsTimeA) || 0,
        golsTimeB: Number(p.golsTimeB) || 0,
        status: "FINALIZADA",
        eventos: (p.eventos || []).map((e, idx) => ({
          // Precisa ser único e estável por partida (unique partida_id + client_lance_id)
          clientLanceId: String(e.clientLanceId || e.id || `cl-${p.id}-${idx}-${e.tipo}`),
          tipo: e.tipo,
          timeClientId: String(e.time?.id || e.timeId),
          jogadorClientId: String(e.jogador?.id || e.jogadorId),
          goleiroClientId: e.goleiro?.id || e.goleiroId ? String(e.goleiro?.id || e.goleiroId) : null,
          assistenciaClientId:
            e.assistencia?.id || e.assistenciaId ? String(e.assistencia?.id || e.assistenciaId) : null,
        })),
      })),
      observacoes: (s.observacoes || []).map((o) => ({
        jogadorClientId: o.jogadorId ? String(o.jogadorId) : null,
        tipo: o.tipo || "OBSERVACAO",
        horario: o.horario || null,
        texto: o.texto || null,
      })),
    };
  }

  // --- API legado (fila) mantida como no-op / compat ---
  function novoClientLanceId() {
    return `cl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function enfileirarLance() {
    return novoClientLanceId();
  }

  function listarLancesPendentes() {
    return [];
  }

  function removerLancePendente() {}

  function registrarTentativa() {
    return 0;
  }

  function marcarFinalizarPendente() {}

  function temFinalizarPendente() {
    return false;
  }

  function pausarSync() {}

  function syncPausado() {
    return false;
  }

  function qtdPendentes() {
    const s = ler();
    if (!s) return 0;
    return (s.rodadasFinalizadas || []).length + (s.jogadores || []).length > 0 ? 1 : 0;
  }

  function temJogoLocal() {
    const s = ler();
    if (!s) return false;
    return !!(
      s.peladaId ||
      (s.jogadores || []).length ||
      (s.times || []).length ||
      s.partida ||
      (s.rodadasFinalizadas || []).length
    );
  }

  function temPartidaAberta() {
    const partida = ler()?.partida;
    return !!partida && partida.status !== "FINALIZADA";
  }

  /** Há resultado a perder: trocar os times ou o elenco agora estragaria a súmula. */
  function temRodadasOuPartida() {
    return temPartidaAberta() || !!(ler()?.rodadasFinalizadas || []).length;
  }

  function temTimesOuRodadas() {
    return temRodadasOuPartida() || !!(ler()?.times || []).length;
  }

  function premioDeNomes(itens, detalhe) {
    if (!itens || !itens.length) return null;
    const nomes = itens.map((i) => i.nome).filter(Boolean);
    if (!nomes.length) return null;
    return {
      nome: nomes.join(" / "),
      nomes,
      empate: nomes.length > 1,
      detalhe: detalhe || "",
    };
  }

  /** Súmula gerada no celular (mesma forma do backend) — funciona sem internet. */
  function montarResumoLocal() {
    const s = ler();
    if (!s) throw new Error("Nenhuma pelada local para gerar súmula");

    const timesEnrich = listarTimes();
    const partidas = [...(s.rodadasFinalizadas || [])];
    const aptos = (s.jogadores || []).filter((j) => j.apto !== false);
    const aptoIds = new Set(aptos.map((j) => String(j.id)));

    const golsPorJogador = new Map();
    const assistPorJogador = new Map();
    const amareloPorJogador = new Map();
    const vermelhoPorJogador = new Map();
    const golsContraPorJogador = new Map();
    const nomePorId = new Map();

    aptos.forEach((j) => {
      nomePorId.set(String(j.id), j.nome);
    });

    const bump = (map, id, nome, n = 1) => {
      if (!id || !aptoIds.has(String(id))) return;
      const key = String(id);
      const cur = map.get(key) || { id: key, nome: nome || nomePorId.get(key) || "?", quantidade: 0 };
      cur.quantidade += n;
      if (nome) cur.nome = nome;
      map.set(key, cur);
    };

    partidas.forEach((p) => {
      (p.eventos || []).forEach((e) => {
        const jId = e.jogador?.id || e.jogadorId;
        const jNome = e.jogador?.nome || e.jogadorNome;
        if (e.tipo === "GOL") {
          bump(golsPorJogador, jId, jNome);
          const aId = e.assistencia?.id || e.assistenciaId;
          const aNome = e.assistencia?.nome || e.assistenciaNome;
          if (aId) bump(assistPorJogador, aId, aNome);
        } else if (e.tipo === "GOL_CONTRA") {
          bump(golsContraPorJogador, jId, jNome);
        } else if (e.tipo === "CARTAO_AMARELO") {
          bump(amareloPorJogador, jId, jNome);
        } else if (e.tipo === "CARTAO_VERMELHO") {
          bump(vermelhoPorJogador, jId, jNome);
        }
      });
    });

    const golsMap = new Map([...golsPorJogador.values()].map((g) => [g.id, g.quantidade]));
    const times = timesEnrich.map((t) => {
      const jogadores = (t.jogadores || [])
        .filter((j) => aptoIds.has(String(j.id)))
        .map((j) => ({
          nome: j.nome,
          gols: golsMap.get(String(j.id)) || 0,
          assistencias: assistPorJogador.get(String(j.id))?.quantidade || 0,
          golsContra: golsContraPorJogador.get(String(j.id))?.quantidade || 0,
        }));
      const gkRaw = t.goleiro;
      const gkApto = gkRaw && aptoIds.has(String(gkRaw.id));
      const gk = gkApto
        ? {
            nome: gkRaw.nome,
            golsSofridos: gkRaw.golsSofridos || 0,
          }
        : null;
      return {
        nome: t.nome,
        cor: t.cor,
        goleiro: gk,
        jogadores,
      };
    });

    const classificacao = [...timesEnrich]
      .map((t) => {
        const jogos = (t.vitorias || 0) + (t.empates || 0) + (t.derrotas || 0);
        const gp = t.golsPro || 0;
        const gc = t.golsContra || 0;
        const pts = t.pontos || 0;
        return {
          nome: t.nome,
          pontos: pts,
          jogos,
          vitorias: t.vitorias || 0,
          empates: t.empates || 0,
          derrotas: t.derrotas || 0,
          golsPro: gp,
          golsContra: gc,
          saldo: gp - gc,
          aproveitamento: jogos ? Math.round((pts / (jogos * 3)) * 100) : 0,
        };
      })
      .sort((a, b) => {
        if (b.pontos !== a.pontos) return b.pontos - a.pontos;
        if (b.saldo !== a.saldo) return b.saldo - a.saldo;
        return b.golsPro - a.golsPro;
      })
      .map((t, i) => ({ ...t, posicao: i + 1 }));

    let artilharia = [...golsPorJogador.values()]
      .map((g) => ({ nome: g.nome, gols: g.quantidade, quantidade: g.quantidade }))
      .sort((a, b) => b.gols - a.gols || a.nome.localeCompare(b.nome, "pt-BR"));
    if (artilharia.length) {
      const max = artilharia[0].gols;
      artilharia = artilharia.filter((a) => a.gols === max);
    }

    const golsSofridos = aptos
      .filter((j) => j.goleiro)
      .map((j) => {
        const time = timesEnrich.find((t) => t.goleiro && String(t.goleiro.id) === String(j.id));
        return {
          nome: j.nome,
          quantidade: j.golsSofridos || 0,
          golsSofridos: j.golsSofridos || 0,
          time: time?.nome || "-",
        };
      })
      .sort((a, b) => a.quantidade - b.quantidade || a.nome.localeCompare(b.nome, "pt-BR"));

    const cartoesAmarelos = [...amareloPorJogador.values()]
      .map((c) => ({ nome: c.nome, quantidade: c.quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"));
    const cartoesVermelhos = [...vermelhoPorJogador.values()]
      .map((c) => ({ nome: c.nome, quantidade: c.quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"));
    const golsContra = [...golsContraPorJogador.values()]
      .map((c) => ({ nome: c.nome, quantidade: c.quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"));

    const linha = aptos.filter((j) => !j.goleiro);
    const pontuacaoCraque = (j) => {
      const g = golsPorJogador.get(String(j.id))?.quantidade || 0;
      const a = assistPorJogador.get(String(j.id))?.quantidade || 0;
      const am = amareloPorJogador.get(String(j.id))?.quantidade || 0;
      const v = vermelhoPorJogador.get(String(j.id))?.quantidade || 0;
      return g * 2 + a * 1 - am - v * 2;
    };

    const detalheCraqueJogador = (j, pts) => {
      const g = golsPorJogador.get(String(j.id))?.quantidade || 0;
      const a = assistPorJogador.get(String(j.id))?.quantidade || 0;
      const am = amareloPorJogador.get(String(j.id))?.quantidade || 0;
      const v = vermelhoPorJogador.get(String(j.id))?.quantidade || 0;
      const parts = [`${pts} pts`];
      if (g > 0) parts.push(`gol ${g}`);
      if (a > 0) parts.push(`ass ${a}`);
      if (am > 0) parts.push(`A ${am}`);
      if (v > 0) parts.push(`V ${v}`);
      return parts.join(" · ");
    };

    const premios = {
      campeao: classificacao[0]
        ? premioDeNomes([{ nome: classificacao[0].nome }], `${classificacao[0].pontos} pts`)
        : null,
      artilheiro: null,
      bolaDeOuro: null,
      craque: null,
      garcom: null,
      luvaDeOuro: null,
      bolaMurcha: null,
    };

    if (artilharia.length) {
      const max = artilharia[0].gols;
      premios.artilheiro = premioDeNomes(artilharia, `gol ${max}`);
      premios.bolaDeOuro = premios.artilheiro;
    }

    const scores = linha.map((j) => ({ jogador: j, nome: j.nome, pts: pontuacaoCraque(j) }));
    if (scores.length) {
      const maxCraque = Math.max(...scores.map((x) => x.pts));
      const tops = scores
        .filter((x) => x.pts === maxCraque)
        .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR", { sensitivity: "base" }))
        .slice(0, 3);
      premios.craque = premioDeNomes(
        tops,
        detalheCraqueJogador(tops[0].jogador, maxCraque)
      );
    }

    const assists = [...assistPorJogador.values()];
    if (assists.length) {
      const maxA = Math.max(...assists.map((a) => a.quantidade));
      const tops = assists.filter((a) => a.quantidade === maxA);
      premios.garcom = premioDeNomes(tops, `ass ${maxA}`);
    }

    if (golsSofridos.length) {
      const min = golsSofridos[0].quantidade;
      const tops = golsSofridos.filter((g) => g.quantidade === min);
      premios.luvaDeOuro = premioDeNomes(tops, `sofr ${min}`);
    }

    const partidasResumo = partidas.map((p) => ({
      numero: p.numeroRodada,
      numeroRodada: p.numeroRodada,
      timeA: p.timeA?.nome || p.timeANome,
      timeB: p.timeB?.nome || p.timeBNome,
      golsA: p.golsTimeA || 0,
      golsB: p.golsTimeB || 0,
      golsTimeA: p.golsTimeA || 0,
      golsTimeB: p.golsTimeB || 0,
      corA: p.timeA?.cor,
      corB: p.timeB?.cor,
      status: "FINALIZADA",
      eventos: (p.eventos || []).map((e) => ({
        tipo: e.tipo,
        jogadorNome: e.jogador?.nome || e.jogadorNome || "?",
        assistenciaNome: e.assistencia?.nome || e.assistenciaNome || null,
        timeNome: e.time?.nome || e.timeNome || null,
      })),
    }));

    const observacoes = (s.observacoes || []).map((o) => {
      const jog = (s.jogadores || []).find((j) => String(j.id) === String(o.jogadorId));
      return {
        jogadorNome: jog?.nome || o.jogadorNome || null,
        tipo: o.tipo || "OBSERVACAO",
        horario: o.horario || null,
        texto: o.texto || null,
      };
    });

    // Horário de Brasília (não UTC) — evita súmula “1 dia à frente” à noite
    const agora = (() => {
      try {
        return new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).replace(" ", "T");
      } catch (_) {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      }
    })();
    return {
      pelada: {
        id: s.peladaId || null,
        nome: s.nome || "Minha pelada",
        status: "ENCERRADA",
        criadaEm: s.criadaEm || agora,
        encerradaEm: agora,
      },
      classificacao,
      times,
      artilharia,
      golsSofridos,
      cartoesAmarelos,
      cartoesVermelhos,
      totalAmarelos: cartoesAmarelos.reduce((a, c) => a + c.quantidade, 0),
      totalVermelhos: cartoesVermelhos.reduce((a, c) => a + c.quantidade, 0),
      golsContra,
      observacoes,
      partidas: partidasResumo,
      premios,
      _local: true,
    };
  }

  return {
    obter,
    iniciarPeladaLocal,
    listarJogadores,
    adicionarJogador,
    atualizarJogador,
    removerJogador,
    sortearTimesLocal,
    listarTimes,
    listarGoleiros,
    atualizarTimeLocal,
    moverJogadorLocal,
    iniciarPartidaLocal,
    salvarPartida,
    atualizarPartida,
    salvarTimes,
    montarDoServidor,
    hidratarTimesDoServidor,
    isolarPartidaAberta,
    limpar,
    limparPartidaAberta,
    finalizarPartidaLocal,
    cancelarPartidaLocal,
    salvarCronometro,
    lerCronometro,
    limparCronometro,
    adicionarObservacaoLocal,
    listarObservacoes,
    removerObservacaoLocal,
    montarPayloadSync,
    montarResumoLocal,
    novoClientLanceId,
    enfileirarLance,
    listarLancesPendentes,
    removerLancePendente,
    registrarTentativa,
    marcarFinalizarPendente,
    temFinalizarPendente,
    pausarSync,
    syncPausado,
    qtdPendentes,
    temJogoLocal,
    temNaoGravado,
    temMudancaParaEnviar,
    contaUsaRevisao,
    atrasadoPara,
    confirmarEnvio,
    assumirSobreConta,
    religarPelada,
    contemTudoDe,
    temPartidaAberta,
    temRodadasOuPartida,
    temTimesOuRodadas,
  };
})();
