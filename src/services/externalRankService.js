const axios = require("axios");
const { getDb } = require("../database");
const { limparNickWa } = require("../utils/waFormat");

const FACEIT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FACEIT_FAIL_TTL_MS = 2 * 60 * 60 * 1000;
const API_TIMEOUT_MS = 3500;

// Midpoints oficiais aproximados dos Levels FACEIT (1 a 10)
const FACEIT_LEVEL_TO_ELO = {
  1: 450,
  2: 625,
  3: 825,
  4: 975,
  5: 1125,
  6: 1275,
  7: 1440,
  8: 1640,
  9: 1875,
  10: 2150,
};

// Mapeamento realista de GC Level (1 a 21) -> escala equivalente FACEIT ELO
const GC_LEVEL_TO_ELO = {
  1: 500,
  2: 550,
  3: 600,
  4: 650,
  5: 700,
  6: 760,
  7: 820,
  8: 890,
  9: 960,
  10: 1040,
  11: 1120,
  12: 1200,
  13: 1280,
  14: 1360,
  15: 1460,
  16: 1560,
  17: 1660,
  18: 1770,
  19: 1900,
  20: 2050,
  21: 2250,
};

function faceitParaElo({ faceit_elo, faceit_level }) {
  if (faceit_elo && Number(faceit_elo) > 0) {
    return Math.min(2800, Math.max(400, Math.round(Number(faceit_elo))));
  }
  const lvl = Number(faceit_level);
  if (lvl >= 1 && lvl <= 10) {
    return FACEIT_LEVEL_TO_ELO[lvl];
  }
  return null;
}

function gcParaElo(gcLevel) {
  const lvl = Number(gcLevel);
  if (lvl >= 1 && lvl <= 21) {
    return GC_LEVEL_TO_ELO[lvl];
  }
  return null;
}

function mmParaElo(mmRating) {
  const pts = Number(mmRating);
  if (!pts || pts < 500) return null;
  if (pts < 5000) return Math.round(650 + (pts / 5000) * 200);
  if (pts < 10000) return Math.round(850 + ((pts - 5000) / 5000) * 250);
  if (pts < 15000) return Math.round(1100 + ((pts - 10000) / 5000) * 350);
  if (pts < 20000) return Math.round(1450 + ((pts - 15000) / 5000) * 400);
  if (pts < 25000) return Math.round(1850 + ((pts - 20000) / 5000) * 350);
  return Math.min(2550, Math.round(2200 + ((pts - 25000) / 10000) * 350));
}

function parseMmInput(raw) {
  const txt = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!txt) return null;

  // Aceita "14k", "14.5k", "14,5k"
  const kMatch = txt.match(/^(\d+(?:[.,]\d+)?)k$/);
  if (kMatch) {
    const num = parseFloat(kMatch[1].replace(",", "."));
    if (isNaN(num)) return null;
    const pts = Math.round(num * 1000);
    return pts >= 1000 && pts <= 40000 ? pts : null;
  }

  // Aceita "14500", "14.500", "14,500"
  const limpo = txt.replace(/[.,]/g, "");
  if (!/^\d+$/.test(limpo)) return null;
  const pts = parseInt(limpo, 10);
  return pts >= 1000 && pts <= 40000 ? pts : null;
}

function formatarMmCurto(pts) {
  if (!pts) return "—";
  if (pts >= 1000) {
    const k = pts / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return String(pts);
}

// ─── CRUD player_ranks ────────────────────────────────────────────────────────

async function getRankPorWaId(waId) {
  if (!waId) return null;
  const db = getDb();
  return db.get("SELECT * FROM player_ranks WHERE wa_id = ?", [waId]);
}

async function getRankPorSteamId(steamid64) {
  if (!steamid64) return null;
  const db = getDb();
  return db.get("SELECT * FROM player_ranks WHERE steamid64 = ?", [steamid64]);
}

async function listarTodosRanks() {
  const db = getDb();
  return db.all(`
    SELECT pr.*, n.nome AS bot_nick
    FROM player_ranks pr
    LEFT JOIN nicks n ON n.id = pr.wa_id
    ORDER BY COALESCE(pr.faceit_elo, 0) DESC, COALESCE(pr.gc_level, 0) DESC, COALESCE(pr.mm_rating, 0) DESC
  `);
}

async function salvarRankManual({
  waId,
  steamid64 = null,
  campo,
  valor,
  travar = false,
}) {
  const db = getDb();
  const atual = (await getRankPorWaId(waId)) || {};

  const next = {
    wa_id: waId,
    steamid64: steamid64 || atual.steamid64 || null,
    gc_level: atual.gc_level ?? null,
    faceit_level: atual.faceit_level ?? null,
    faceit_elo: atual.faceit_elo ?? null,
    faceit_nick: atual.faceit_nick ?? null,
    faceit_auto: atual.faceit_auto ?? 0,
    mm_rating: atual.mm_rating ?? null,
    mm_auto: atual.mm_auto ?? 0,
    travado: travar ? 1 : atual.travado ?? 0,
    faceit_sync_em: atual.faceit_sync_em ?? null,
  };

  if (campo === "gc") {
    next.gc_level = valor;
  } else if (campo === "faceit") {
    next.faceit_level = valor;
    // Se usuário/admin define level manual, limpa faceit_elo antigo para não conflitar
    next.faceit_elo = FACEIT_LEVEL_TO_ELO[valor] || null;
    next.faceit_auto = 0;
  } else if (campo === "mm") {
    next.mm_rating = valor;
    next.mm_auto = 0;
  } else if (campo === "destravar") {
    next.travado = 0;
  }

  await db.run(
    `INSERT INTO player_ranks (
       wa_id, steamid64, gc_level, faceit_level, faceit_elo, faceit_nick,
       faceit_auto, mm_rating, mm_auto, travado, faceit_sync_em, atualizado_em
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
     ON CONFLICT(wa_id) DO UPDATE SET
       steamid64 = COALESCE(excluded.steamid64, player_ranks.steamid64),
       gc_level = excluded.gc_level,
       faceit_level = excluded.faceit_level,
       faceit_elo = excluded.faceit_elo,
       faceit_nick = excluded.faceit_nick,
       faceit_auto = excluded.faceit_auto,
       mm_rating = excluded.mm_rating,
       mm_auto = excluded.mm_auto,
       travado = excluded.travado,
       faceit_sync_em = excluded.faceit_sync_em,
       atualizado_em = datetime('now', 'localtime')`,
    [
      next.wa_id,
      next.steamid64,
      next.gc_level,
      next.faceit_level,
      next.faceit_elo,
      next.faceit_nick,
      next.faceit_auto,
      next.mm_rating,
      next.mm_auto,
      next.travado,
      next.faceit_sync_em,
    ],
  );

  return getRankPorWaId(waId);
}

// ─── API FACEIT (& LEETIFY OPCIONAL) ──────────────────────────────────────────

async function buscarFaceitNaApi(steamid64) {
  const apiKey = (process.env.FACEIT_API_KEY || "").trim();
  if (!apiKey || !steamid64 || !/^7656119\d{10}$/.test(String(steamid64))) {
    return null;
  }

  const headers = { Authorization: `Bearer ${apiKey}` };

  for (const game of ["cs2", "csgo"]) {
    try {
      const res = await axios.get(
        `https://open.faceit.com/data/v4/players?game=${game}&game_player_id=${encodeURIComponent(steamid64)}`,
        { headers, timeout: API_TIMEOUT_MS },
      );
      const data = res.data;
      const g = data?.games?.cs2 || data?.games?.csgo;
      if (g && (g.skill_level || g.faceit_elo)) {
        return {
          nickname: data.nickname || null,
          level: Number(g.skill_level || 0) || null,
          elo: Number(g.faceit_elo || 0) || null,
          game: data?.games?.cs2 ? "cs2" : "csgo",
        };
      }
    } catch (err) {
      if (err.response?.status === 404) continue;
      throw err;
    }
  }

  return null;
}

async function buscarLeetifyNaApi(steamid64) {
  const apiKey = (process.env.LEETIFY_API_KEY || "").trim();
  if (!apiKey || !steamid64 || !/^7656119\d{10}$/.test(String(steamid64))) {
    return null;
  }

  try {
    const res = await axios.get(
      `https://api-public.cs-prod.leetify.com/v3/profile?steam64_id=${encodeURIComponent(steamid64)}`,
      {
        headers: { _leetify_key: apiKey },
        timeout: API_TIMEOUT_MS,
      },
    );
    const premier = Number(res.data?.ranks?.premier || 0);
    return premier >= 1000 ? { premier } : null;
  } catch (e) {
    return null;
  }
}

/**
 * Sincroniza FACEIT (e Leetify se configurado) para um jogador, respeitando cache 24h
 * no SQLite e respeitando trava de admin (travado = 1).
 */
async function syncRanksExternos({ waId, steamid64, force = false }) {
  const keyWa = waId || (steamid64 ? `steam:${steamid64}` : null);
  if (!keyWa) return null;

  let atual =
    (waId ? await getRankPorWaId(waId) : null) ||
    (steamid64 ? await getRankPorSteamId(steamid64) : null);

  if (!steamid64 || !/^7656119\d{10}$/.test(String(steamid64))) {
    return atual;
  }

  const now = Date.now();
  const temKeyFaceit = Boolean((process.env.FACEIT_API_KEY || "").trim());
  const temKeyLeetify = Boolean((process.env.LEETIFY_API_KEY || "").trim());
  if (!temKeyFaceit && !temKeyLeetify) return atual;

  const ultimaSync = Number(atual?.faceit_sync_em || 0);
  const ttl = atual?.faceit_auto ? FACEIT_CACHE_TTL_MS : FACEIT_FAIL_TTL_MS;
  if (!force && ultimaSync > 0 && now - ultimaSync < ttl) {
    return atual;
  }

  // Se admin travou a patente manualmente, não sobrescreve
  if (atual?.travado === 1 && !force) {
    return atual;
  }

  let faceitRes = null;
  let leetifyRes = null;
  try {
    [faceitRes, leetifyRes] = await Promise.all([
      temKeyFaceit ? buscarFaceitNaApi(steamid64).catch(() => null) : null,
      temKeyLeetify ? buscarLeetifyNaApi(steamid64).catch(() => null) : null,
    ]);
  } catch (e) {}

  const db = getDb();
  const nextFaceitLevel =
    faceitRes?.level ?? (atual?.faceit_level ?? null);
  const nextFaceitElo =
    faceitRes?.elo ?? (atual?.faceit_elo ?? null);
  const nextFaceitNick =
    faceitRes?.nickname ?? (atual?.faceit_nick ?? null);
  const nextFaceitAuto = faceitRes ? 1 : (atual?.faceit_auto ?? 0);

  const nextMmRating =
    leetifyRes?.premier ?? (atual?.mm_rating ?? null);
  const nextMmAuto = leetifyRes ? 1 : (atual?.mm_auto ?? 0);

  await db.run(
    `INSERT INTO player_ranks (
       wa_id, steamid64, gc_level, faceit_level, faceit_elo, faceit_nick,
       faceit_auto, mm_rating, mm_auto, travado, faceit_sync_em, atualizado_em
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
     ON CONFLICT(wa_id) DO UPDATE SET
       steamid64 = COALESCE(excluded.steamid64, player_ranks.steamid64),
       faceit_level = CASE WHEN player_ranks.travado = 1 THEN player_ranks.faceit_level ELSE excluded.faceit_level END,
       faceit_elo = CASE WHEN player_ranks.travado = 1 THEN player_ranks.faceit_elo ELSE excluded.faceit_elo END,
       faceit_nick = COALESCE(excluded.faceit_nick, player_ranks.faceit_nick),
       faceit_auto = CASE WHEN player_ranks.travado = 1 THEN player_ranks.faceit_auto ELSE excluded.faceit_auto END,
       mm_rating = CASE WHEN player_ranks.travado = 1 THEN player_ranks.mm_rating ELSE excluded.mm_rating END,
       mm_auto = CASE WHEN player_ranks.travado = 1 THEN player_ranks.mm_auto ELSE excluded.mm_auto END,
       faceit_sync_em = excluded.faceit_sync_em,
       atualizado_em = datetime('now', 'localtime')`,
    [
      keyWa,
      steamid64,
      atual?.gc_level ?? null,
      nextFaceitLevel,
      nextFaceitElo,
      nextFaceitNick,
      nextFaceitAuto,
      nextMmRating,
      nextMmAuto,
      atual?.travado ?? 0,
      now,
    ],
  );

  return getRankPorWaId(keyWa);
}

// ─── CÁLCULO DE ELO CALIBRADO PARA O !times ───────────────────────────────────

/**
 * Combina as patentes externas (FACEIT auto/manual, GC, Premier) com a fase do jogador
 * no servidor Aliados sem punir quem tem mais jogos na temporada:
 * - Com patente externa: usa o ELO externo como âncora real e soma um ajuste suave
 *   pela fase no servidor (+/- 150 ELO máx. com base em serverElo - skillBase).
 * - Sem patente externa, mas com jogos no servidor: usa o ELO do servidor.
 * - Sem ambos: base 1100 (não calibrado).
 */
function calcularEloCalibrado({
  sitePlayer = null,
  externalRank = null,
  skillBase = 1000,
}) {
  const matches = Number(sitePlayer?.matches || 0);
  const serverElo = Number(sitePlayer?.elo || 1100);
  const rating = Number(sitePlayer?.rating || 1.0);

  const fontes = [];
  const tags = [];

  if (externalRank) {
    const fElo = faceitParaElo(externalRank);
    if (fElo !== null) {
      fontes.push({ elo: fElo, peso: externalRank.faceit_auto ? 1.2 : 0.9 });
      tags.push(`F${externalRank.faceit_level || "?"}`);
    }

    const gElo = gcParaElo(externalRank.gc_level);
    if (gElo !== null) {
      fontes.push({ elo: gElo, peso: 0.9 });
      tags.push(`GC${externalRank.gc_level}`);
    }

    const mElo = mmParaElo(externalRank.mm_rating);
    if (mElo !== null) {
      fontes.push({ elo: mElo, peso: 0.6 });
      tags.push(`MM ${formatarMmCurto(externalRank.mm_rating)}`);
    }
  }

  let eloExterno = null;
  if (fontes.length > 0) {
    const somaPesos = fontes.reduce((acc, f) => acc + f.peso, 0);
    const somaPonderada = fontes.reduce((acc, f) => acc + f.elo * f.peso, 0);
    eloExterno = Math.round(somaPonderada / somaPesos);
  }

  // Sem jogos no servidor e sem patente externa -> base 1100 não calibrado
  if (matches === 0 && eloExterno === null) {
    return {
      elo: 1100,
      calibrado: false,
      eloExterno: null,
      tag: "Base",
    };
  }

  // Sem jogos no servidor, mas tem patente externa
  if (matches === 0 && eloExterno !== null) {
    return {
      elo: eloExterno,
      calibrado: true,
      eloExterno,
      tag: tags.join("•"),
    };
  }

  // Tem jogos no servidor, mas sem patente externa -> 100% servidor
  if (matches > 0 && eloExterno === null) {
    return {
      elo: serverElo,
      calibrado: true,
      eloExterno: null,
      tag: `Lvl ${sitePlayer?.level || 5}`,
    };
  }

  // Tem AMBOS: âncora externa + ajuste limitado de fase no servidor (sem puxar Lvl 10 pra baixo!)
  const deltaBruto = Math.round((serverElo - Number(skillBase || 1000)) * 0.4);
  const deltaServidor = Math.max(-150, Math.min(150, deltaBruto));
  const eloFinal = Math.max(400, eloExterno + deltaServidor);

  return {
    elo: eloFinal,
    calibrado: true,
    eloExterno,
    rating,
    tag: tags[0] || `Lvl ${sitePlayer?.level || 5}`,
  };
}

function formatarResumoPatentes(rankRow) {
  if (!rankRow) return "nenhuma patente cadastrada";
  const partes = [];
  if (rankRow.faceit_level) {
    const eloTxt = rankRow.faceit_elo ? ` (${rankRow.faceit_elo} ELO)` : "";
    const autoTxt = rankRow.faceit_auto ? " ⚡" : "";
    partes.push(`FACEIT Lvl ${rankRow.faceit_level}${eloTxt}${autoTxt}`);
  }
  if (rankRow.gc_level) {
    partes.push(`GC Lvl ${rankRow.gc_level}`);
  }
  if (rankRow.mm_rating) {
    const autoTxt = rankRow.mm_auto ? " ⚡" : "";
    partes.push(`Premier ${formatarMmCurto(rankRow.mm_rating)}${autoTxt}`);
  }
  return partes.length > 0 ? partes.join(" | ") : "nenhuma patente cadastrada";
}

async function isSyncPatentesAutoAtivo() {
  try {
    const db = getDb();
    const row = await db.get(
      "SELECT valor FROM config WHERE chave = 'sync_patentes_auto'",
    );
    if (row && row.valor !== undefined && row.valor !== null) {
      return row.valor === "1" || row.valor === "true";
    }
  } catch (e) {}
  return true; // Ativo por padrão (semanal)
}

async function setSyncPatentesAutoAtivo(ativo) {
  const db = getDb();
  await db.run(
    `INSERT INTO config (chave, valor) VALUES ('sync_patentes_auto', ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
    [ativo ? "1" : "0"],
  );
  return Boolean(ativo);
}

/**
 * Re-sincroniza FACEIT + Premier (Leetify) de todos os jogadores vinculados
 * e calcula quem subiu ou desceu desde a última sincronização.
 */
async function sincronizarTodasPatentesVinculadas(links = []) {
  const subidas = [];
  const quedas = [];
  let comFaceit = 0;
  let comPremier = 0;

  for (const l of links) {
    const antes = await getRankPorWaId(l.wa_id);
    const depois = await syncRanksExternos({
      waId: l.wa_id,
      steamid64: l.steamid64,
      force: true,
    });
    if (!depois) continue;

    if (depois.faceit_level) comFaceit++;
    if (depois.mm_rating) comPremier++;

    const nome = limparNickWa(
      l.bot_nick || l.steam_name || depois.faceit_nick || l.wa_id,
    );
    const mudancas = [];

    if (antes?.faceit_level && depois.faceit_level) {
      const diffLvl = depois.faceit_level - antes.faceit_level;
      const diffElo =
        antes.faceit_elo && depois.faceit_elo
          ? depois.faceit_elo - antes.faceit_elo
          : 0;

      if (diffLvl > 0) {
        mudancas.push({
          tipo: "up",
          texto: `*${nome}* subiu para *FACEIT Lvl ${depois.faceit_level}*${diffElo ? ` (+${diffElo} ELO)` : ""}`,
        });
      } else if (diffLvl < 0) {
        mudancas.push({
          tipo: "down",
          texto: `*${nome}* caiu para *FACEIT Lvl ${depois.faceit_level}*${diffElo ? ` (${diffElo} ELO)` : ""}`,
        });
      } else if (diffElo >= 25) {
        mudancas.push({
          tipo: "up",
          texto: `*${nome}* ganhou *+${diffElo} ELO* na FACEIT (${depois.faceit_elo})`,
        });
      } else if (diffElo <= -25) {
        mudancas.push({
          tipo: "down",
          texto: `*${nome}* perdeu *${diffElo} ELO* na FACEIT (${depois.faceit_elo})`,
        });
      }
    }

    if (antes?.mm_rating && depois.mm_rating) {
      const diffMm = depois.mm_rating - antes.mm_rating;
      if (diffMm >= 500) {
        mudancas.push({
          tipo: "up",
          texto: `*${nome}* subiu no Premier (*${formatarMmCurto(depois.mm_rating)}*, +${diffMm})`,
        });
      } else if (diffMm <= -500) {
        mudancas.push({
          tipo: "down",
          texto: `*${nome}* caiu no Premier (*${formatarMmCurto(depois.mm_rating)}*, ${diffMm})`,
        });
      }
    }

    for (const m of mudancas) {
      if (m.tipo === "up") subidas.push(m.texto);
      else quedas.push(m.texto);
    }
  }

  return {
    total: links.length,
    comFaceit,
    comPremier,
    subidas,
    quedas,
  };
}

function formatarMensagemSyncPatentes(rel) {
  const linhas = [
    `🔄 *PATENTES ATUALIZADAS — ALIADOS GAMING*`,
    `✅ *${rel.total}* jogadores verificados (*${rel.comFaceit}* FACEIT • *${rel.comPremier}* Premier)`,
  ];

  if (rel.subidas.length > 0) {
    linhas.push("", `📈 *Subiram na semana:*`);
    rel.subidas.slice(0, 8).forEach((s) => linhas.push(`  • ${s}`));
  }

  if (rel.quedas.length > 0) {
    linhas.push("", `📉 *Caíram na semana:*`);
    rel.quedas.slice(0, 8).forEach((q) => linhas.push(`  • ${q}`));
  }

  if (rel.subidas.length === 0 && rel.quedas.length === 0) {
    linhas.push(
      "",
      `⚖️ _Nenhuma grande mudança de Level/ELO desde a última sincronização._`,
    );
  }

  linhas.push(
    "",
    `_Use *!patentes* para ver a tabela completa ou *!gc <1-21>* para atualizar sua GC._`,
  );
  return linhas.join("\n");
}

module.exports = {
  FACEIT_LEVEL_TO_ELO,
  GC_LEVEL_TO_ELO,
  faceitParaElo,
  gcParaElo,
  mmParaElo,
  parseMmInput,
  formatarMmCurto,
  getRankPorWaId,
  getRankPorSteamId,
  listarTodosRanks,
  salvarRankManual,
  buscarFaceitNaApi,
  syncRanksExternos,
  calcularEloCalibrado,
  formatarResumoPatentes,
  isSyncPatentesAutoAtivo,
  setSyncPatentesAutoAtivo,
  sincronizarTodasPatentesVinculadas,
  formatarMensagemSyncPatentes,
};
