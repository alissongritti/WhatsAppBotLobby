const axios = require("axios");
const { MessageMedia } = require("whatsapp-web.js");
const { getDb } = require("../database");
const profileCardService = require("./profileCardService");
const { limparNickWa } = require("../utils/waFormat");

const STATS_CACHE_TTL_MS = 15 * 1000;
const API_TIMEOUT_MS = 3000;
const REACTION_TIMEOUT_MS = 1500;
const POSJOGO_POLL_MS = 60 * 1000;
const MAX_REACOES_CACHE = 500;

let statsCache = { data: null, expiresAt: 0 };
let matchesCache = { data: null, expiresAt: 0 };
const matchDetailCache = new Map();
const reacoesEnviadas = new Set();
let posJogoIntervalId = null;
let posJogoEmExecucao = false;

function getPanelBaseUrl() {
  return (process.env.CS2_PANEL_URL || "http://127.0.0.1:8888").replace(
    /\/+$/,
    "",
  );
}

function getSitePublicUrl() {
  return (
    process.env.ALIADOS_SITE_URL || "https://aliadosgaming.duckdns.org:8888"
  );
}

function limparCacheStats() {
  statsCache = { data: null, expiresAt: 0 };
  matchesCache = { data: null, expiresAt: 0 };
  matchDetailCache.clear();
}

function limparCacheReacoes() {
  reacoesEnviadas.clear();
}

// ─── CONFIGURAÇÃO DO GRUPO ALIADOS ────────────────────────────────────────────

async function getGrupoAliadosId() {
  try {
    const db = getDb();
    const row = await db.get(
      "SELECT valor FROM config WHERE chave = 'grupo_aliados_id'",
    );
    if (row?.valor && row.valor.trim()) {
      return row.valor.trim();
    }
  } catch (e) {}

  const envId = (process.env.GRUPO_ALIADOS_ID || "").trim();
  if (!envId || envId === "SEU_GRUPO_ALIADOS@g.us") return null;
  return envId;
}

async function setGrupoAliadosId(groupId) {
  const db = getDb();
  const cleanId = String(groupId || "").trim();
  await db.run(
    `INSERT INTO config (chave, valor) VALUES ('grupo_aliados_id', ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    [cleanId],
  );
  return cleanId;
}

async function isGrupoAliados(groupId) {
  if (!groupId) return false;
  const aliadosId = await getGrupoAliadosId();
  if (!aliadosId) return false;
  return String(groupId).trim() === aliadosId;
}

// ─── CONFIGURAÇÃO DO RESUMO AUTOMÁTICO PÓS-JOGO ───────────────────────────────

async function isPosJogoAtivo() {
  try {
    const db = getDb();
    const row = await db.get(
      "SELECT valor FROM config WHERE chave = 'posjogo_ativo'",
    );
    if (row && row.valor !== undefined && row.valor !== null) {
      return row.valor === "1" || row.valor === "true";
    }
  } catch (e) {}
  return true; // Ativo por padrão no grupo do Aliados
}

async function setPosJogoAtivo(ativo) {
  const db = getDb();
  const val = ativo ? "1" : "0";
  await db.run(
    `INSERT INTO config (chave, valor) VALUES ('posjogo_ativo', ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    [val],
  );
  return Boolean(ativo);
}

async function getUltimoMatchAnunciado() {
  try {
    const db = getDb();
    const row = await db.get(
      "SELECT valor FROM config WHERE chave = 'ultimo_match_anunciado'",
    );
    return row?.valor || null;
  } catch (e) {
    return null;
  }
}

async function setUltimoMatchAnunciado(key) {
  const db = getDb();
  await db.run(
    `INSERT INTO config (chave, valor) VALUES ('ultimo_match_anunciado', ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    [String(key)],
  );
}

function compararMatchKey(mid, mnum, savedKey) {
  const [sMidStr, sMnumStr] = String(savedKey || "0:0").split(":");
  const sMid = parseInt(sMidStr, 10) || 0;
  const sMnum = parseInt(sMnumStr, 10) || 0;
  if (mid > sMid) return 1;
  if (mid < sMid) return -1;
  if (mnum > sMnum) return 1;
  if (mnum < sMnum) return -1;
  return 0;
}

async function verificarNovoPosJogo(client) {
  if (posJogoEmExecucao || !client) return { sent: false, reason: "busy" };
  posJogoEmExecucao = true;

  try {
    const groupId = await getGrupoAliadosId();
    if (!groupId) return { sent: false, reason: "no_group" };
    if (!(await isPosJogoAtivo())) return { sent: false, reason: "disabled" };

    const matches = await fetchMatches(true);
    if (!matches || matches.length === 0) {
      return { sent: false, reason: "no_matches" };
    }

    const latest = matches[0];
    const mid = Number(latest.matchid);
    const mnum = Number(latest.mapnumber || 0);
    const latestKey = `${mid}:${mnum}`;

    const savedKey = await getUltimoMatchAnunciado();
    if (!savedKey) {
      // Primeira inicialização: marca o último jogo atual sem spammar histórico antigo
      await setUltimoMatchAnunciado(latestKey);
      console.log(
        `🏁 Monitor pós-jogo inicializado na partida #${mid} (aguardando próximos jogos).`,
      );
      return { sent: false, reason: "seeded", key: latestKey };
    }

    if (compararMatchKey(mid, mnum, savedKey) <= 0) {
      return { sent: false, reason: "up_to_date" };
    }

    // Nova partida finalizada detectada!
    limparCacheStats();
    const detail = await fetchMatchDetail(mid, mnum);
    await setUltimoMatchAnunciado(latestKey);

    const mapa = String(detail.map || "-")
      .replace(/^de_/i, "")
      .toUpperCase();
    const siteUrl = getSitePublicUrl();
    const sb = Array.isArray(detail.scoreboard) ? detail.scoreboard : [];
    const mvp = sb.find((p) => p.is_mvp) || detail.mvp;
    const demoLine = detail.demo?.url
      ? `\n🎬 *Demo (${detail.demo.size_mb || "?"} MB):* ${siteUrl}${detail.demo.url}`
      : "";
    const mvpLine = mvp
      ? `\n👑 *MVP:* ${limparNickWa(mvp.name)} (${mvp.kills}/${mvp.deaths}/${mvp.assists || 0} • Rtg ${Number(mvp.rating || 0).toFixed(2)})`
      : "";

    const caption =
      `🏁 *FIM DE JOGO — PARTIDA #${detail.matchid} (${mapa})*\n` +
      `🏆 *${limparNickWa(detail.team1_name)}* ${detail.team1_score} × ${detail.team2_score} *${limparNickWa(detail.team2_name)}*` +
      mvpLine +
      demoLine +
      `\n🌐 ${siteUrl}`;

    let enviouPng = false;
    if (client.pupBrowser) {
      try {
        const card = await profileCardService.renderMatchCardPng({
          match: detail,
          siteUrl: siteUrl.replace(/^https?:\/\//, ""),
          isAuto: true,
          browser: client.pupBrowser,
        });
        const media = new MessageMedia("image/png", card.base64, card.filename);
        await client.sendMessage(groupId, media, { caption });
        enviouPng = true;
      } catch (pngErr) {
        console.error(
          "⚠️ Falha ao enviar card PNG pós-jogo, usando fallback em texto:",
          pngErr.message,
        );
      }
    }

    if (!enviouPng) {
      await client.sendMessage(groupId, caption);
    }

    console.log(
      `🏁 Resumo pós-jogo da partida #${mid} enviado no grupo do Aliados!`,
    );
    return { sent: true, matchid: mid, png: enviouPng };
  } catch (err) {
    console.error("⚠️ Erro no monitor pós-jogo:", err.message);
    return { sent: false, reason: "error", error: err.message };
  } finally {
    posJogoEmExecucao = false;
  }
}

function iniciarMonitoramentoPosJogo(client) {
  if (posJogoIntervalId) {
    clearInterval(posJogoIntervalId);
  }
  // Seed imediato para registrar a partida atual sem atraso
  verificarNovoPosJogo(client).catch(() => {});
  posJogoIntervalId = setInterval(() => {
    verificarNovoPosJogo(client).catch(() => {});
  }, POSJOGO_POLL_MS);
  console.log("🏁 Monitoramento automático pós-jogo ativado (ciclo 60s).");
}

function pararMonitoramentoPosJogo() {
  if (posJogoIntervalId) {
    clearInterval(posJogoIntervalId);
    posJogoIntervalId = null;
  }
}

// ─── BOLETIM SEMANAL (TODO DOMINGO NO GRUPO DO ALIADOS) ───────────────────────

async function isBoletimSemanalAtivo() {
  try {
    const db = getDb();
    const row = await db.get(
      "SELECT valor FROM config WHERE chave = 'boletim_semanal_ativo'",
    );
    if (row && row.valor !== undefined && row.valor !== null) {
      return row.valor === "1" || row.valor === "true";
    }
  } catch (e) {}
  return true; // Ativo por padrão
}

async function setBoletimSemanalAtivo(ativo) {
  const db = getDb();
  await db.run(
    `INSERT INTO config (chave, valor) VALUES ('boletim_semanal_ativo', ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    [ativo ? "1" : "0"],
  );
  return Boolean(ativo);
}

async function gerarBoletimSemanal(dias = 7, nowMs = Date.now()) {
  const [stats, allDetails] = await Promise.all([
    fetchStats(true),
    fetchTodosDetalhesPartidas(),
  ]);

  const cutoff = nowMs - dias * 24 * 60 * 60 * 1000;
  const daSemana = (allDetails || []).filter((m) => {
    const dt = m.end_time || m.start_time;
    if (!dt) return false;
    const ts = Date.parse(String(dt).replace(" ", "T"));
    return !isNaN(ts) && ts >= cutoff;
  });

  if (daSemana.length === 0) {
    return { ok: false, reason: "no_matches" };
  }

  let totalRounds = 0;
  const mapasCount = new Map();
  const porPlayer = new Map();
  let melhorAtuacao = null;

  const nameBySteam = new Map(
    (stats.players || []).map((p) => [p.steamid64, p.name]),
  );

  for (const m of daSemana) {
    const rounds = Number(
      m.rounds || Number(m.team1_score || 0) + Number(m.team2_score || 0),
    );
    totalRounds += rounds;
    const mk = String(m.map || "unknown");
    mapasCount.set(mk, (mapasCount.get(mk) || 0) + 1);

    for (const p of m.scoreboard || []) {
      const sid = p.steamid64 || p.name;
      const nome = nameBySteam.get(p.steamid64) || p.name || sid;
      if (!porPlayer.has(sid)) {
        porPlayer.set(sid, {
          steamid64: p.steamid64,
          name: nome,
          jogos: 0,
          vitorias: 0,
          derrotas: 0,
          eloDelta: 0,
          kills: 0,
          deaths: 0,
          damage: 0,
          rounds: 0,
          mvps: 0,
          ratingSum: 0,
        });
      }
      const agg = porPlayer.get(sid);
      agg.jogos++;
      if (p.won) agg.vitorias++;
      else agg.derrotas++;
      agg.eloDelta += Number(p.elo_delta || 0);
      agg.kills += Number(p.kills || 0);
      agg.deaths += Number(p.deaths || 0);
      agg.damage += Number(p.damage || 0);
      agg.rounds += Number(p.rounds || rounds);
      if (p.is_mvp) agg.mvps++;
      agg.ratingSum += Number(p.rating || 0);

      if (
        !melhorAtuacao ||
        Number(p.rating || 0) > melhorAtuacao.rating ||
        (Number(p.rating || 0) === melhorAtuacao.rating &&
          Number(p.adr || 0) > melhorAtuacao.adr)
      ) {
        melhorAtuacao = {
          name: nome,
          rating: Number(p.rating || 0),
          kills: Number(p.kills || 0),
          deaths: Number(p.deaths || 0),
          assists: Number(p.assists || 0),
          adr: Number(p.adr || 0),
          map: mk.replace(/^de_/i, "").toUpperCase(),
          matchid: m.matchid,
        };
      }
    }
  }

  const listaPlayers = [...porPlayer.values()].map((p) => ({
    ...p,
    avgRating: p.jogos > 0 ? p.ratingSum / p.jogos : 0,
    kd: p.deaths > 0 ? p.kills / p.deaths : p.kills,
    adr: p.rounds > 0 ? p.damage / p.rounds : 0,
  }));

  const maisAtivos = [...listaPlayers]
    .sort((a, b) => b.jogos - a.jogos || b.vitorias - a.vitorias)
    .slice(0, 3);

  const poolMin2 = listaPlayers.filter((p) => p.jogos >= 2);
  const poolRanking = poolMin2.length > 0 ? poolMin2 : listaPlayers;

  const destaquePositivo =
    [...poolRanking]
      .filter((p) => p.eloDelta > 0)
      .sort((a, b) => b.eloDelta - a.eloDelta || b.avgRating - a.avgRating)[0] ||
    [...poolRanking].sort((a, b) => b.avgRating - a.avgRating)[0];

  const afundaLobby =
    [...poolRanking]
      .filter((p) => p.eloDelta < 0)
      .sort((a, b) => a.eloDelta - b.eloDelta || a.avgRating - b.avgRating)[0] ||
    null;

  const mapaMaisJogado = [...mapasCount.entries()].sort(
    (a, b) => b[1] - a[1],
  )[0];

  const linhas = [
    `📰 *BOLETIM SEMANAL — ALIADOS GAMING* 📰`,
    `_Resumo dos últimos ${dias} dias_`,
    "",
    `🎮 *${daSemana.length}* partidas jogadas • *${totalRounds}* rounds • *${listaPlayers.length}* jogadores`,
  ];

  if (mapaMaisJogado) {
    linhas.push(
      `🗺️ *Mapa mais jogado:* ${mapaMaisJogado[0].replace(/^de_/i, "").toUpperCase()} (${mapaMaisJogado[1]}x)`,
    );
  }

  linhas.push("", `🏋️ *MAIS ATIVOS DA SEMANA (QUEM MAIS JOGOU):*`);
  maisAtivos.forEach((p, idx) => {
    const medal = ["🥇", "🥈", "🥉"][idx] || "•";
    linhas.push(
      `  ${medal} *${limparNickWa(p.name)}* — *${p.jogos} jogos* (${p.vitorias}V/${p.derrotas}D • Rtg ${p.avgRating.toFixed(2)})`,
    );
  });

  linhas.push("", `🔥 *DESTAQUES DA SEMANA:*`);
  if (destaquePositivo) {
    const eloTxt =
      destaquePositivo.eloDelta > 0
        ? `+*${destaquePositivo.eloDelta} ELO*`
        : `Rtg *${destaquePositivo.avgRating.toFixed(2)}*`;
    linhas.push(
      `  📈 *Em alta:* *${limparNickWa(destaquePositivo.name)}* (${eloTxt} • ${destaquePositivo.vitorias}V/${destaquePositivo.derrotas}D)`,
    );
  }
  if (afundaLobby) {
    linhas.push(
      `  📉 *Afunda-lobby:* *${limparNickWa(afundaLobby.name)}* (*${afundaLobby.eloDelta} ELO* • ${afundaLobby.vitorias}V/${afundaLobby.derrotas}D) 😬`,
    );
  }
  if (melhorAtuacao) {
    linhas.push(
      `  🌟 *Melhor mapa individual:* *${limparNickWa(melhorAtuacao.name)}* — ${melhorAtuacao.kills}/${melhorAtuacao.deaths}/${melhorAtuacao.assists} | ADR ${Math.round(melhorAtuacao.adr)} | Rtg *${melhorAtuacao.rating.toFixed(2)}* (${melhorAtuacao.map} #${melhorAtuacao.matchid})`,
    );
  }

  // Top 3 atual do ranking da temporada
  const top3 = (stats.players || [])
    .filter((p) => (p.matches || 0) >= 1)
    .slice(0, 3);
  if (top3.length > 0) {
    linhas.push("", `🏆 *TOP 3 ATUAL DO RANKING:*`);
    top3.forEach((p, idx) => {
      const medal = ["🥇", "🥈", "🥉"][idx];
      linhas.push(
        `  ${medal} *${limparNickWa(p.name)}* — ${p.elo} ELO (Rtg ${Number(p.rating).toFixed(2)})`,
      );
    });
  }

  // Pitada da Zoeira (1 melhor + 1 pior pra resenha)
  const zBest = (stats.zoeira?.best || []).slice(0, 2);
  const zWorst = (stats.zoeira?.worst || []).slice(0, 2);
  if (zBest.length > 0 || zWorst.length > 0) {
    linhas.push("", `🎭 *ZOEIRA DA TEMPORADA:*`);
    for (const a of zBest) {
      if (a?.winner) {
        linhas.push(`  ${a.icon} *${a.title}:* ${limparNickWa(a.winner.name)} _(${a.winner.value})_`);
      }
    }
    for (const a of zWorst) {
      if (a?.winner) {
        linhas.push(`  ${a.icon} *${a.title}:* ${limparNickWa(a.winner.name)} _(${a.winner.value})_`);
      }
    }
  }

  linhas.push("", `🌐 *Painel completo:* ${getSitePublicUrl()}`);
  return {
    ok: true,
    texto: linhas.join("\n"),
    partidasCount: daSemana.length,
  };
}

// ─── CLIENTE HTTP DO PAINEL LOCAL ─────────────────────────────────────────────

async function fetchStats(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && statsCache.data && now < statsCache.expiresAt) {
    return statsCache.data;
  }

  const res = await axios.get(`${getPanelBaseUrl()}/api/stats`, {
    timeout: API_TIMEOUT_MS,
  });
  if (!res.data || !res.data.ok) {
    throw new Error(res.data?.error || "Falha ao consultar /api/stats");
  }

  statsCache = {
    data: res.data,
    expiresAt: now + STATS_CACHE_TTL_MS,
  };
  return res.data;
}

async function fetchPlayer(steamid64, timeoutMs = API_TIMEOUT_MS) {
  const res = await axios.get(
    `${getPanelBaseUrl()}/api/player/${encodeURIComponent(steamid64)}`,
    { timeout: timeoutMs },
  );
  if (!res.data || !res.data.ok || !res.data.player) {
    throw new Error(res.data?.error || "Jogador não encontrado no painel");
  }
  return res.data.player;
}

async function fetchHeadToHead(p1SteamId, p2SteamId, timeoutMs = API_TIMEOUT_MS) {
  const res = await axios.get(
    `${getPanelBaseUrl()}/api/h2h?p1=${encodeURIComponent(p1SteamId)}&p2=${encodeURIComponent(p2SteamId)}`,
    { timeout: timeoutMs },
  );
  if (!res.data || !res.data.ok) {
    throw new Error(res.data?.error || "Falha ao consultar /api/h2h");
  }
  const d = res.data;
  const duels = d.duels || {};
  const juntosTotal = Number(d.matches_together || 0);
  const juntosWins = Number(d.wins_together || 0);
  return {
    duelsTotal: Number(duels.total || 0),
    p1DuelKills: Number(duels.p1_kills || 0),
    p2DuelKills: Number(duels.p2_kills || 0),
    p1DuelHs: Number(duels.p1_hs || 0),
    p2DuelHs: Number(duels.p2_hs || 0),
    demosWithDuels: Number(duels.demos_with_duels || 0),
    totalDemosIndexed: Number(duels.total_demos_indexed || 0),
    contraTotal: Number(d.matches_against || 0),
    p1WinsContra: Number(d.p1_wins_against || 0),
    p2WinsContra: Number(d.p2_wins_against || 0),
    juntosTotal,
    juntosWins,
    juntosLosses: Math.max(0, juntosTotal - juntosWins),
    juntosWinrate: Math.round(Number(d.winrate_together || 0)),
  };
}

async function fetchStatus() {
  const res = await axios.get(`${getPanelBaseUrl()}/api/status`, {
    timeout: API_TIMEOUT_MS,
  });
  return res.data;
}

async function fetchMatches(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && matchesCache.data && now < matchesCache.expiresAt) {
    return matchesCache.data;
  }

  const res = await axios.get(`${getPanelBaseUrl()}/api/matches`, {
    timeout: API_TIMEOUT_MS,
  });
  if (!res.data || !res.data.ok) {
    throw new Error(res.data?.error || "Falha ao consultar /api/matches");
  }

  matchesCache = {
    data: res.data.matches || [],
    expiresAt: now + STATS_CACHE_TTL_MS,
  };
  return matchesCache.data;
}

async function fetchMatchDetail(matchid, mapnumber = 0) {
  const key = `${matchid}:${mapnumber}`;
  if (matchDetailCache.has(key)) {
    return matchDetailCache.get(key);
  }

  const res = await axios.get(
    `${getPanelBaseUrl()}/api/match/${encodeURIComponent(matchid)}/${encodeURIComponent(mapnumber)}`,
    { timeout: API_TIMEOUT_MS },
  );
  if (!res.data || !res.data.ok || !res.data.match) {
    throw new Error(res.data?.error || "Partida não encontrada no painel");
  }

  matchDetailCache.set(key, res.data.match);
  return res.data.match;
}

async function fetchTodosDetalhesPartidas() {
  const matches = await fetchMatches();
  const detalhes = [];
  const LOTE = 8;

  for (let i = 0; i < matches.length; i += LOTE) {
    const slice = matches.slice(i, i + LOTE);
    const resLote = await Promise.allSettled(
      slice.map((m) => fetchMatchDetail(m.matchid, m.mapnumber || 0)),
    );
    for (const r of resLote) {
      if (r.status === "fulfilled" && r.value) {
        detalhes.push(r.value);
      }
    }
  }

  return detalhes;
}

// ─── NORMALIZAÇÃO E MATCHING DE NICKS ─────────────────────────────────────────

function normalizarTexto(texto) {
  return String(texto || "")
    .normalize("NFKC")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizarCompacto(texto) {
  return normalizarTexto(texto).replace(/\s+/g, "");
}

function normalizarLeet(texto) {
  return normalizarCompacto(texto)
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t");
}

function extrairTokens(texto) {
  return normalizarTexto(texto)
    .split(" ")
    .filter((t) => t.length >= 2);
}

/**
 * Tenta casar automaticamente um nick do bot com um único jogador do site.
 * Só retorna resultado quando há correspondência clara e sem ambiguidade.
 */
function encontrarMatchAutomatico(botNick, sitePlayers) {
  const botComp = normalizarCompacto(botNick);
  const botLeet = normalizarLeet(botNick);
  const botTokens = extrairTokens(botNick);

  if (botComp.length < 2 || !Array.isArray(sitePlayers) || !sitePlayers.length) {
    return null;
  }

  // Tier 1: igualdade exata compacta (ex: "RLK 🦔" === "RLK", "[Eufrasin]" === "Eufrasin")
  const exact = sitePlayers.filter(
    (p) => normalizarCompacto(p.name) === botComp,
  );
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;

  // Tier 2: igualdade com leet (ex: "high" === "h1gh")
  if (botLeet.length >= 3) {
    const leet = sitePlayers.filter((p) => normalizarLeet(p.name) === botLeet);
    if (leet.length === 1) return leet[0];
    if (leet.length > 1) return null;
  }

  // Tier 3: token completo idêntico (ex: "comar" em "Comar - Re <3", "doglera" em "Meu Pai doglera")
  if (botComp.length >= 3) {
    const tokenMatches = sitePlayers.filter((p) => {
      const siteTokens = extrairTokens(p.name);
      if (siteTokens.includes(botComp)) return true;
      const siteComp = normalizarCompacto(p.name);
      if (siteComp.length >= 4 && botTokens.includes(siteComp)) return true;
      return botTokens.some((bt) => bt.length >= 4 && siteTokens.includes(bt));
    });
    if (tokenMatches.length === 1) return tokenMatches[0];
    if (tokenMatches.length > 1) return null;
  }

  // Tier 4: prefixo/substring de alta confiança (ex: "son" -> "sonZERA", "Drox" -> "Drox012", "Soneca" -> "Sonec")
  if (botComp.length >= 3) {
    const subMatches = sitePlayers.filter((p) => {
      const siteComp = normalizarCompacto(p.name);
      if (siteComp.length < 3) return false;
      if (siteComp.startsWith(botComp) || botComp.startsWith(siteComp)) {
        return Math.min(siteComp.length, botComp.length) >= 3;
      }
      if (
        (botComp.length >= 4 && siteComp.includes(botComp)) ||
        (siteComp.length >= 4 && botComp.includes(siteComp))
      ) {
        return true;
      }
      return false;
    });
    if (subMatches.length === 1) return subMatches[0];
  }

  return null;
}

/**
 * Busca jogadores no site por SteamID64 ou parte do nome (para comandos interativos).
 */
function buscarJogadoresNoSite(query, sitePlayers) {
  const raw = String(query || "").trim();
  if (!raw || !Array.isArray(sitePlayers)) return [];

  if (/^7656119\d{10}$/.test(raw)) {
    const found = sitePlayers.find((p) => p.steamid64 === raw);
    return found ? [found] : [];
  }

  const qComp = normalizarCompacto(raw);
  const qLeet = normalizarLeet(raw);
  if (!qComp) return [];

  const exact = sitePlayers.filter((p) => normalizarCompacto(p.name) === qComp);
  if (exact.length > 0) return exact;

  if (qLeet.length >= 3) {
    const leet = sitePlayers.filter((p) => normalizarLeet(p.name) === qLeet);
    if (leet.length > 0) return leet;
  }

  const starts = sitePlayers.filter((p) => {
    const sc = normalizarCompacto(p.name);
    const tokens = extrairTokens(p.name);
    return sc.startsWith(qComp) || tokens.some((t) => t.startsWith(qComp));
  });
  if (starts.length > 0) {
    return starts.sort((a, b) => (b.matches || 0) - (a.matches || 0));
  }

  const contains = sitePlayers.filter((p) => {
    const sc = normalizarCompacto(p.name);
    const sl = normalizarLeet(p.name);
    return (
      sc.includes(qComp) ||
      (qComp.length >= 3 && qComp.includes(sc) && sc.length >= 3) ||
      (qLeet.length >= 3 && sl.includes(qLeet))
    );
  });
  return contains.sort((a, b) => (b.matches || 0) - (a.matches || 0));
}

// ─── CRUD DE VÍNCULOS (player_links) ──────────────────────────────────────────

async function getVinculoPorWaId(waId) {
  const db = getDb();
  return db.get("SELECT * FROM player_links WHERE wa_id = ?", [waId]);
}

async function getVinculoPorSteamId(steamid64) {
  const db = getDb();
  return db.get("SELECT * FROM player_links WHERE steamid64 = ?", [steamid64]);
}

async function listarVinculos() {
  const db = getDb();
  return db.all(`
    SELECT pl.wa_id, pl.steamid64, pl.steam_name, pl.origem, pl.atualizado_em, n.nome AS bot_nick
    FROM player_links pl
    LEFT JOIN nicks n ON n.id = pl.wa_id
    ORDER BY LOWER(COALESCE(n.nome, pl.steam_name, pl.wa_id)) ASC
  `);
}

async function listarTodosNicksBot() {
  const db = getDb();
  return db.all("SELECT id, nome FROM nicks ORDER BY LOWER(nome) ASC");
}

/**
 * Lista todos os jogadores reais que já interagiram no grupo do Aliados
 * (participaram de lobbies no grupo ou cadastraram patente), incluindo
 * quem nunca definiu !nick.
 */
async function listarUsuariosAliados() {
  const db = getDb();
  const groupId = await getGrupoAliadosId();
  if (!groupId) return listarTodosNicksBot();

  try {
    const rows = await db.all(
      `SELECT u.id, n.nome AS nome
       FROM (
         SELECT DISTINCT jp.jogador_id AS id
         FROM jogadores_partida jp
         JOIN partidas p ON p.id = jp.partida_id
         WHERE p.group_id = ?
           AND COALESCE(jp.is_complete, 0) = 0
           AND jp.jogador_id NOT LIKE 'complete_%'
         UNION
         SELECT DISTINCT wa_id AS id
         FROM player_ranks
         WHERE wa_id NOT LIKE 'steam:%'
       ) u
       LEFT JOIN nicks n ON n.id = u.id
       ORDER BY LOWER(COALESCE(n.nome, u.id)) ASC`,
      [groupId],
    );
    if (rows.length > 0) return rows;
  } catch (e) {}

  return listarTodosNicksBot();
}

async function salvarVinculo(waId, steamid64, steamName, origem = "manual") {
  const db = getDb();
  await db.run(
    `INSERT INTO player_links (wa_id, steamid64, steam_name, origem, atualizado_em)
     VALUES (?, ?, ?, ?, datetime('now', 'localtime'))
     ON CONFLICT(wa_id) DO UPDATE SET
       steamid64 = excluded.steamid64,
       steam_name = excluded.steam_name,
       origem = excluded.origem,
       atualizado_em = datetime('now', 'localtime')`,
    [waId, steamid64, steamName || null, origem],
  );
}

async function removerVinculo(waId) {
  const db = getDb();
  const result = await db.run("DELETE FROM player_links WHERE wa_id = ?", [
    waId,
  ]);
  return result.changes > 0;
}

async function buscarUsuarioBot(query) {
  const raw = String(query || "").trim();
  if (!raw) return [];

  const db = getDb();
  // Por wa_id ou número
  const apenasDigitos = raw.replace(/\D/g, "");
  if (raw.includes("@") || apenasDigitos.length >= 10) {
    const waId = raw.includes("@") ? raw : `${apenasDigitos}@c.us`;
    const nickRow = await db.get("SELECT id, nome FROM nicks WHERE id = ?", [
      waId,
    ]);
    return [{ id: waId, nome: nickRow ? nickRow.nome : waId }];
  }

  const todos = await listarTodosNicksBot();
  const qComp = normalizarCompacto(raw);
  if (!qComp) return [];

  const exact = todos.filter((u) => normalizarCompacto(u.nome) === qComp);
  if (exact.length > 0) return exact;

  const starts = todos.filter((u) =>
    normalizarCompacto(u.nome).startsWith(qComp),
  );
  if (starts.length > 0) return starts;

  return todos.filter((u) => normalizarCompacto(u.nome).includes(qComp));
}

async function executarAutoVinculo() {
  const stats = await fetchStats(true);
  const sitePlayers = stats.players || [];
  const botUsers = await listarTodosNicksBot();
  const vinculosAtuais = await listarVinculos();

  const waVinculados = new Set(vinculosAtuais.map((v) => v.wa_id));
  const steamUsados = new Set(vinculosAtuais.map((v) => v.steamid64));

  const novosVinculos = [];
  const pendentes = [];

  for (const user of botUsers) {
    if (waVinculados.has(user.id)) continue;

    const disponiveis = sitePlayers.filter((p) => !steamUsados.has(p.steamid64));
    const match = encontrarMatchAutomatico(user.nome, disponiveis);

    if (match) {
      await salvarVinculo(user.id, match.steamid64, match.name, "auto");
      waVinculados.add(user.id);
      steamUsados.add(match.steamid64);
      novosVinculos.push({
        wa_id: user.id,
        bot_nick: user.nome,
        steamid64: match.steamid64,
        steam_name: match.name,
      });
    } else {
      pendentes.push(user);
    }
  }

  const siteSemDono = sitePlayers.filter((p) => !steamUsados.has(p.steamid64));

  return {
    novosVinculos,
    totalJaVinculados: vinculosAtuais.length,
    pendentes,
    siteSemDono,
  };
}

/**
 * Resolve um jogador do site a partir de um waId (próprio ou mencionado) ou de uma string query.
 * Retorna { ok: true, player, via } ou { ok: false, reason, matches? }.
 */
async function resolverJogador({ waId = null, query = null, statsData = null }) {
  const stats = statsData || (await fetchStats());
  const players = stats.players || [];
  const bySteam = new Map(players.map((p) => [p.steamid64, p]));

  // 1. Consulta por waId (próprio ou @menção)
  if (waId && !query) {
    const vinculo = await getVinculoPorWaId(waId);
    if (vinculo) {
      const player = bySteam.get(vinculo.steamid64);
      if (player) return { ok: true, player, via: "link" };
    }

    const db = getDb();
    const nickRow = await db.get("SELECT nome FROM nicks WHERE id = ?", [waId]);
    if (nickRow?.nome) {
      const auto = encontrarMatchAutomatico(nickRow.nome, players);
      if (auto) return { ok: true, player: auto, via: "auto" };
    }

    return { ok: false, reason: "not_linked" };
  }

  // 2. Consulta por texto (nick do bot vinculado ou nick/steamid do site)
  const q = String(query || "").trim();
  if (!q) return { ok: false, reason: "empty" };

  // Primeiro tenta ver se bate com algum nick do bot que tenha vínculo explícito
  const botMatches = await buscarUsuarioBot(q);
  if (botMatches.length === 1) {
    const vinculo = await getVinculoPorWaId(botMatches[0].id);
    if (vinculo && bySteam.has(vinculo.steamid64)) {
      return { ok: true, player: bySteam.get(vinculo.steamid64), via: "link" };
    }
  }

  // Depois busca diretamente no site
  const siteMatches = buscarJogadoresNoSite(q, players);
  if (siteMatches.length === 1) {
    return { ok: true, player: siteMatches[0], via: "site" };
  }
  if (siteMatches.length > 1) {
    // Se algum tem exatamente o mesmo nick normalizado, prefere ele
    const qComp = normalizarCompacto(q);
    const exact = siteMatches.filter(
      (p) => normalizarCompacto(p.name) === qComp,
    );
    if (exact.length === 1) return { ok: true, player: exact[0], via: "site" };
    return { ok: false, reason: "ambiguous", matches: siteMatches.slice(0, 6) };
  }

  // Última tentativa: se achou 1 usuário do bot sem vínculo manual, tenta auto-match do nick dele
  if (botMatches.length === 1) {
    const auto = encontrarMatchAutomatico(botMatches[0].nome, players);
    if (auto) return { ok: true, player: auto, via: "auto" };
  }

  return { ok: false, reason: "not_found" };
}

/**
 * Fallback para jogadores/completes que não estão no /api/stats (ex: não-VIPs):
 * busca o steamid64 nos scoreboards do histórico de partidas do MatchZy.
 */
async function buscarSteamIdNoHistorico(query) {
  const q = String(query || "").trim();
  if (!q) return null;

  try {
    const allDetails = await fetchTodosDetalhesPartidas();
    const porSteam = new Map();
    for (const m of allDetails) {
      for (const p of m.scoreboard || []) {
        if (!p.steamid64 || !p.name) continue;
        if (!porSteam.has(p.steamid64)) {
          porSteam.set(p.steamid64, {
            steamid64: p.steamid64,
            name: p.name,
            matches: 0,
          });
        }
        porSteam.get(p.steamid64).matches++;
      }
    }

    const candidatos = buscarJogadoresNoSite(q, [...porSteam.values()]);
    if (candidatos.length === 1) return candidatos[0];
    if (candidatos.length > 1) {
      const qLeet = normalizarLeet(q);
      const exact = candidatos.filter(
        (c) =>
          normalizarCompacto(c.name) === normalizarCompacto(q) ||
          (qLeet.length >= 3 && normalizarLeet(c.name) === qLeet),
      );
      if (exact.length === 1) return exact[0];
    }
    return null;
  } catch (e) {
    return null;
  }
}

// ─── CONFRONTO DIRETO (H2H) & RESUMO SEMANAL ──────────────────────────────────

function calcularConfrontoDireto(p1Detail, p2Detail) {
  const m1List = p1Detail?.recent_matches || [];
  const m2Map = new Map();
  for (const m of p2Detail?.recent_matches || []) {
    m2Map.set(`${m.matchid}:${m.mapnumber}`, m);
  }

  let contraTotal = 0;
  let p1WinsContra = 0;
  let p2WinsContra = 0;
  let juntosTotal = 0;
  let juntosWins = 0;
  let juntosLosses = 0;

  for (const m1 of m1List) {
    const key = `${m1.matchid}:${m1.mapnumber}`;
    const m2 = m2Map.get(key);
    if (!m2) continue;

    if (m1.team && m2.team && m1.team === m2.team) {
      juntosTotal++;
      if (m1.won) juntosWins++;
      else juntosLosses++;
    } else {
      contraTotal++;
      if (m1.won) p1WinsContra++;
      else if (m2.won) p2WinsContra++;
    }
  }

  return {
    contraTotal,
    p1WinsContra,
    p2WinsContra,
    juntosTotal,
    juntosWins,
    juntosLosses,
    juntosWinrate:
      juntosTotal > 0 ? Math.round((juntosWins / juntosTotal) * 100) : 0,
  };
}

function calcularResumoSemanal(playerDetail, dias = 7, nowMs = Date.now()) {
  const cutoff = nowMs - dias * 24 * 60 * 60 * 1000;
  let eloDelta = 0;
  let jogos = 0;
  let vitorias = 0;
  let derrotas = 0;

  for (const m of playerDetail?.recent_matches || []) {
    if (!m.date) continue;
    const ts = Date.parse(String(m.date).replace(" ", "T"));
    if (isNaN(ts) || ts < cutoff) continue;
    jogos++;
    eloDelta += Number(m.elo_delta || 0);
    if (m.won) vitorias++;
    else derrotas++;
  }

  return { jogos, vitorias, derrotas, eloDelta };
}

function contarSequenciaDerrotas(form) {
  if (!Array.isArray(form)) return 0;
  let streak = 0;
  for (const res of form) {
    if (res === "L") streak++;
    else break;
  }
  return streak;
}

// ─── RELAÇÕES (CARRASCOS, FREGUESES, PARCEIROS) E MAPAS DO SERVIDOR ───────────

function calcularRelacoesJogador(steamid64, allMatchDetails, nameBySteam = {}) {
  const parceirosMap = new Map();
  const adversariosMap = new Map();
  const mapasMap = new Map();
  let totalPartidas = 0;

  for (const match of allMatchDetails || []) {
    const sb = Array.isArray(match.scoreboard) ? match.scoreboard : [];
    const me = sb.find((p) => p.steamid64 === steamid64);
    if (!me) continue;

    totalPartidas++;

    // Estatística histórica de mapas do jogador
    const mapKey = match.map || "unknown";
    if (!mapasMap.has(mapKey)) {
      mapasMap.set(mapKey, {
        map: mapKey,
        matches: 0,
        wins: 0,
        losses: 0,
        kills: 0,
        deaths: 0,
      });
    }
    const ms = mapasMap.get(mapKey);
    ms.matches++;
    if (me.won) ms.wins++;
    else ms.losses++;
    ms.kills += Number(me.kills || 0);
    ms.deaths += Number(me.deaths || 0);

    for (const other of sb) {
      if (!other.steamid64 || other.steamid64 === steamid64) continue;

      const mesmoTime =
        me.team && other.team
          ? me.team === other.team
          : Boolean(me.won) === Boolean(other.won);

      const targetMap = mesmoTime ? parceirosMap : adversariosMap;
      if (!targetMap.has(other.steamid64)) {
        targetMap.set(other.steamid64, {
          steamid64: other.steamid64,
          name: nameBySteam[other.steamid64] || other.name || other.steamid64,
          jogos: 0,
          vitorias: 0,
          derrotas: 0,
        });
      }
      const entry = targetMap.get(other.steamid64);
      entry.jogos++;
      if (me.won) entry.vitorias++;
      else entry.derrotas++;
    }
  }

  const enriquecer = (list) =>
    list.map((e) => ({
      ...e,
      winrate: e.jogos > 0 ? Math.round((e.vitorias / e.jogos) * 100) : 0,
      lossrate: e.jogos > 0 ? Math.round((e.derrotas / e.jogos) * 100) : 0,
    }));

  const adversarios = enriquecer([...adversariosMap.values()]);
  const parceiros = enriquecer([...parceirosMap.values()]);

  const filtrarMinJogos = (list, pred) => {
    const validos = list.filter(pred);
    const min2 = validos.filter((e) => e.jogos >= 2);
    return min2.length > 0
      ? { items: min2, minJogos: 2 }
      : { items: validos, minJogos: 1 };
  };

  // Carrascos: adversários contra quem o jogador mais perde
  const carrascosPool = filtrarMinJogos(adversarios, (e) => e.derrotas > 0);
  const carrascos = [...carrascosPool.items].sort(
    (a, b) =>
      b.lossrate - a.lossrate ||
      b.derrotas - a.derrotas ||
      b.jogos - a.jogos ||
      a.name.localeCompare(b.name),
  );

  // Fregueses: adversários contra quem o jogador mais ganha
  const freguesesPool = filtrarMinJogos(adversarios, (e) => e.vitorias > 0);
  const fregueses = [...freguesesPool.items].sort(
    (a, b) =>
      b.winrate - a.winrate ||
      b.vitorias - a.vitorias ||
      b.jogos - a.jogos ||
      a.name.localeCompare(b.name),
  );

  // Melhores parceiros: colegas de time com maior winrate
  const bonsParceirosPool = filtrarMinJogos(parceiros, (e) => e.vitorias > 0);
  const melhoresParceiros = [...bonsParceirosPool.items].sort(
    (a, b) =>
      b.winrate - a.winrate ||
      b.vitorias - a.vitorias ||
      b.jogos - a.jogos ||
      a.name.localeCompare(b.name),
  );

  // Piores parceiros (zicas): colegas de time com menor winrate
  const mausParceirosPool = filtrarMinJogos(parceiros, (e) => e.derrotas > 0);
  const pioresParceiros = [...mausParceirosPool.items].sort(
    (a, b) =>
      b.lossrate - a.lossrate ||
      b.derrotas - a.derrotas ||
      b.jogos - a.jogos ||
      a.name.localeCompare(b.name),
  );

  const mapas = [...mapasMap.values()].map((m) => ({
    map: m.map,
    matches: m.matches,
    wins: m.wins,
    losses: m.losses,
    kills: m.kills,
    deaths: m.deaths,
    winrate: m.matches > 0 ? Math.round((m.wins / m.matches) * 1000) / 10 : 0,
    kd: m.deaths > 0 ? Math.round((m.kills / m.deaths) * 100) / 100 : m.kills,
  }));

  return {
    totalPartidas,
    carrascos,
    carrascosMinJogos: carrascosPool.minJogos,
    fregueses,
    freguesesMinJogos: freguesesPool.minJogos,
    melhoresParceiros,
    melhoresParceirosMinJogos: bonsParceirosPool.minJogos,
    pioresParceiros,
    pioresParceirosMinJogos: mausParceirosPool.minJogos,
    mapas,
  };
}

function calcularMapasServidor(matches) {
  const agg = new Map();
  const total = (matches || []).length;

  for (const m of matches || []) {
    const key = m.map || "unknown";
    if (!agg.has(key)) {
      agg.set(key, {
        map: key,
        matches: 0,
        rounds: 0,
        lastPlayed: m.start_time || m.end_time || "",
      });
    }
    const st = agg.get(key);
    st.matches++;
    st.rounds += Number(m.rounds || (m.team1_score || 0) + (m.team2_score || 0));
  }

  return [...agg.values()]
    .map((m) => ({
      ...m,
      pct: total > 0 ? Math.round((m.matches / total) * 1000) / 10 : 0,
      avgRounds: m.matches > 0 ? Math.round((m.rounds / m.matches) * 10) / 10 : 0,
    }))
    .sort((a, b) => b.matches - a.matches || b.rounds - a.rounds);
}

// ─── BALANCEAMENTO EXATO DE TIMES (!times) ────────────────────────────────────

function balancearTimes(jogadores) {
  const lista = (jogadores || []).map((j) => {
    const matches = Number(j.matches || 0);
    const elo = Number(j.elo || 1100);
    const rating = Number(j.rating || 1.0);
    const calibrado = Boolean(j.calibrado);
    const temStatsServidor = matches > 0;
    const score = elo + (temStatsServidor ? Math.round((rating - 1.0) * 40) : 0);
    return {
      ...j,
      elo,
      rating,
      matches,
      calibrado,
      score,
    };
  });

  const n = lista.length;
  if (n < 2) return null;

  const tamanhoA = Math.floor(n / 2);
  let melhor = null;

  // Para n <= 12, busca exata de todas as combinações C(n, floor(n/2))
  const indicesA = [];
  function explorar(start) {
    if (indicesA.length === tamanhoA) {
      const setA = new Set(indicesA);
      let somaEloA = 0;
      let somaEloB = 0;
      let somaScoreA = 0;
      let somaScoreB = 0;
      let countB = 0;

      for (let i = 0; i < n; i++) {
        if (setA.has(i)) {
          somaEloA += lista[i].elo;
          somaScoreA += lista[i].score;
        } else {
          somaEloB += lista[i].elo;
          somaScoreB += lista[i].score;
          countB++;
        }
      }

      const avgEloA = somaEloA / tamanhoA;
      const avgEloB = somaEloB / countB;
      const avgScoreA = somaScoreA / tamanhoA;
      const avgScoreB = somaScoreB / countB;

      const diffElo = Math.abs(avgEloA - avgEloB);
      const diffScore = Math.abs(avgScoreA - avgScoreB);
      const custo = diffElo * 10 + diffScore;

      if (!melhor || custo < melhor.custo) {
        melhor = {
          custo,
          indicesA: [...indicesA],
          avgEloA,
          avgEloB,
        };
      }
      return;
    }

    // Se n é par, fixa o índice 0 no time A para evitar espelhos duplicados
    const limit = n - (tamanhoA - indicesA.length);
    for (let i = start; i <= limit; i++) {
      if (n % 2 === 0 && indicesA.length === 0 && i > 0) break;
      indicesA.push(i);
      explorar(i + 1);
      indicesA.pop();
    }
  }

  explorar(0);

  const setA = new Set(melhor.indicesA);
  const timeA = [];
  const timeB = [];
  for (let i = 0; i < n; i++) {
    if (setA.has(i)) timeA.push(lista[i]);
    else timeB.push(lista[i]);
  }

  timeA.sort((a, b) => b.elo - a.elo || b.score - a.score);
  timeB.sort((a, b) => b.elo - a.elo || b.score - a.score);

  const eloMedioA = Math.round(melhor.avgEloA);
  const eloMedioB = Math.round(melhor.avgEloB);
  const diferencaElo = Math.abs(eloMedioA - eloMedioB);
  const probA = Math.round(
    100 / (1 + Math.pow(10, (eloMedioB - eloMedioA) / 400)),
  );
  const probB = 100 - probA;

  const ordenadosGeral = [...lista].sort(
    (a, b) => b.elo - a.elo || b.score - a.score,
  );
  const capitaes = ordenadosGeral.slice(0, 2);
  const semHistoricoCount = lista.filter((j) => !j.calibrado).length;

  return {
    timeA,
    timeB,
    eloMedioA,
    eloMedioB,
    diferencaElo,
    probA,
    probB,
    capitaes,
    semHistoricoCount,
  };
}

// ─── REAÇÕES INTELIGENTES NO !eu ──────────────────────────────────────────────

const FRASES_ZOEIRA_RUIM = {
  worst_aim: (a) =>
    `🙈 *Alerta Stormtrooper na área!* Protejam as paredes (${a.winner.value}).`,
  worst_deaths: (a) =>
    `⚰️ *O Saco de Pancada oficial chegou!* Já prepara a tela cinza (${a.winner.value}).`,
  worst_baiter: (a) =>
    `🏕️ *Cuidado: o Baiter Profissional entrou na lobby!* Todo mundo entra primeiro, menos ele.`,
  worst_utility: (a) =>
    `🧨 *Atenção:* o dono do título *Granada no Pé* tá na lobby!`,
  worst_flash: (a) =>
    `🔦 *Óculos escuro obrigatório!* O *Cega-Amigo* oficial chegou (${a.winner.value}).`,
};

const FRASES_ZOEIRA_BOA = {
  best_mvp: (a) =>
    `👑 *O Carregador Oficial chegou!* Pode descansar a coluna (${a.winner.value}).`,
  best_killer: (a) =>
    `🔫 *O Exterminador de Noobs entrou na lobby!* Prepara o capacete (${a.winner.value}).`,
  best_hs: (a) =>
    `🎯 *Só no Coco na área!* (${a.winner.value}) — nada de abrir seco!`,
  best_utility: (a) =>
    `💣 *O Engenheiro da NASA chegou!* Vem pixel de smoke e flash na cara.`,
  best_assist: (a) =>
    `🍽️ *O Garçom 5 Estrelas entrou!* Vai servir frag de bandeja pro time.`,
};

function selecionarFraseDestaque(player, statsData, resumoSemanal = null) {
  if (!player || (player.matches || 0) < 1) return null;

  const sid = player.steamid64;
  const zoeiraBest = statsData?.zoeira?.best || [];
  const zoeiraWorst = statsData?.zoeira?.worst || [];

  const premioRuim = zoeiraWorst.find((a) => a?.winner?.steamid64 === sid);
  const premioBom = zoeiraBest.find((a) => a?.winner?.steamid64 === sid);

  // 1. Top #1 do servidor (com pelo menos 2 jogos)
  if (player.rank === 1 && player.matches >= 2) {
    const extra =
      resumoSemanal && resumoSemanal.eloDelta > 0
        ? ` | +${resumoSemanal.eloDelta} ELO na semana`
        : "";
    return `👑 *O Top #1 do server entrou na lobby!* (${player.elo} ELO${extra}) — se preparem!`;
  }

  // 2. Destaque negativo da Zoeira (gera a melhor resenha!)
  if (premioRuim && FRASES_ZOEIRA_RUIM[premioRuim.id]) {
    return FRASES_ZOEIRA_RUIM[premioRuim.id](premioRuim);
  }

  // 3. Destaque positivo da Zoeira
  if (premioBom && FRASES_ZOEIRA_BOA[premioBom.id]) {
    return FRASES_ZOEIRA_BOA[premioBom.id](premioBom);
  }

  // 4. Sequência quente (On Fire) ou semana positiva forte
  if (player.on_fire && (player.win_streak || 0) >= 3) {
    return `🔥 *${limparNickWa(player.name)} tá pegando fogo!* (${player.win_streak} vitórias seguidas) — boa sorte pro outro time!`;
  }
  if (resumoSemanal && resumoSemanal.jogos >= 2 && resumoSemanal.eloDelta >= 45) {
    return `🔥 *Destaque da semana na lobby!* (+${resumoSemanal.eloDelta} ELO nos últimos 7 dias) — se preparem!`;
  }

  // 5. Afunda-lobby da semana ou sequência negativa
  const lossStreak = contarSequenciaDerrotas(player.form);
  if (resumoSemanal && resumoSemanal.jogos >= 2 && resumoSemanal.eloDelta <= -45) {
    return `🚨 *Cuidado que o afunda-lobby chegou!* (${resumoSemanal.eloDelta} ELO na semana) 😬`;
  }
  if (lossStreak >= 3) {
    return `🚨 *Alerta de zica:* *${limparNickWa(player.name)}* vem de *${lossStreak} derrotas seguidas* — quem vai carregar? 😬`;
  }

  return null;
}

/**
 * Gera uma frase curta de reação para anexar ao !eu no grupo do Aliados.
 * Nunca lança erro (fail-safe) e só dispara 1x por jogador por lobby.
 */
async function gerarReacaoEntradaLobby(partidaId, waId) {
  try {
    const dedupeKey = `${partidaId}:${waId}`;
    if (reacoesEnviadas.has(dedupeKey)) return null;

    const statsData = await fetchStats();
    const res = await resolverJogador({ waId, statsData });
    if (!res.ok || !res.player || (res.player.matches || 0) < 1) return null;

    let resumoSemanal = null;
    try {
      const detail = await fetchPlayer(
        res.player.steamid64,
        REACTION_TIMEOUT_MS,
      );
      resumoSemanal = calcularResumoSemanal(detail, 7);
    } catch (e) {}

    const frase = selecionarFraseDestaque(res.player, statsData, resumoSemanal);
    if (!frase) return null;

    if (reacoesEnviadas.size >= MAX_REACOES_CACHE) {
      reacoesEnviadas.clear();
    }
    reacoesEnviadas.add(dedupeKey);
    return frase;
  } catch (err) {
    return null;
  }
}

// ─── PREVIEW & CONNECT AUTOMÁTICO QUANDO A LOBBY FECHA / !start ───────────────

function detectarRivalidadesNaLobby(playersPresentes, allMatchDetails) {
  if (!Array.isArray(playersPresentes) || playersPresentes.length < 2) {
    return [];
  }

  const presentesSet = new Set(playersPresentes.map((p) => p.steamid64));
  const nomePorSid = new Map(playersPresentes.map((p) => [p.steamid64, p.name]));
  const pares = new Map();

  for (const match of allMatchDetails || []) {
    const sb = Array.isArray(match.scoreboard) ? match.scoreboard : [];
    const naPartida = sb.filter((p) => presentesSet.has(p.steamid64));
    if (naPartida.length < 2) continue;

    for (let i = 0; i < naPartida.length; i++) {
      for (let j = i + 1; j < naPartida.length; j++) {
        const a = naPartida[i];
        const b = naPartida[j];
        const mesmoTime =
          a.team && b.team
            ? a.team === b.team
            : Boolean(a.won) === Boolean(b.won);
        if (mesmoTime) continue;

        const [s1, s2] =
          a.steamid64 < b.steamid64
            ? [a.steamid64, b.steamid64]
            : [b.steamid64, a.steamid64];
        const aEhPrimeiro = a.steamid64 === s1;
        const key = `${s1}|${s2}`;
        if (!pares.has(key)) {
          pares.set(key, {
            s1,
            s2,
            name1: nomePorSid.get(s1) || (aEhPrimeiro ? a.name : b.name),
            name2: nomePorSid.get(s2) || (aEhPrimeiro ? b.name : a.name),
            w1: 0,
            w2: 0,
            total: 0,
          });
        }
        const entry = pares.get(key);
        entry.total++;
        if (aEhPrimeiro) {
          if (a.won) entry.w1++;
          else if (b.won) entry.w2++;
        } else {
          if (b.won) entry.w1++;
          else if (a.won) entry.w2++;
        }
      }
    }
  }

  return [...pares.values()]
    .filter((p) => p.total >= 3)
    .sort((a, b) => {
      const scoreA = a.total * 2 + Math.abs(a.w1 - a.w2);
      const scoreB = b.total * 2 + Math.abs(b.w1 - b.w2);
      return scoreB - scoreA;
    })
    .slice(0, 2);
}

/**
 * Monta o bloco extra de preview (ELO médio, rivalidades e comando connect)
 * para ser anexado quando um MIX (5x5) do Aliados fecha ou no !start.
 * Para !lobby (1 time de 5 jogadores), retorna null.
 * Fail-safe: nunca lança erro.
 */
async function gerarPreviewLobbyFechada(
  titulares = [],
  { mostrarDicaTimes = true, tipo = "MIX" } = {},
) {
  if (String(tipo || "MIX").toUpperCase() !== "MIX") {
    return null;
  }

  try {
    const [statsRes, statusRes] = await Promise.allSettled([
      fetchStats(),
      fetchStatus(),
    ]);

    const linhas = [];
    const stats = statsRes.status === "fulfilled" ? statsRes.value : null;
    const status = statusRes.status === "fulfilled" ? statusRes.value : null;

    if (stats && Array.isArray(titulares) && titulares.length > 0) {
      const resolvidos = [];
      const vistos = new Set();

      for (const t of titulares) {
        const ehComplete =
          t.is_complete === 1 || String(t.jogador_id).startsWith("complete_");
        let r = { ok: false };
        if (ehComplete && t.nick_complete) {
          r = await resolverJogador({ query: t.nick_complete, statsData: stats });
        } else if (!ehComplete) {
          r = await resolverJogador({ waId: t.jogador_id, statsData: stats });
        }
        if (r.ok && r.player && !vistos.has(r.player.steamid64)) {
          vistos.add(r.player.steamid64);
          resolvidos.push(r.player);
        }
      }

      const calibrados = resolvidos.filter((p) => (p.matches || 0) > 0);
      if (calibrados.length >= 2) {
        const mediaElo = Math.round(
          calibrados.reduce((acc, p) => acc + Number(p.elo || 1100), 0) /
            calibrados.length,
        );
        linhas.push(
          `⚡ *ELO médio do mix:* *${mediaElo} ELO* _(${calibrados.length} calibrados)_`,
        );
      }

      if (resolvidos.length >= 2) {
        try {
          const allDetails = await fetchTodosDetalhesPartidas();
          const rivalidades = detectarRivalidadesNaLobby(resolvidos, allDetails);
          for (const rv of rivalidades) {
            linhas.push(
              `🔥 *Rivalidade na lobby:* *${limparNickWa(rv.name1)}* (${rv.w1}×${rv.w2}) contra *${limparNickWa(rv.name2)}*`,
            );
          }
        } catch (e) {}
      }
    }

    if (status) {
      const statusTxt =
        status.status === "online"
          ? `🟢 Server ON (${String(status.map || "-").replace(/^de_/i, "").toUpperCase()})`
          : `🔴 Server offline no momento`;
      if (status.connect_cmd) {
        linhas.push(`🔗 *Conectar:* \`${status.connect_cmd}\` — _${statusTxt}_`);
      }
    }

    if (linhas.length === 0) return null;
    if (mostrarDicaTimes) {
      linhas.push(`💡 _Use *!times* para ver a sugestão de times balanceados!_`);
    }
    linhas.push(`🌐 *Painel:* ${getSitePublicUrl()}`);
    return linhas.join("\n");
  } catch (err) {
    return null;
  }
}

module.exports = {
  getPanelBaseUrl,
  getSitePublicUrl,
  limparCacheStats,
  limparCacheReacoes,
  getGrupoAliadosId,
  setGrupoAliadosId,
  isGrupoAliados,
  isPosJogoAtivo,
  setPosJogoAtivo,
  getUltimoMatchAnunciado,
  setUltimoMatchAnunciado,
  verificarNovoPosJogo,
  iniciarMonitoramentoPosJogo,
  pararMonitoramentoPosJogo,
  isBoletimSemanalAtivo,
  setBoletimSemanalAtivo,
  gerarBoletimSemanal,
  fetchStats,
  fetchPlayer,
  fetchHeadToHead,
  fetchStatus,
  fetchMatches,
  fetchMatchDetail,
  fetchTodosDetalhesPartidas,
  normalizarTexto,
  normalizarCompacto,
  normalizarLeet,
  encontrarMatchAutomatico,
  buscarJogadoresNoSite,
  getVinculoPorWaId,
  getVinculoPorSteamId,
  listarVinculos,
  listarTodosNicksBot,
  listarUsuariosAliados,
  salvarVinculo,
  removerVinculo,
  buscarUsuarioBot,
  executarAutoVinculo,
  resolverJogador,
  buscarSteamIdNoHistorico,
  calcularConfrontoDireto,
  calcularResumoSemanal,
  contarSequenciaDerrotas,
  calcularRelacoesJogador,
  calcularMapasServidor,
  balancearTimes,
  detectarRivalidadesNaLobby,
  gerarPreviewLobbyFechada,
  selecionarFraseDestaque,
  gerarReacaoEntradaLobby,
};
