const { MessageMedia } = require("whatsapp-web.js");
const panel = require("../services/cs2PanelService");
const profileCardService = require("../services/profileCardService");
const externalRankService = require("../services/externalRankService");
const grupoService = require("../services/grupoService");
const partidaService = require("../services/partidaService");
const jogadorService = require("../services/jogadorService");
const { resolverNomeJogador } = require("../utils/listFormatter");
const { marcarTodos } = require("../utils/mentions");
const { limparNickWa } = require("../utils/waFormat");

function formatarForma(form) {
  if (!Array.isArray(form) || form.length === 0) return "—";
  return form
    .slice(0, 5)
    .map((r) => (r === "W" ? "🟢" : "🔴"))
    .join("");
}

function formatarMapaCurto(mapName) {
  if (!mapName || mapName === "-") return "—";
  return String(mapName).replace(/^de_/i, "").toUpperCase();
}

function formatarDataBr(dateStr) {
  if (!dateStr) return "—";
  const m = String(dateStr).match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/,
  );
  if (!m) return String(dateStr);
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

async function resolverAlvoUnico({ parametro, senderId, mentionedIds, stats }) {
  if (mentionedIds && mentionedIds.length > 0) {
    const res = await panel.resolverJogador({
      waId: mentionedIds[0],
      statsData: stats,
    });
    return { res, label: "jogador mencionado" };
  }
  if (parametro && parametro.trim()) {
    const res = await panel.resolverJogador({
      query: parametro.trim(),
      statsData: stats,
    });
    return { res, label: parametro.trim() };
  }
  const res = await panel.resolverJogador({ waId: senderId, statsData: stats });
  return { res, label: "seu perfil" };
}

function formatarDetalhePartida(match) {
  const mapa = formatarMapaCurto(match.map);
  const data = formatarDataBr(match.end_time || match.start_time);
  const t1Raw = match.team1_name || "Time 1";
  const t2Raw = match.team2_name || "Time 2";
  const t1 = limparNickWa(t1Raw) || "Time 1";
  const t2 = limparNickWa(t2Raw) || "Time 2";
  const s1 = Number(match.team1_score || 0);
  const s2 = Number(match.team2_score || 0);
  const w1 = match.winner === t1Raw || s1 > s2;
  const w2 = match.winner === t2Raw || s2 > s1;

  const sb = Array.isArray(match.scoreboard) ? match.scoreboard : [];
  const linhas = [
    `🎮 *PARTIDA #${match.matchid}* — 🗺️ *${mapa}*`,
    `📅 ${data} • ${match.rounds || s1 + s2} rounds`,
    "",
    `${w1 ? "🏆 " : ""}*${t1}*  *${s1} × ${s2}*  *${t2}*${w2 ? " 🏆" : ""}`,
  ];

  // Destaques
  const mvp = sb.find((p) => p.is_mvp) || match.mvp;
  const topAdr = [...sb].sort((a, b) => (b.adr || 0) - (a.adr || 0))[0];
  const comElo = sb.filter((p) => Number(p.elo_delta || 0) !== 0);
  const maiorAlta = [...comElo].sort((a, b) => b.elo_delta - a.elo_delta)[0];
  const maiorQueda = [...comElo].sort((a, b) => a.elo_delta - b.elo_delta)[0];

  const destaques = [];
  if (mvp) {
    const rtg = mvp.rating !== undefined ? `Rtg ${Number(mvp.rating).toFixed(2)}` : "";
    const kda =
      mvp.kills !== undefined ? `${mvp.kills}/${mvp.deaths}/${mvp.assists || 0}` : "";
    destaques.push(
      `👑 *MVP:* ${limparNickWa(mvp.name)} (${[kda, rtg].filter(Boolean).join(" • ")})`,
    );
  }
  if (topAdr && (!mvp || topAdr.name !== mvp.name)) {
    destaques.push(
      `💥 *Maior ADR:* ${limparNickWa(topAdr.name)} (${topAdr.adr} ADR)`,
    );
  }
  if (maiorAlta && maiorAlta.elo_delta > 0) {
    destaques.push(
      `📈 *Maior alta:* ${limparNickWa(maiorAlta.name)} (*+${maiorAlta.elo_delta} ELO*)`,
    );
  }
  if (maiorQueda && maiorQueda.elo_delta < 0) {
    destaques.push(
      `📉 *Maior queda:* ${limparNickWa(maiorQueda.name)} (*${maiorQueda.elo_delta} ELO*)`,
    );
  }

  if (destaques.length > 0) {
    linhas.push("", ...destaques);
  }

  // Scoreboard por time
  const formatarLinhaPlayer = (p) => {
    const mvpIcon = p.is_mvp ? "👑 " : "";
    const eloTxt =
      Number(p.elo_delta || 0) !== 0
        ? ` (${p.elo_delta > 0 ? "+" : ""}${p.elo_delta})`
        : "";
    return `  • ${mvpIcon}*${limparNickWa(p.name)}* — ${p.kills}/${p.deaths}/${p.assists} | ADR ${Math.round(p.adr || 0)} | Rtg ${Number(p.rating || 0).toFixed(2)}${eloTxt}`;
  };

  if (sb.length > 0) {
    const vencedores = sb
      .filter((p) => p.won)
      .sort((a, b) => (b.rating || 0) - (a.rating || 0));
    const perdedores = sb
      .filter((p) => !p.won)
      .sort((a, b) => (b.rating || 0) - (a.rating || 0));

    const nomeVenc = w1 ? t1 : t2;
    const nomePerd = w1 ? t2 : t1;

    if (vencedores.length > 0) {
      linhas.push("", `🟢 *${nomeVenc}*`, ...vencedores.map(formatarLinhaPlayer));
    }
    if (perdedores.length > 0) {
      linhas.push("", `🔴 *${nomePerd}*`, ...perdedores.map(formatarLinhaPlayer));
    }
  }

  if (match.demo?.url) {
    const sizeTxt = match.demo.size_mb ? ` (${match.demo.size_mb} MB)` : "";
    linhas.push(
      "",
      `🎬 *Demo${sizeTxt}:*\n${panel.getSitePublicUrl()}${match.demo.url}`,
    );
  }

  linhas.push(
    "",
    `💡 _Use *!partida <ID>* para ver outro jogo (o #ID aparece no *!partida* sem número ou na aba *Partidas* do site)._`,
  );

  return linhas.join("\n");
}

function emojiLevel(level) {
  if (level >= 10) return "🔴";
  if (level >= 8) return "🟠";
  if (level >= 4) return "🟡";
  if (level >= 2) return "🟢";
  return "⚪";
}

function msgErroResolucao(res, label = "Jogador") {
  const safeLabel = limparNickWa(label) || "Jogador";
  if (res.reason === "not_linked") {
    return (
      `⚠️ Não consegui identificar seu perfil no site automaticamente.\n` +
      `Peça para um admin vincular sua conta no privado do bot (*!vincular*), ou consulte passando o nick: *!perfil <nick>*`
    );
  }
  if (res.reason === "ambiguous" && res.matches?.length) {
    const lista = res.matches
      .map((p) => `• *${limparNickWa(p.name)}*`)
      .join("\n");
    return `🤔 Encontrei mais de um jogador parecido para *${safeLabel}*:\n${lista}\n\nSeja um pouco mais específico no nick!`;
  }
  return `❌ Não encontrei *${safeLabel}* no ranking do Aliados.`;
}

function parseDoisArgumentos(texto) {
  const raw = String(texto || "").trim();
  if (!raw) return [];

  // 1. Separador explícito "=" (ex: !vincular Meu Pai doglera = doglera)
  if (raw.includes("=")) {
    const parts = raw
      .split("=")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) return [parts[0], parts.slice(1).join("=").trim()];
  }

  // 2. Aspas (ex: "Comar - Re" "Hideki")
  const quoted = [];
  const regex = /"([^"]+)"|'([^']+)'|(\S+)/g;
  let match;
  while ((match = regex.exec(raw)) !== null) {
    quoted.push(match[1] || match[2] || match[3]);
  }
  return quoted;
}

function parseArgsX1(parametro, mentionedIds = []) {
  const textoSemMencoes = String(parametro || "")
    .replace(/@\d+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (mentionedIds.length >= 2) {
    return [
      { waId: mentionedIds[0], label: "Jogador 1" },
      { waId: mentionedIds[1], label: "Jogador 2" },
    ];
  }

  if (mentionedIds.length === 1) {
    if (textoSemMencoes) {
      return [
        { waId: mentionedIds[0], label: "Jogador 1" },
        { query: textoSemMencoes, label: textoSemMencoes },
      ];
    }
    return [{ self: true }, { waId: mentionedIds[0], label: "Adversário" }];
  }

  if (!textoSemMencoes) return [];

  // Separadores explícitos: " vs ", " x ", " contra ", " | ", ","
  const sepMatch = textoSemMencoes.match(
    /^(.+?)\s+(?:vs\.?|x|contra)\s+(.+)$/i,
  );
  if (sepMatch) {
    return [
      { query: sepMatch[1].trim(), label: sepMatch[1].trim() },
      { query: sepMatch[2].trim(), label: sepMatch[2].trim() },
    ];
  }

  if (textoSemMencoes.includes("|") || textoSemMencoes.includes(",")) {
    const sep = textoSemMencoes.includes("|") ? "|" : ",";
    const parts = textoSemMencoes
      .split(sep)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return [
        { query: parts[0], label: parts[0] },
        { query: parts[1], label: parts[1] },
      ];
    }
  }

  const tokens = parseDoisArgumentos(textoSemMencoes);
  if (tokens.length === 1) {
    return [{ self: true }, { query: tokens[0], label: tokens[0] }];
  }
  if (tokens.length === 2) {
    return [
      { query: tokens[0], label: tokens[0] },
      { query: tokens[1], label: tokens[1] },
    ];
  }
  // Mais de 2 palavras sem separador: tenta primeira palavra vs restante
  return [
    { query: tokens[0], label: tokens[0] },
    {
      query: tokens.slice(1).join(" "),
      label: tokens.slice(1).join(" "),
    },
  ];
}

// ─── COMANDOS DO GRUPO ALIADOS ────────────────────────────────────────────────

async function perfil({ msg, parametro, senderId, mentionedIds, groupId, client }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const stats = await panel.fetchStats();
    let res;
    let label = parametro || "seu perfil";

    if (mentionedIds && mentionedIds.length > 0) {
      res = await panel.resolverJogador({
        waId: mentionedIds[0],
        statsData: stats,
      });
      label = "jogador mencionado";
    } else if (parametro && parametro.trim()) {
      res = await panel.resolverJogador({
        query: parametro.trim(),
        statsData: stats,
      });
    } else {
      res = await panel.resolverJogador({ waId: senderId, statsData: stats });
    }

    if (!res.ok) {
      return msg.reply(msgErroResolucao(res, label));
    }

    const p = res.player;
    let detail = null;
    try {
      detail = await panel.fetchPlayer(p.steamid64);
    } catch (e) {}

    const semanal = detail ? panel.calcularResumoSemanal(detail, 7) : null;
    let extRank = null;
    try {
      const linkRow = await panel.getVinculoPorSteamId(p.steamid64);
      extRank = await externalRankService.syncRanksExternos({
        waId: linkRow?.wa_id || null,
        steamid64: p.steamid64,
      });
    } catch (e) {}

    // Tenta gerar e enviar o Card visual em PNG (estilo FACEIT/HLTV com avatar da Steam)
    if (client && client.pupBrowser) {
      try {
        const siteUrl = panel.getSitePublicUrl();
        const card = await profileCardService.renderProfileCardPng({
          player: p,
          statsData: stats,
          semanal,
          siteUrl: siteUrl.replace(/^https?:\/\//, ""),
          browser: client.pupBrowser,
        });

        const media = new MessageMedia(
          "image/png",
          card.base64,
          card.filename,
        );
        const fireTag = p.on_fire ? ` 🔥 ON FIRE (${p.win_streak}V)` : "";
        const extPartes = [];
        if (extRank?.faceit_level) {
          extPartes.push(
            `FACEIT Lvl ${extRank.faceit_level}${extRank.faceit_elo ? ` (${extRank.faceit_elo})` : ""}`,
          );
        }
        if (extRank?.mm_rating) {
          extPartes.push(
            `Premier ${externalRankService.formatarMmCurto(extRank.mm_rating)}`,
          );
        }
        if (extRank?.gc_level) {
          extPartes.push(`GC Lvl ${extRank.gc_level}`);
        }
        const faceitLine =
          extPartes.length > 0 ? `\n🎯 ${extPartes.join(" • ")}` : "";
        const caption =
          `🎮 *${limparNickWa(p.name)}*${fireTag}\n` +
          `🏅 Rank #${p.rank} • ${p.level_label} (*${p.elo} ELO*)` +
          faceitLine +
          `\n🌐 ${siteUrl}`;

        await client.sendMessage(groupId, media, { caption });
        return;
      } catch (cardErr) {
        console.error(
          "⚠️ Falha ao gerar card PNG do !perfil, usando fallback em texto:",
          cardErr.message,
        );
      }
    }

    const lvlIcon = emojiLevel(p.level);
    const fireTag = p.on_fire ? ` 🔥 *ON FIRE (${p.win_streak}V)*` : "";
    const proxLvl = p.level_next_elo
      ? ` (faltam ${Math.max(0, p.level_next_elo - p.elo)} pro Lvl ${p.level + 1})`
      : " (MAX)";

    const linhas = [
      `🎮 *PERFIL ALIADOS — ${limparNickWa(p.name)}*${fireTag}`,
      `🏅 *Rank:* #${p.rank} | ${lvlIcon} *${p.level_label}* — *${p.elo} ELO*${proxLvl}`,
      "",
    ];

    if ((p.matches || 0) === 0) {
      linhas.push(
        `📊 Ainda sem partidas válidas na temporada atual.`,
        `🌐 *Painel:* ${panel.getSitePublicUrl()}`,
      );
      return msg.reply(linhas.join("\n"));
    }

    linhas.push(
      `📊 *Temporada:* ${p.matches} jogos (${p.wins}V / ${p.losses}D • *${p.winrate}%* WR)`,
      `⭐ *Rating:* *${Number(p.rating).toFixed(2)}* | *K/D:* ${Number(p.kd).toFixed(2)} | *ADR:* ${p.adr}`,
      `🎯 *HS:* ${p.hs_pct}% | *MVPs:* ${p.mvp_count} | *Clutches:* ${p.clutches_won}`,
      `💣 *Util/jogo:* ${p.utility_damage_per_match} dano • ${p.enemies_flashed_per_match} cegos`,
      `📈 *Forma:* ${formatarForma(p.form)}`,
    );

    if (semanal && semanal.jogos > 0) {
      const sinal = semanal.eloDelta >= 0 ? "+" : "";
      linhas.push(
        `📅 *Últimos 7 dias:* ${semanal.jogos} jogos (${semanal.vitorias}V/${semanal.derrotas}D) • *${sinal}${semanal.eloDelta} ELO*`,
      );
    }

    if (Array.isArray(p.maps) && p.maps.length > 0) {
      const melhorMapa = [...p.maps].sort(
        (a, b) => b.winrate - a.winrate || b.kd - a.kd,
      )[0];
      linhas.push(
        `🗺️ *Melhor mapa:* ${formatarMapaCurto(melhorMapa.map)} (${melhorMapa.winrate}% WR • K/D ${melhorMapa.kd})`,
      );
    }

    if (p.trophies_count > 0) {
      linhas.push(`🏆 *Troféus Presenciais:* ${p.trophies_count}x Campeão`);
    }

    // Prêmios da zoeira que o jogador detém atualmente
    const premiosBons = (stats.zoeira?.best || [])
      .filter((a) => a?.winner?.steamid64 === p.steamid64)
      .map((a) => `${a.icon} ${a.title}`);
    const premiosRuins = (stats.zoeira?.worst || [])
      .filter((a) => a?.winner?.steamid64 === p.steamid64)
      .map((a) => `${a.icon} ${a.title}`);

    if (premiosBons.length > 0) {
      linhas.push(`✨ *Títulos:* ${premiosBons.join(" • ")}`);
    }
    if (premiosRuins.length > 0) {
      linhas.push(`🤡 *Zoeira:* ${premiosRuins.join(" • ")}`);
    }

    linhas.push("", `🌐 ${panel.getSitePublicUrl()}`);
    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !perfil:", err.message);
    await msg.reply(
      "⚠️ Não consegui consultar os dados do painel agora. Tente novamente em instantes.",
    );
  }
}

async function x1({ msg, parametro, senderId, mentionedIds, groupId, client }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  const args = parseArgsX1(parametro, mentionedIds || []);
  if (args.length < 2) {
    return msg.reply(
      `⚔️ *DUELO DE ESTATÍSTICAS*\n\n` +
        `Use:\n` +
        `• *!x1 nick1 nick2* (ex: !x1 son hideki)\n` +
        `• *!x1 nick* (compara você vs nick)\n` +
        `• *!x1 @jogador1 @jogador2*`,
    );
  }

  try {
    const stats = await panel.fetchStats();

    const resolverAlvo = async (arg) => {
      if (arg.self) {
        return panel.resolverJogador({ waId: senderId, statsData: stats });
      }
      if (arg.waId) {
        return panel.resolverJogador({ waId: arg.waId, statsData: stats });
      }
      return panel.resolverJogador({ query: arg.query, statsData: stats });
    };

    const [r1, r2] = await Promise.all([
      resolverAlvo(args[0]),
      resolverAlvo(args[1]),
    ]);

    if (!r1.ok) return msg.reply(msgErroResolucao(r1, args[0].label || "Jogador 1"));
    if (!r2.ok) return msg.reply(msgErroResolucao(r2, args[1].label || "Jogador 2"));

    const p1 = r1.player;
    const p2 = r2.player;

    if (p1.steamid64 === p2.steamid64) {
      return msg.reply(
        `🪞 *${limparNickWa(p1.name)}* contra ele mesmo? Spoiler: empate técnico!`,
      );
    }

    let h2h = null;
    try {
      h2h = await panel.fetchHeadToHead(p1.steamid64, p2.steamid64);
    } catch (e) {
      try {
        const [d1, d2] = await Promise.all([
          panel.fetchPlayer(p1.steamid64),
          panel.fetchPlayer(p2.steamid64),
        ]);
        h2h = panel.calcularConfrontoDireto(d1, d2);
      } catch (e2) {}
    }

    const p1Wa = limparNickWa(p1.name);
    const p2Wa = limparNickWa(p2.name);

    // Envia card visual PNG do duelo X1 com as duas fotos da Steam
    if (client && client.pupBrowser) {
      try {
        const siteUrl = panel.getSitePublicUrl();
        const card = await profileCardService.renderX1CardPng({
          p1,
          p2,
          h2h,
          siteUrl: siteUrl.replace(/^https?:\/\//, ""),
          browser: client.pupBrowser,
        });

        const media = new MessageMedia(
          "image/png",
          card.base64,
          card.filename,
        );
        const duelLine =
          h2h && h2h.duelsTotal > 0
            ? `\n🥊 *Trocação direta (1v1):* *${p1Wa}* ${h2h.p1DuelKills} × ${h2h.p2DuelKills} *${p2Wa}* _(HS: ${h2h.p1DuelHs}×${h2h.p2DuelHs})_`
            : "";
        const caption =
          `⚔️ *DUELO X1:* *${p1Wa}* × *${p2Wa}*` +
          duelLine +
          `\n🌐 ${siteUrl}`;

        await client.sendMessage(groupId, media, { caption });
        return;
      } catch (cardErr) {
        console.error(
          "⚠️ Falha ao gerar card PNG do !x1, usando fallback em texto:",
          cardErr.message,
        );
      }
    }

    let pts1 = 0;
    let pts2 = 0;

    const linhaComp = (label, v1, v2, fmt = (v) => String(v)) => {
      let m1 = "";
      let m2 = "";
      if (v1 > v2) {
        pts1++;
        m1 = "🏆";
      } else if (v2 > v1) {
        pts2++;
        m2 = "🏆";
      }
      return `• *${label}:* ${m1}${fmt(v1)}  ×  ${fmt(v2)}${m2}`;
    };

    const linhas = [
      `⚔️ *DUELO X1 — ALIADOS GAMING* ⚔️`,
      `🔵 *${p1Wa}* (#${p1.rank} • Lvl ${p1.level})`,
      `🔴 *${p2Wa}* (#${p2.rank} • Lvl ${p2.level})`,
      "",
      linhaComp("ELO", p1.elo, p2.elo),
      linhaComp("Rating", p1.rating, p2.rating, (v) => Number(v).toFixed(2)),
      linhaComp("K/D", p1.kd, p2.kd, (v) => Number(v).toFixed(2)),
      linhaComp("ADR", p1.adr, p2.adr, (v) => Number(v).toFixed(1)),
      linhaComp("HS%", p1.hs_pct, p2.hs_pct, (v) => `${v}%`),
      linhaComp("Winrate", p1.winrate, p2.winrate, (v) => `${v}%`),
      linhaComp("MVPs", p1.mvp_count, p2.mvp_count),
      linhaComp(
        "Dano util/jogo",
        p1.utility_damage_per_match,
        p2.utility_damage_per_match,
        (v) => Number(v || 0).toFixed(1),
      ),
      linhaComp(
        "Cegos/jogo",
        p1.enemies_flashed_per_match,
        p2.enemies_flashed_per_match,
        (v) => Number(v || 0).toFixed(1),
      ),
      "",
    ];

    if (
      h2h &&
      (h2h.duelsTotal > 0 || h2h.contraTotal > 0 || h2h.juntosTotal > 0)
    ) {
      linhas.push(`🥊 *Confronto direto:*`);
      if (h2h.duelsTotal > 0) {
        linhas.push(
          `  • Trocação (1v1 • ${h2h.duelsTotal} kills): *${p1Wa}* ${h2h.p1DuelKills} × ${h2h.p2DuelKills} *${p2Wa}* _(HS: ${h2h.p1DuelHs}×${h2h.p2DuelHs})_`,
        );
      } else if (h2h.contraTotal > 0) {
        linhas.push(
          `  • Trocação (1v1): sem kills registradas nas demos ainda`,
        );
      }
      if (h2h.juntosTotal > 0) {
        linhas.push(
          `  • Juntos (${h2h.juntosTotal} jogos): ${h2h.juntosWins}V/${h2h.juntosLosses}D (*${h2h.juntosWinrate}%* WR)`,
        );
      }
      linhas.push("");
    }

    if (pts1 > pts2) {
      linhas.push(
        `🏁 *Veredito:* *${p1Wa}* leva a melhor por *${pts1} × ${pts2}* nos quesitos!`,
      );
    } else if (pts2 > pts1) {
      linhas.push(
        `🏁 *Veredito:* *${p2Wa}* leva a melhor por *${pts2} × ${pts1}* nos quesitos!`,
      );
    } else {
      linhas.push(
        `🏁 *Veredito:* Empate absoluto (*${pts1} × ${pts2}*)! Só resolvendo no servidor!`,
      );
    }

    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !x1:", err.message);
    await msg.reply(
      "⚠️ Não consegui comparar os jogadores agora. Tente novamente em instantes.",
    );
  }
}

async function ranking({ msg, parametro, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const stats = await panel.fetchStats();
    const ativos = (stats.players || []).filter((p) => (p.matches || 0) >= 1);

    if (ativos.length === 0) {
      return msg.reply(
        "📊 Ainda não há jogadores com partidas válidas na temporada atual.",
      );
    }

    const criterio = (parametro || "elo").trim().toLowerCase();
    const criterios = {
      elo: {
        titulo: "ELO (Geral)",
        sort: (a, b) => b.elo - a.elo || b.rating - a.rating,
        destaque: (p) => `*${p.elo} ELO* (Rtg ${Number(p.rating).toFixed(2)})`,
      },
      rating: {
        titulo: "Rating HLTV",
        sort: (a, b) => b.rating - a.rating || b.elo - a.elo,
        destaque: (p) => `*Rtg ${Number(p.rating).toFixed(2)}* (${p.elo} ELO)`,
      },
      kd: {
        titulo: "K/D",
        sort: (a, b) => b.kd - a.kd || b.kills - a.kills,
        destaque: (p) => `*K/D ${Number(p.kd).toFixed(2)}* (${p.kills}/${p.deaths})`,
      },
      adr: {
        titulo: "ADR",
        sort: (a, b) => b.adr - a.adr || b.rating - a.rating,
        destaque: (p) => `*${p.adr} ADR* (Rtg ${Number(p.rating).toFixed(2)})`,
      },
      hs: {
        titulo: "Headshot %",
        sort: (a, b) => b.hs_pct - a.hs_pct || b.head_shot_kills - a.head_shot_kills,
        destaque: (p) => `*${p.hs_pct}% HS* (${p.head_shot_kills} HS)`,
      },
      mvp: {
        titulo: "MVPs",
        sort: (a, b) => b.mvp_count - a.mvp_count || b.rating - a.rating,
        destaque: (p) => `*${p.mvp_count} MVPs* (Rtg ${Number(p.rating).toFixed(2)})`,
      },
      winrate: {
        titulo: "Winrate",
        sort: (a, b) => b.winrate - a.winrate || b.wins - a.wins,
        destaque: (p) => `*${p.winrate}% WR* (${p.wins}V/${p.losses}D)`,
      },
    };

    const cfg = criterios[criterio] || criterios.elo;
    const top10 = [...ativos].sort(cfg.sort).slice(0, 10);
    const medalhas = ["🥇", "🥈", "🥉"];

    const linhas = [
      `🏆 *RANKING ALIADOS — TOP ${top10.length} (${cfg.titulo})*`,
      "",
    ];

    top10.forEach((p, idx) => {
      const pos = medalhas[idx] || `*${idx + 1}.*`;
      const fire = p.on_fire ? " 🔥" : "";
      linhas.push(
        `${pos} *${limparNickWa(p.name)}*${fire} — ${cfg.destaque(p)} • ${p.matches}j`,
      );
    });

    linhas.push(
      "",
      `_Filtros: !ranking [elo | rating | kd | adr | hs | mvp | winrate]_`,
      `🌐 ${panel.getSitePublicUrl()}`,
    );

    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !ranking:", err.message);
    await msg.reply("⚠️ Não consegui carregar o ranking do painel agora.");
  }
}

async function zoeira({ msg, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const stats = await panel.fetchStats();
    const best = stats.zoeira?.best || [];
    const worst = stats.zoeira?.worst || [];

    if (best.length === 0 && worst.length === 0) {
      return msg.reply(
        "🤡 Ainda não há jogos suficientes na temporada para o Ranking da Zoeira!",
      );
    }

    const linhas = [
      `🎭 *RANKING DA ZOEIRA — ALIADOS GAMING*`,
      `_Mínimo de ${stats.zoeira?.min_matches_used || 1} jogo(s) na temporada_`,
      "",
      `🏆 *OS BRABOS (MELHORES)*`,
    ];

    for (const a of best) {
      if (!a?.winner) continue;
      linhas.push(
        `${a.icon} *${a.title}:* ${limparNickWa(a.winner.name)} — _${a.winner.value}_`,
      );
    }

    linhas.push("", `🤡 *OS QUEBRADOS (PIORES)*`);

    for (const a of worst) {
      if (!a?.winner) continue;
      linhas.push(
        `${a.icon} *${a.title}:* ${limparNickWa(a.winner.name)} — _${a.winner.value}_`,
      );
    }

    linhas.push("", `🌐 ${panel.getSitePublicUrl()}`);
    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !zoeira:", err.message);
    await msg.reply("⚠️ Não consegui carregar o Ranking da Zoeira agora.");
  }
}

async function server({ msg, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const st = await panel.fetchStatus();
    const online = st.status === "online";
    const statusLabel = online ? "🟢 *ONLINE*" : "🔴 *OFFLINE*";

    const linhas = [
      `🖥️ *${st.name || "ALIADOS GAMING"}* — ${statusLabel}`,
      "",
    ];

    if (online) {
      linhas.push(
        `🗺️ *Mapa:* ${st.map || "-"}`,
        `👥 *Jogadores:* ${st.players_count || 0}/${st.max_players || 16}`,
      );
      if (Array.isArray(st.players) && st.players.length > 0) {
        const nomes = st.players
          .map((p) => limparNickWa(typeof p === "string" ? p : p.name))
          .filter(Boolean);
        if (nomes.length > 0) {
          linhas.push(`🎮 *Online agora:* ${nomes.join(", ")}`);
        }
      }
    } else {
      linhas.push(`😴 O servidor de CS2 está desligado no momento.`);
    }

    if (st.connect_cmd) {
      linhas.push("", `🔗 *Conectar:*\n\`${st.connect_cmd}\``);
    }
    if (online && st.gotv_enabled && st.gotv_connect_cmd) {
      linhas.push(`📺 *GOTV:* \`${st.gotv_connect_cmd}\``);
    }

    linhas.push(`🌐 *Painel:* ${panel.getSitePublicUrl()}`);
    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !server:", err.message);
    await msg.reply("⚠️ Não consegui consultar o status do servidor agora.");
  }
}

async function enviarPartidaCardOuTexto({ msg, groupId, client, detail }) {
  if (client && client.pupBrowser) {
    try {
      const siteUrl = panel.getSitePublicUrl();
      const card = await profileCardService.renderMatchCardPng({
        match: detail,
        siteUrl: siteUrl.replace(/^https?:\/\//, ""),
        isAuto: false,
        browser: client.pupBrowser,
      });

      const mapa = formatarMapaCurto(detail.map);
      const sb = Array.isArray(detail.scoreboard) ? detail.scoreboard : [];
      const mvp = sb.find((p) => p.is_mvp) || detail.mvp;
      const demoLine = detail.demo?.url
        ? `\n🎬 *Demo (${detail.demo.size_mb || "?"} MB):* ${siteUrl}${detail.demo.url}`
        : "";
      const mvpLine = mvp
        ? `\n👑 *MVP:* ${limparNickWa(mvp.name)} (${mvp.kills}/${mvp.deaths}/${mvp.assists || 0} • Rtg ${Number(mvp.rating || 0).toFixed(2)})`
        : "";

      const caption =
        `🎮 *PARTIDA #${detail.matchid} — ${mapa}*\n` +
        `🏆 *${limparNickWa(detail.team1_name)}* ${detail.team1_score} × ${detail.team2_score} *${limparNickWa(detail.team2_name)}*` +
        mvpLine +
        demoLine +
        `\n💡 _Use *!partida <ID>* para ver outro jogo._`;

      const media = new MessageMedia("image/png", card.base64, card.filename);
      await client.sendMessage(groupId, media, { caption });
      return;
    } catch (cardErr) {
      console.error(
        "⚠️ Falha ao gerar card PNG da partida, usando fallback em texto:",
        cardErr.message,
      );
    }
  }

  await msg.reply(formatarDetalhePartida(detail));
}

async function ultimoJogo({ msg, groupId, client }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const matches = await panel.fetchMatches();
    if (!matches || matches.length === 0) {
      return msg.reply("📊 Nenhuma partida registrada no servidor ainda.");
    }

    const latest = matches[0];
    const detail = await panel.fetchMatchDetail(
      latest.matchid,
      latest.mapnumber || 0,
    );
    await enviarPartidaCardOuTexto({ msg, groupId, client, detail });
  } catch (err) {
    console.error("❌ Erro no comando !ultimojogo:", err.message);
    await msg.reply(
      "⚠️ Não consegui carregar os dados da última partida agora.",
    );
  }
}

async function partida({ msg, parametro, groupId, client }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const matches = await panel.fetchMatches();
    if (!matches || matches.length === 0) {
      return msg.reply("📊 Nenhuma partida registrada no servidor ainda.");
    }

    const raw = String(parametro || "").trim().replace(/^#/, "");
    if (!raw) {
      const recentes = matches.slice(0, 8);
      const linhas = [
        `📋 *ÚLTIMAS PARTIDAS DO SERVIDOR*`,
        "",
        ...recentes.map((m) => {
          const mapa = formatarMapaCurto(m.map);
          const data = formatarDataBr(m.end_time || m.start_time);
          const mvpTxt = m.mvp?.name ? ` • 👑 ${limparNickWa(m.mvp.name)}` : "";
          return `• *#${m.matchid}* — *${mapa}* (${m.team1_score}×${m.team2_score}) — ${data}${mvpTxt}`;
        }),
        "",
        `💡 *Como ver o scoreboard completo:*`,
        `Mande *!partida <ID>* (ex: *!partida ${recentes[0].matchid}*).`,
        `_Você também encontra o #ID de qualquer jogo mais antigo na aba *Partidas* do site:_ ${panel.getSitePublicUrl()}`,
      ];
      return msg.reply(linhas.join("\n"));
    }

    const parts = raw.split(/[/:\s]+/).filter(Boolean);
    const mid = parseInt(parts[0], 10);
    const mnumParam = parts[1] !== undefined ? parseInt(parts[1], 10) : null;

    if (isNaN(mid)) {
      return msg.reply(
        `⚠️ ID inválido. Use *!partida <ID>* (ex: *!partida ${matches[0].matchid}*).\n` +
          `_Dica: mande *!partida* sem número para ver os IDs recentes ou consulte a aba *Partidas* no site._`,
      );
    }

    const candidatas = matches.filter((m) => m.matchid === mid);
    if (candidatas.length === 0) {
      return msg.reply(
        `❌ Partida *#${mid}* não encontrada.\n` +
          `Mande *!partida* sem número para ver os IDs recentes ou confira o *#ID* na aba *Partidas* do site.`,
      );
    }

    const alvo =
      mnumParam !== null && !isNaN(mnumParam)
        ? candidatas.find((m) => (m.mapnumber || 0) === mnumParam) || candidatas[0]
        : candidatas[0];

    const detail = await panel.fetchMatchDetail(
      alvo.matchid,
      alvo.mapnumber || 0,
    );
    await enviarPartidaCardOuTexto({ msg, groupId, client, detail });
  } catch (err) {
    console.error("❌ Erro no comando !partida:", err.message);
    await msg.reply("⚠️ Não consegui carregar os dados dessa partida agora.");
  }
}

async function mapas({ msg, parametro, senderId, mentionedIds, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const argLower = String(parametro || "").trim().toLowerCase();
    const ehServer = ["server", "servidor", "geral", "todos", "all"].includes(
      argLower,
    );

    if (ehServer) {
      const matches = await panel.fetchMatches();
      if (!matches || matches.length === 0) {
        return msg.reply("🗺️ Ainda não há partidas registradas no servidor.");
      }
      const lista = panel.calcularMapasServidor(matches);
      const linhas = [
        `🗺️ *MAPAS MAIS JOGADOS — ALIADOS GAMING*`,
        `_${matches.length} partidas válidas no histórico_`,
        "",
      ];
      lista.forEach((m, idx) => {
        linhas.push(
          `${idx + 1}. *${formatarMapaCurto(m.map)}* — *${m.matches}* jogos (${m.pct}%) • média ${m.avgRounds} rounds`,
        );
      });
      linhas.push("", `_Use *!mapas [nick]* para ver os mapas de um jogador._`);
      return msg.reply(linhas.join("\n"));
    }

    const stats = await panel.fetchStats();
    const { res, label } = await resolverAlvoUnico({
      parametro,
      senderId,
      mentionedIds,
      stats,
    });
    if (!res.ok) {
      return msg.reply(msgErroResolucao(res, label));
    }

    const p = res.player;
    let listaMapas = Array.isArray(p.maps) ? [...p.maps] : [];
    let escopo = "temporada atual";

    if (listaMapas.length === 0) {
      const allDetails = await panel.fetchTodosDetalhesPartidas();
      const rel = panel.calcularRelacoesJogador(p.steamid64, allDetails);
      listaMapas = rel.mapas;
      escopo = "histórico geral";
    }

    if (listaMapas.length === 0) {
      return msg.reply(
        `🗺️ *${limparNickWa(p.name)}* ainda não tem mapas registrados no servidor.`,
      );
    }

    const ordenados = [...listaMapas].sort(
      (a, b) =>
        b.winrate - a.winrate || b.matches - a.matches || b.kd - a.kd,
    );
    const melhor = ordenados[0];
    const pior =
      ordenados.length >= 2
        ? [...listaMapas].sort(
            (a, b) =>
              a.winrate - b.winrate || b.matches - a.matches || a.kd - b.kd,
          )[0]
        : null;

    const linhas = [
      `🗺️ *MAPAS DE ${limparNickWa(p.name)}* _(${escopo})_`,
      "",
      `🏆 *Melhor mapa:* ${formatarMapaCurto(melhor.map)} (${melhor.winrate}% WR • K/D ${melhor.kd})`,
    ];

    if (pior && pior.map !== melhor.map) {
      linhas.push(
        `💀 *Pior mapa:* ${formatarMapaCurto(pior.map)} (${pior.winrate}% WR • K/D ${pior.kd})`,
      );
    }

    linhas.push("", `📊 *Detalhamento:*`);
    for (const m of ordenados) {
      const derrotas = m.matches - m.wins;
      linhas.push(
        `• *${formatarMapaCurto(m.map)}* — ${m.wins}V/${derrotas}D (*${m.winrate}%* WR) • K/D ${m.kd} (${m.kills}/${m.deaths})`,
      );
    }

    linhas.push(
      "",
      `_Use *!mapas server* para ver os mapas mais jogados do servidor._`,
    );
    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !mapas:", err.message);
    await msg.reply("⚠️ Não consegui consultar as estatísticas de mapas agora.");
  }
}

async function carrasco({ msg, parametro, senderId, mentionedIds, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const stats = await panel.fetchStats();
    const { res, label } = await resolverAlvoUnico({
      parametro,
      senderId,
      mentionedIds,
      stats,
    });
    if (!res.ok) {
      return msg.reply(msgErroResolucao(res, label));
    }

    const p = res.player;
    const nameBySteam = Object.fromEntries(
      (stats.players || []).map((pl) => [pl.steamid64, pl.name]),
    );
    const allDetails = await panel.fetchTodosDetalhesPartidas();
    const rel = panel.calcularRelacoesJogador(
      p.steamid64,
      allDetails,
      nameBySteam,
    );

    if (rel.totalPartidas === 0) {
      return msg.reply(
        `😈 *${limparNickWa(p.name)}* ainda não tem partidas registradas no histórico do servidor.`,
      );
    }

    const linhas = [
      `😈 *CARRASCOS & FREGUESES — ${limparNickWa(p.name)}*`,
      `_Histórico geral • ${rel.totalPartidas} partida(s) analisada(s)_`,
      "",
      `💀 *CARRASCOS (contra quem mais perde):*`,
    ];

    if (rel.carrascos.length === 0) {
      linhas.push(`  • Invicto contra todo mundo até agora! 😎`);
    } else {
      rel.carrascos.slice(0, 3).forEach((c, idx) => {
        const icon = idx === 0 ? "😈" : `${idx + 1}.`;
        linhas.push(
          `  ${icon} *${limparNickWa(c.name)}* — ${c.vitorias}V / ${c.derrotas}D contra (*${c.lossrate}%* derrotas • ${c.jogos}j)`,
        );
      });
    }

    linhas.push("", `🐑 *FREGUESES (contra quem mais ganha):*`);
    if (rel.fregueses.length === 0) {
      linhas.push(`  • Ainda não fez nenhum freguês no servidor 😬`);
    } else {
      rel.fregueses.slice(0, 3).forEach((f, idx) => {
        const icon = idx === 0 ? "👑" : `${idx + 1}.`;
        linhas.push(
          `  ${icon} *${limparNickWa(f.name)}* — ${f.vitorias}V / ${f.derrotas}D contra (*${f.winrate}%* WR • ${f.jogos}j)`,
        );
      });
    }

    linhas.push(
      "",
      `_Veja também os melhores/piores duos jogando juntos com *!parceiro*._`,
    );
    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !carrasco:", err.message);
    await msg.reply("⚠️ Não consegui calcular carrascos e fregueses agora.");
  }
}

async function parceiro({ msg, parametro, senderId, mentionedIds, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const stats = await panel.fetchStats();
    const { res, label } = await resolverAlvoUnico({
      parametro,
      senderId,
      mentionedIds,
      stats,
    });
    if (!res.ok) {
      return msg.reply(msgErroResolucao(res, label));
    }

    const p = res.player;
    const nameBySteam = Object.fromEntries(
      (stats.players || []).map((pl) => [pl.steamid64, pl.name]),
    );
    const allDetails = await panel.fetchTodosDetalhesPartidas();
    const rel = panel.calcularRelacoesJogador(
      p.steamid64,
      allDetails,
      nameBySteam,
    );

    if (rel.totalPartidas === 0) {
      return msg.reply(
        `🤝 *${limparNickWa(p.name)}* ainda não tem partidas registradas no histórico do servidor.`,
      );
    }

    const linhas = [
      `🤝 *PARCEIROS & ZICAS — ${limparNickWa(p.name)}*`,
      `_Histórico geral • ${rel.totalPartidas} partida(s) analisada(s)_`,
      "",
      `🔥 *MELHORES PARCEIROS (jogando juntos):*`,
    ];

    if (rel.melhoresParceiros.length === 0) {
      linhas.push(`  • Ainda sem vitórias em dupla no histórico.`);
    } else {
      rel.melhoresParceiros.slice(0, 3).forEach((d, idx) => {
        const icon = idx === 0 ? "🤝" : `${idx + 1}.`;
        linhas.push(
          `  ${icon} *${limparNickWa(d.name)}* — ${d.vitorias}V / ${d.derrotas}D juntos (*${d.winrate}%* WR • ${d.jogos}j)`,
        );
      });
    }

    linhas.push("", `🧱 *MAIORES ZICAS (piores duos juntos):*`);
    if (rel.pioresParceiros.length === 0) {
      linhas.push(`  • Nenhuma zica registrada até agora! 😎`);
    } else {
      rel.pioresParceiros.slice(0, 3).forEach((z, idx) => {
        const icon = idx === 0 ? "🧱" : `${idx + 1}.`;
        linhas.push(
          `  ${icon} *${limparNickWa(z.name)}* — ${z.vitorias}V / ${z.derrotas}D juntos (*${z.winrate}%* WR • ${z.jogos}j)`,
        );
      });
    }

    linhas.push(
      "",
      `_Veja também quem te amassa e quem é seu freguês com *!carrasco*._`,
    );
    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !parceiro:", err.message);
    await msg.reply("⚠️ Não consegui calcular os parceiros e zicas agora.");
  }
}

async function times({ msg, parametro, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const abertas = await partidaService.getPartidasAbertas(groupId);
    if (!abertas || abertas.length === 0) {
      return msg.reply(
        "⚠️ Não há nenhuma lobby aberta agora para balancear times.\nCrie um *!mix* primeiro!",
      );
    }

    let partidaAlvo = null;
    const numParam = parseInt(String(parametro || "").trim().replace(/^#/, ""), 10);

    if (!isNaN(numParam)) {
      partidaAlvo = abertas.find((p) => p.numero_lobby === numParam);
      if (!partidaAlvo) {
        return msg.reply(
          `⚠️ Lobby *#${numParam}* não encontrada entre as lobbies abertas.`,
        );
      }
    } else if (abertas.length === 1) {
      partidaAlvo = abertas[0];
    } else {
      const mixes = abertas.filter((p) => p.max_players >= 10);
      if (mixes.length === 1) {
        partidaAlvo = mixes[0];
      } else {
        const lista = abertas
          .map((p) => `• *!times ${p.numero_lobby}* — ${p.titulo} (${p.tipo})`)
          .join("\n");
        return msg.reply(
          `🤔 Há mais de uma lobby aberta. Informe o número:\n\n${lista}`,
        );
      }
    }

    const titulares = await jogadorService.getTitulares(partidaAlvo.id);
    if (!titulares || titulares.length < 4) {
      return msg.reply(
        `⚠️ A *Lobby #${partidaAlvo.numero_lobby}* tem apenas *${titulares?.length || 0}* titular(es).\n` +
          `É preciso ter pelo menos *4 jogadores* na lista para sugerir times equilibrados!`,
      );
    }

    const stats = await panel.fetchStats();
    const skillBase = Number(stats.ranking_rules?.skill_base || 1000);
    const jogadoresResolvidos = await Promise.all(
      titulares.map(async (t) => {
        const ehComplete =
          t.is_complete === 1 || String(t.jogador_id).startsWith("complete_");
        const nomeExibicao = ehComplete
          ? `${t.nick_complete || "Complete"} [Complete]`
          : await resolverNomeJogador(t.jogador_id);

        let res = { ok: false };
        if (ehComplete && t.nick_complete) {
          res = await panel.resolverJogador({
            query: t.nick_complete,
            statsData: stats,
          });
        } else if (!ehComplete) {
          res = await panel.resolverJogador({
            waId: t.jogador_id,
            statsData: stats,
          });
        }

        const sitePlayer = res.ok && res.player ? res.player : null;
        let steamid64 = sitePlayer?.steamid64 || null;

        // Se não achou no /api/stats (ex: complete ou não-VIP), tenta localizar o SteamID no histórico de partidas!
        if (!steamid64) {
          const buscaHist = ehComplete ? t.nick_complete : nomeExibicao;
          const histMatch = await panel.buscarSteamIdNoHistorico(buscaHist);
          if (histMatch?.steamid64) {
            steamid64 = histMatch.steamid64;
          }
        }

        let externalRank = null;
        try {
          externalRank = await externalRankService.syncRanksExternos({
            waId: ehComplete ? null : t.jogador_id,
            steamid64,
          });
        } catch (e) {}

        const calib = externalRankService.calcularEloCalibrado({
          sitePlayer,
          externalRank,
          skillBase,
        });

        return {
          nome: nomeExibicao,
          siteName: sitePlayer?.name || null,
          elo: calib.elo,
          level: sitePlayer?.level || 5,
          rating: sitePlayer?.rating || 1.0,
          matches: sitePlayer?.matches || 0,
          calibrado: calib.calibrado,
          tag: calib.tag,
        };
      }),
    );

    const bal = panel.balancearTimes(jogadoresResolvidos);
    if (!bal) {
      return msg.reply("⚠️ Não foi possível balancear os times agora.");
    }

    const formatarMembro = (j) => {
      const marca = j.calibrado ? "" : "*";
      const tagTxt = j.tag || (j.calibrado ? `Lvl ${j.level}` : "Base");
      return `  • *${limparNickWa(j.nome)}* — ${j.elo}${marca} ELO _(${tagTxt})_`;
    };

    const linhas = [
      `⚖️ *SUGESTÃO DE TIMES — Lobby #${partidaAlvo.numero_lobby}*`,
      `🎮 _${partidaAlvo.titulo}_ (${titulares.length}/${partidaAlvo.max_players} jogadores)`,
      "",
      `🔵 *TIME A* — Média: *${bal.eloMedioA} ELO* (${bal.probA}%)`,
      ...bal.timeA.map(formatarMembro),
      "",
      `🔴 *TIME B* — Média: *${bal.eloMedioB} ELO* (${bal.probB}%)`,
      ...bal.timeB.map(formatarMembro),
      "",
      `📊 *Diferença média:* ${bal.diferencaElo} ELO`,
    ];

    if (bal.capitaes.length >= 2) {
      linhas.push(
        `👑 *Capitães sugeridos (pick):* *${limparNickWa(bal.capitaes[0].nome)}* (${bal.capitaes[0].elo}) × *${limparNickWa(bal.capitaes[1].nome)}* (${bal.capitaes[1].elo})`,
      );
    }

    linhas.push(
      "",
      `💡 _Apenas sugestão calibrada com ELO do servidor + FACEIT/GC/MM._`,
    );
    if (bal.semHistoricoCount > 0) {
      linhas.push(
        `_(*) ${bal.semHistoricoCount} jogador(es) sem histórico/patente usando base 1100 ELO (use *!gc*, *!faceit* ou *!mm* para calibrar)._`,
      );
    }
    if (titulares.length < partidaAlvo.max_players) {
      linhas.push(
        `_⏳ Lobby ainda não fechou (${titulares.length}/${partidaAlvo.max_players}) — rode *!times* novamente quando completar!_`,
      );
    }

    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !times:", err.message);
    await msg.reply("⚠️ Não consegui gerar a sugestão de times agora.");
  }
}

function agregarCampeoesPresencial(editions) {
  const mapa = new Map();

  for (const ed of editions || []) {
    for (const w of ed.winners || []) {
      const key = w.steamid64
        ? `sid:${w.steamid64}`
        : `name:${panel.normalizarCompacto(w.name)}`;
      if (!mapa.has(key)) {
        mapa.set(key, {
          name: w.name,
          steamid64: w.steamid64 || null,
          edicoes: [],
        });
      }
      mapa.get(key).edicoes.push({
        title: ed.title,
        year: ed.year,
        event: ed.event,
        team_name: ed.team_name,
        winners: ed.winners || [],
      });
    }
  }

  return [...mapa.values()]
    .map((c) => ({
      ...c,
      count: c.edicoes.length,
      edicoes: c.edicoes.sort((a, b) => (b.year || 0) - (a.year || 0)),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

async function presencial({ msg, parametro, mentionedIds, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const stats = await panel.fetchStats();
    const editions = Array.isArray(stats.iem_editions) ? stats.iem_editions : [];

    if (editions.length === 0) {
      return msg.reply(
        "🏆 Ainda não há edições presenciais cadastradas no site.",
      );
    }

    const campeoes = agregarCampeoesPresencial(editions);
    const rawParam = String(parametro || "").trim();

    // 1. Consulta por menção (@jogador) ou nick/ano
    if ((mentionedIds && mentionedIds.length > 0) || rawParam) {
      // Verifica primeiro se é filtro por ano (ex: 2025) ou número de edição (ex: 4, 4º)
      const numMatch = rawParam.match(/^(\d{1,4})[º°]?$/);
      if (numMatch && (!mentionedIds || mentionedIds.length === 0)) {
        const num = parseInt(numMatch[1], 10);
        const edEncontrada = editions.find(
          (e) =>
            Number(e.year) === num ||
            new RegExp(`^${num}[º°]?\\b`).test(String(e.title || "").trim()),
        );
        if (edEncontrada) {
          const elenco = (edEncontrada.winners || [])
            .map((w) => `  • *${limparNickWa(w.name)}*`)
            .join("\n");
          return msg.reply(
            `🏆 *${edEncontrada.event || "PRESENCIAL"} — ${edEncontrada.title}*\n` +
              `🎖️ *Campeões:*\n${elenco}\n\n` +
              `🌐 ${panel.getSitePublicUrl()}`,
          );
        }
      }

      // Busca por jogador (@menção ou nick)
      let sidAlvo = null;
      let nomeBusca = rawParam;

      if (mentionedIds && mentionedIds.length > 0) {
        const r = await panel.resolverJogador({
          waId: mentionedIds[0],
          statsData: stats,
        });
        if (r.ok && r.player) {
          sidAlvo = r.player.steamid64;
          nomeBusca = r.player.name;
        }
      } else {
        const r = await panel.resolverJogador({
          query: rawParam,
          statsData: stats,
        });
        if (r.ok && r.player) {
          sidAlvo = r.player.steamid64;
          nomeBusca = r.player.name;
        }
      }

      const qComp = panel.normalizarCompacto(rawParam);
      const encontrado = campeoes.find(
        (c) =>
          (sidAlvo && c.steamid64 && c.steamid64 === sidAlvo) ||
          (qComp &&
            (panel.normalizarCompacto(c.name) === qComp ||
              panel.normalizarCompacto(c.name).includes(qComp) ||
              (qComp.length >= 3 && qComp.includes(panel.normalizarCompacto(c.name))))),
      );

      if (!encontrado) {
        return msg.reply(
          `🏆 *${limparNickWa(nomeBusca)}* ainda não tem títulos presenciais registrados.\n` +
            `_Na fila pelo primeiro troféu da IEM Saint White! 😅_\n\n` +
            `Use *!presencial* sem filtro para ver todos os campeões.`,
        );
      }

      const linhasJogador = [
        `🏆 *TÍTULOS PRESENCIAIS — ${limparNickWa(encontrado.name)}*`,
        `👑 *${encontrado.count}x Campeão* (${encontrado.edicoes[0]?.event || "IEM SAINT WHITE"})`,
        "",
      ];
      for (const ed of encontrado.edicoes) {
        const time = ed.winners.map((w) => limparNickWa(w.name)).join(", ");
        linhasJogador.push(`🥇 *${ed.title}*\n  └ _Time:_ ${time}`);
      }
      linhasJogador.push("", `🌐 ${panel.getSitePublicUrl()}`);
      return msg.reply(linhasJogador.join("\n"));
    }

    // 2. Lista completa de todas as edições + Hall da Fama de títulos
    const nomeEvento = editions[0]?.event || "PRESENCIAIS ALIADOS";
    const linhas = [
      `🏆 *HALL DOS CAMPEÕES — ${nomeEvento}* 🏆`,
      `_${editions.length} edições presenciais registradas_`,
      "",
    ];

    for (const ed of editions) {
      const nomes = (ed.winners || []).map((w) => limparNickWa(w.name)).join(", ");
      linhas.push(`🥇 *${ed.title}*`, `  └ ${nomes}`);
    }

    const multiCampeoes = campeoes.filter((c) => c.count >= 2);
    if (multiCampeoes.length > 0) {
      linhas.push("", `👑 *MAIORES CAMPEÕES (MULTI-TÍTULOS):*`);
      for (const c of multiCampeoes) {
        const anos = c.edicoes.map((e) => e.year).join(", ");
        linhas.push(`• *${limparNickWa(c.name)}* — *${c.count}x* (${anos})`);
      }
    }

    linhas.push(
      "",
      `_Filtros: *!presencial <ano>* ou *!presencial <nick>*_`,
      `🌐 ${panel.getSitePublicUrl()}`,
    );

    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !presencial:", err.message);
    await msg.reply("⚠️ Não consegui carregar os campeões presenciais agora.");
  }
}

// ─── PATENTES EXTERNAS (!gc, !faceit, !mm, !patentes, !setpatente) ────────────

async function obterSteamIdDoWa(waId) {
  try {
    const link = await panel.getVinculoPorWaId(waId);
    if (link?.steamid64) return link.steamid64;
    const stats = await panel.fetchStats();
    const res = await panel.resolverJogador({ waId, statsData: stats });
    return res.ok ? res.player.steamid64 : null;
  } catch (e) {
    return null;
  }
}

async function gcCmd({ msg, parametro, senderId, nome, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  const raw = String(parametro || "").trim();
  const atual = await externalRankService.getRankPorWaId(senderId);

  if (!raw) {
    return msg.reply(
      `🎯 *SUAS PATENTES — ${nome}*\n` +
        `${externalRankService.formatarResumoPatentes(atual)}\n\n` +
        `Para definir sua GC: *!gc <1 a 21>* (ex: *!gc 15*)`,
    );
  }

  if (atual?.travado === 1) {
    return msg.reply(
      `🔒 Sua patente foi definida/travada por um admin (${externalRankService.formatarResumoPatentes(atual)}). Peça a um admin se precisar ajustar.`,
    );
  }

  const lvl = parseInt(raw, 10);
  if (isNaN(lvl) || lvl < 1 || lvl > 21 || String(lvl) !== raw) {
    return msg.reply("⚠️ Informe um nível da GC válido de *1 a 21*. Ex: *!gc 15*");
  }

  const steamid64 = await obterSteamIdDoWa(senderId);
  const salvo = await externalRankService.salvarRankManual({
    waId: senderId,
    steamid64,
    campo: "gc",
    valor: lvl,
  });
  const calib = externalRankService.calcularEloCalibrado({ externalRank: salvo });

  await msg.reply(
    `✅ *${nome}* registrou *GC Level ${lvl}*!\n` +
      `📊 Patentes: ${externalRankService.formatarResumoPatentes(salvo)}\n` +
      `⚖️ Base externa para o *!times*: *${calib.elo} ELO*`,
  );
}

async function faceitCmd({ msg, parametro, senderId, nome, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  const raw = String(parametro || "").trim().toLowerCase();
  const atual = await externalRankService.getRankPorWaId(senderId);
  const steamid64 = await obterSteamIdDoWa(senderId);

  // Sem parâmetro ou "sync": puxa automaticamente da API oficial da FACEIT pelo SteamID64!
  if (!raw || raw === "sync" || raw === "atualizar") {
    if (steamid64 && process.env.FACEIT_API_KEY) {
      const synced = await externalRankService.syncRanksExternos({
        waId: senderId,
        steamid64,
        force: true,
      });
      if (synced?.faceit_level) {
        const calib = externalRankService.calcularEloCalibrado({
          externalRank: synced,
        });
        return msg.reply(
          `⚡ *FACEIT sincronizada automaticamente — ${nome}*\n` +
            `🎮 Conta: *${limparNickWa(synced.faceit_nick || "FACEIT")}*\n` +
            `🏅 *Level ${synced.faceit_level}* — *${synced.faceit_elo || calib.elo} ELO*\n` +
            `📊 Patentes: ${externalRankService.formatarResumoPatentes(synced)}`,
        );
      }
    }

    return msg.reply(
      `🎯 *FACEIT — ${nome}*\n` +
        `Atual: ${externalRankService.formatarResumoPatentes(atual)}\n\n` +
        `Não encontrei conta FACEIT vinculada ao seu SteamID automaticamente.\n` +
        `Você pode cadastrar manualmente: *!faceit <1 a 10>* (ex: *!faceit 7*)`,
    );
  }

  if (atual?.travado === 1) {
    return msg.reply(
      `🔒 Sua patente foi definida/travada por um admin (${externalRankService.formatarResumoPatentes(atual)}).`,
    );
  }

  const lvl = parseInt(raw, 10);
  if (isNaN(lvl) || lvl < 1 || lvl > 10 || String(lvl) !== raw) {
    return msg.reply(
      "⚠️ Informe um Level da FACEIT de *1 a 10* (ex: *!faceit 7*) ou mande *!faceit* vazio para puxar automático da Steam.",
    );
  }

  const salvo = await externalRankService.salvarRankManual({
    waId: senderId,
    steamid64,
    campo: "faceit",
    valor: lvl,
  });
  const calib = externalRankService.calcularEloCalibrado({ externalRank: salvo });

  await msg.reply(
    `✅ *${nome}* registrou *FACEIT Level ${lvl}*!\n` +
      `📊 Patentes: ${externalRankService.formatarResumoPatentes(salvo)}\n` +
      `⚖️ Base externa para o *!times*: *${calib.elo} ELO*`,
  );
}

async function mmCmd({ msg, parametro, senderId, nome, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  const raw = String(parametro || "").trim();
  const rawLower = raw.toLowerCase();
  const atual = await externalRankService.getRankPorWaId(senderId);
  const steamid64 = await obterSteamIdDoWa(senderId);

  if (!raw || rawLower === "sync" || rawLower === "atualizar") {
    if (steamid64 && process.env.LEETIFY_API_KEY) {
      const synced = await externalRankService.syncRanksExternos({
        waId: senderId,
        steamid64,
        force: true,
      });
      if (synced?.mm_rating) {
        const calib = externalRankService.calcularEloCalibrado({
          externalRank: synced,
        });
        return msg.reply(
          `⚡ *Premier (MM) sincronizado automaticamente — ${nome}*\n` +
            `🏅 *Premier ${Number(synced.mm_rating).toLocaleString("pt-BR")}*\n` +
            `📊 Patentes: ${externalRankService.formatarResumoPatentes(synced)}\n` +
            `⚖️ Base externa para o *!times*: *${calib.elo} ELO*`,
        );
      }
    }

    return msg.reply(
      `🎯 *PREMIER / MM — ${nome}*\n` +
        `Atual: ${externalRankService.formatarResumoPatentes(atual)}\n\n` +
        `Não encontrei Premier recente no Leetify para o seu SteamID.\n` +
        `Você pode cadastrar manualmente: *!mm <pontos>* (ex: *!mm 14500* ou *!mm 14.5k*)`,
    );
  }

  if (atual?.travado === 1) {
    return msg.reply(
      `🔒 Sua patente foi definida/travada por um admin (${externalRankService.formatarResumoPatentes(atual)}).`,
    );
  }

  const pts = externalRankService.parseMmInput(raw);
  if (!pts) {
    return msg.reply(
      "⚠️ Informe uma pontuação Premier válida (1.000 a 40.000). Ex: *!mm 14500* ou *!mm 14.5k*",
    );
  }

  const salvo = await externalRankService.salvarRankManual({
    waId: senderId,
    steamid64,
    campo: "mm",
    valor: pts,
  });
  const calib = externalRankService.calcularEloCalibrado({ externalRank: salvo });

  await msg.reply(
    `✅ *${nome}* registrou *Premier ${pts.toLocaleString("pt-BR")}*!\n` +
      `📊 Patentes: ${externalRankService.formatarResumoPatentes(salvo)}\n` +
      `⚖️ Base externa para o *!times*: *${calib.elo} ELO*`,
  );
}

async function patentesCmd({ msg, groupId }) {
  if (!(await panel.isGrupoAliados(groupId))) return;

  try {
    const lista = await externalRankService.listarTodosRanks();
    const validos = lista.filter(
      (r) => r.faceit_level || r.gc_level || r.mm_rating,
    );

    if (validos.length === 0) {
      return msg.reply(
        `📊 Nenhuma patente externa cadastrada/sincronizada ainda.\n` +
          `Use *!faceit* (puxa automático!), *!gc <1-21>* ou *!mm <pontos>* para calibrar o *!times*!`,
      );
    }

    const linhas = [
      `🎯 *PATENTES CADASTRADAS — CALIBRAÇÃO DO !TIMES*`,
      `_⚡ = puxado automaticamente (FACEIT/Leetify) | 🔒 = travado por admin_`,
      "",
    ];

    for (const r of validos.slice(0, 35)) {
      const nome = limparNickWa(r.bot_nick || r.faceit_nick || r.wa_id);
      const lock = r.travado === 1 ? " 🔒" : "";
      const calib = externalRankService.calcularEloCalibrado({
        externalRank: r,
      });
      linhas.push(
        `• *${nome}*${lock}: ${externalRankService.formatarResumoPatentes(r)} → _~${calib.elo} ELO_`,
      );
    }

    linhas.push(
      "",
      `_Atualize a sua: *!faceit* (automático), *!gc <1-21>* ou *!mm <pontos>*._`,
    );
    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !patentes:", err.message);
    await msg.reply("⚠️ Não consegui listar as patentes agora.");
  }
}

async function setPatenteCmd({
  msg,
  parametro,
  mentionedIds,
  groupId,
  isOwner,
  isSuperAdmin,
}) {
  if (!(await panel.isGrupoAliados(groupId))) return;
  if (!isOwner && !isSuperAdmin) {
    return msg.reply(
      "⛔ Apenas Owner ou SuperAdmin pode alterar/travar patentes de outros jogadores.",
    );
  }

  if (!mentionedIds || mentionedIds.length === 0) {
    return msg.reply(
      `🔧 *DEFINIR / TRAVAR PATENTE (ADMIN)*\n\n` +
        `Use marcando o jogador:\n` +
        `• *!setpatente @jogador gc 16*\n` +
        `• *!setpatente @jogador faceit 8*\n` +
        `• *!setpatente @jogador mm 15k*\n` +
        `• *!setpatente @jogador destravar*`,
    );
  }

  const alvoId = mentionedIds[0];
  const tokens = String(parametro || "")
    .replace(/@\d+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const tipo = (tokens[0] || "").toLowerCase();
  const valorStr = tokens[1] || "";
  const nomeAlvo = await resolverNomeJogador(alvoId);
  const steamid64 = await obterSteamIdDoWa(alvoId);

  if (tipo === "destravar" || tipo === "unlock") {
    await externalRankService.salvarRankManual({
      waId: alvoId,
      steamid64,
      campo: "destravar",
      valor: null,
      travar: false,
    });
    return msg.reply(
      `🔓 Patentes de *${nomeAlvo}* destravadas — ele já pode atualizar novamente.`,
    );
  }

  let valor = null;
  if (tipo === "gc") {
    valor = parseInt(valorStr, 10);
    if (isNaN(valor) || valor < 1 || valor > 21) {
      return msg.reply("⚠️ Nível GC inválido (1 a 21).");
    }
  } else if (tipo === "faceit") {
    valor = parseInt(valorStr, 10);
    if (isNaN(valor) || valor < 1 || valor > 10) {
      return msg.reply("⚠️ Level FACEIT inválido (1 a 10).");
    }
  } else if (tipo === "mm" || tipo === "premier") {
    valor = externalRankService.parseMmInput(valorStr);
    if (!valor) {
      return msg.reply("⚠️ Pontuação Premier/MM inválida (ex: 14500 ou 14.5k).");
    }
  } else {
    return msg.reply(
      "⚠️ Tipo inválido. Use *gc*, *faceit*, *mm* ou *destravar*. Ex: *!setpatente @Fulano gc 16*",
    );
  }

  const salvo = await externalRankService.salvarRankManual({
    waId: alvoId,
    steamid64,
    campo: tipo === "premier" ? "mm" : tipo,
    valor,
    travar: true,
  });

  await msg.reply(
    `🔒 *Patente de ${nomeAlvo} atualizada e travada!*\n` +
      `📊 ${externalRankService.formatarResumoPatentes(salvo)}`,
  );
}

// ─── CONFIGURAÇÃO DO GRUPO ALIADOS (!setaliados) ──────────────────────────────

async function setAliadosGrupo({
  msg,
  parametro,
  groupId,
  isGroup,
  isOwner,
  isSuperAdmin,
}) {
  if (isGroup) {
    if (!isOwner && !isSuperAdmin) return;
    await panel.setGrupoAliadosId(groupId);
    return msg.reply(
      `✅ Este grupo (\`${groupId}\`) foi definido como o *Grupo Oficial do Aliados*!\n` +
        `Comandos liberados aqui: *!perfil*, *!x1*, *!ranking*, *!zoeira*, *!server* e reações no *!eu*.`,
    );
  }

  // Na DM: somente owner
  if (!isOwner) return;

  if (!parametro || !parametro.trim()) {
    const atual = await panel.getGrupoAliadosId();
    return msg.reply(
      `📍 *Grupo Aliados atual:* \`${atual || "não configurado"}\`\n\n` +
        `Para alterar, use:\n` +
        `• *!setaliados <#numero>* (número da lista de *!grupos*)\n` +
        `• *!setaliados <groupId@g.us>*`,
    );
  }

  let alvoId = parametro.trim();
  const indice = parseInt(alvoId, 10);
  if (!isNaN(indice) && !alvoId.includes("@")) {
    const grupos = await grupoService.getGruposAutorizados();
    const grupo = grupos[indice - 1];
    if (!grupo) {
      return msg.reply(
        `⚠️ Grupo #${indice} não encontrado. Use *!grupos* para conferir.`,
      );
    }
    alvoId = grupo.id_grupo;
  }

  await panel.setGrupoAliadosId(alvoId);
  await msg.reply(
    `✅ Grupo do Aliados definido para: \`${alvoId}\`\n` +
      `Os extras do servidor CS2 funcionarão exclusivamente nesse grupo.`,
  );
}

// ─── COMANDOS DE VÍNCULO NA DM (OWNER & SUPERADMINS) ──────────────────────────

async function listarVinculosCmd({ msg, parametro, client }) {
  try {
    const filtro = String(parametro || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\[\]().,:;!?*`_~]/g, "")
      .trim()
      .toLowerCase();

    const [stats, vinculos, aliadosUsers] = await Promise.all([
      panel.fetchStats(true),
      panel.listarVinculos(),
      panel.listarUsuariosAliados(),
    ]);

    const sitePlayers = stats.players || [];
    const waVinculados = new Set(vinculos.map((v) => v.wa_id));
    const steamUsados = new Set(vinculos.map((v) => v.steamid64));
    const pendentes = aliadosUsers.filter((u) => !waVinculados.has(u.id));
    const siteSemDono = sitePlayers.filter((p) => !steamUsados.has(p.steamid64));

    const ehPendentes =
      filtro.startsWith("pend") ||
      filtro === "bot" ||
      filtro.startsWith("falt") ||
      filtro.startsWith("sem");
    const ehSite =
      filtro.startsWith("site") ||
      filtro.startsWith("livr") ||
      filtro.startsWith("disp") ||
      filtro === "painel" ||
      filtro === "cs2";

    if (ehPendentes) {
      if (pendentes.length === 0) {
        return msg.reply(
          "✅ Todos os jogadores ativos do grupo do Aliados já estão vinculados!",
        );
      }
      const linhasPend = [];
      for (const u of pendentes) {
        let label = u.nome;
        if (!label && client && typeof client.getContactById === "function") {
          try {
            const c = await client.getContactById(u.id);
            label = c?.pushname || c?.name || null;
          } catch (e) {}
        }
        const num = u.id.replace("@c.us", "");
        linhasPend.push(
          label
            ? `• *${limparNickWa(label)}* (\`${num}\`)${u.nome ? "" : " _[sem !nick]_"}`
            : `• \`${num}\` _[sem !nick]_`,
        );
      }
      return msg.reply(
        `⏳ *PENDENTES DE VÍNCULO NO ALIADOS (${pendentes.length})*\n\n${linhasPend.join("\n")}\n\n` +
          `Use *!vinculos site* para ver os players livres no site e *!vincular numero_ou_nick = nick_ou_steamid* para vincular.`,
      );
    }

    if (ehSite) {
      if (siteSemDono.length === 0) {
        return msg.reply("✅ Todos os jogadores do site já estão vinculados!");
      }
      const lista = siteSemDono
        .map((p) => `• *${limparNickWa(p.name)}* (${p.matches}j) — \`${p.steamid64}\``)
        .join("\n");
      return msg.reply(
        `🌐 *PLAYERS DO SITE SEM VÍNCULO (${siteSemDono.length})*\n\n${lista}\n\n` +
          `Use *!vincular nick_bot = nick_site* (ou o SteamID64 acima).`,
      );
    }

    if (filtro && filtro !== "todos" && filtro !== "all") {
      return msg.reply(
        `⚠️ Filtro *${limparNickWa(parametro)}* não reconhecido.\n\n` +
          `Use:\n` +
          `• *!vinculos* — mostra resumo + vinculados\n` +
          `• *!vinculos pendentes* — mostra nicks do bot ainda sem vínculo\n` +
          `• *!vinculos site* — mostra players do site ainda sem vínculo`,
      );
    }

    const linhas = [
      `🔗 *VÍNCULOS BOT ↔ SITE ALIADOS*`,
      `✅ Vinculados: *${vinculos.length}* | ⏳ Pendentes no bot: *${pendentes.length}* | 🌐 Livres no site: *${siteSemDono.length}*`,
      "",
    ];

    if (vinculos.length > 0) {
      linhas.push(`*Vinculados:*`);
      vinculos.slice(0, 35).forEach((v) => {
        const tag = v.origem === "auto" ? "🤖" : "✋";
        linhas.push(
          `${tag} *${limparNickWa(v.bot_nick || v.wa_id)}* → *${limparNickWa(v.steam_name || v.steamid64)}*`,
        );
      });
      if (vinculos.length > 35) {
        linhas.push(`_...e mais ${vinculos.length - 35} vinculados._`);
      }
      linhas.push("");
    }

    linhas.push(
      `📌 *Comandos:*`,
      `• *!autovincular* — vincula automaticamente os nicks parecidos`,
      `• *!vincular nick_bot = nick_site* — vincula manualmente`,
      `• *!desvincular nick_bot* — remove vínculo`,
      `• *!vinculos pendentes* — lista quem falta vincular no bot`,
      `• *!vinculos site* — lista players livres no site`,
    );

    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !vinculos:", err.message);
    await msg.reply(`❌ Erro ao listar vínculos: ${err.message}`);
  }
}

async function autoVincularCmd({ msg }) {
  try {
    const res = await panel.executarAutoVinculo();

    const linhas = [`🤖 *AUTO-VÍNCULO CONCLUÍDO*`, ""];

    if (res.novosVinculos.length > 0) {
      linhas.push(`✅ *Novos vínculos salvos (${res.novosVinculos.length}):*`);
      for (const v of res.novosVinculos) {
        linhas.push(
          `• *${limparNickWa(v.bot_nick)}* → *${limparNickWa(v.steam_name)}*`,
        );
      }
      linhas.push("");
    } else {
      linhas.push(`ℹ️ Nenhum novo match automático sem ambiguidade encontrado.\n`);
    }

    linhas.push(
      `📊 *Resumo:* ${res.totalJaVinculados + res.novosVinculos.length} vinculados ao todo | ${res.pendentes.length} pendentes no bot.`,
    );

    if (res.pendentes.length > 0) {
      linhas.push(
        `\nUse *!vinculos pendentes* e *!vinculos site* para vincular o restante na mão com *!vincular nick_bot = nick_site*.`,
      );
    }

    await msg.reply(linhas.join("\n"));
  } catch (err) {
    console.error("❌ Erro no comando !autovincular:", err.message);
    await msg.reply(`❌ Erro ao executar auto-vínculo: ${err.message}`);
  }
}

async function vincularCmd({ msg, parametro }) {
  const args = parseDoisArgumentos(parametro);
  if (args.length < 2) {
    return msg.reply(
      `🔗 *VINCULAR JOGADOR*\n\n` +
        `Use:\n` +
        `• *!vincular nick_bot = nick_site*\n` +
        `• *!vincular 5512999999999 = 76561198...*\n` +
        `• *!vincular son sonZERA*`,
    );
  }

  const botQuery = args[0];
  const siteQuery = args.length === 2 ? args[1] : args.slice(1).join(" ");

  try {
    const [botMatches, stats] = await Promise.all([
      panel.buscarUsuarioBot(botQuery),
      panel.fetchStats(true),
    ]);

    if (botMatches.length === 0) {
      return msg.reply(
        `❌ Não encontrei nenhum usuário no bot para *${botQuery}*.\n` +
          `Dica: use o nick do *!vinculos pendentes* ou o número com DDD (ex: 5512999999999).`,
      );
    }
    if (botMatches.length > 1) {
      const lista = botMatches
        .slice(0, 8)
        .map((u) => `• *${limparNickWa(u.nome)}* (\`${u.id.replace("@c.us", "")}\`)`)
        .join("\n");
      return msg.reply(
        `🤔 Mais de um usuário no bot bate com *${limparNickWa(botQuery)}*:\n${lista}\n\nUse o nick completo ou o número.`,
      );
    }

    let siteMatches = panel.buscarJogadoresNoSite(siteQuery, stats.players || []);
    if (siteMatches.length === 0) {
      // Fallback: busca no histórico de partidas (para jogadores não-VIP) ou aceita SteamID64 direto
      const hist = await panel.buscarSteamIdNoHistorico(siteQuery);
      if (hist) {
        siteMatches = [hist];
      } else if (/^7656119\d{10}$/.test(siteQuery.trim())) {
        siteMatches = [{ steamid64: siteQuery.trim(), name: siteQuery.trim() }];
      }
    }
    if (siteMatches.length === 0) {
      return msg.reply(
        `❌ Não encontrei nenhum jogador no site para *${siteQuery}*.\n` +
          `Use *!vinculos site* para ver os nomes disponíveis ou informe o *SteamID64* direto.`,
      );
    }
    if (siteMatches.length > 1) {
      const qComp = panel.normalizarCompacto(siteQuery);
      const exact = siteMatches.filter(
        (p) => panel.normalizarCompacto(p.name) === qComp,
      );
      if (exact.length !== 1) {
        const lista = siteMatches
          .slice(0, 8)
          .map((p) => `• *${limparNickWa(p.name)}* (\`${p.steamid64}\`)`)
          .join("\n");
        return msg.reply(
          `🤔 Mais de um jogador no site bate com *${limparNickWa(siteQuery)}*:\n${lista}\n\nUse o *SteamID64* ou o nome exato.`,
        );
      }
      siteMatches.splice(0, siteMatches.length, exact[0]);
    }

    const botUser = botMatches[0];
    const sitePlayer = siteMatches[0];

    const donoAnterior = await panel.getVinculoPorSteamId(sitePlayer.steamid64);
    let avisoAnterior = "";
    if (donoAnterior && donoAnterior.wa_id !== botUser.id) {
      await panel.removerVinculo(donoAnterior.wa_id);
      avisoAnterior = `\n⚠️ _(Vínculo anterior de \`${donoAnterior.wa_id}\` com esse SteamID foi substituído.)_`;
    }

    await panel.salvarVinculo(
      botUser.id,
      sitePlayer.steamid64,
      sitePlayer.name,
      "manual",
    );

    await msg.reply(
      `✅ *Vínculo salvo!*\n` +
        `📱 Bot: *${limparNickWa(botUser.nome)}* (\`${botUser.id.replace("@c.us", "")}\`)\n` +
        `🎮 Site: *${limparNickWa(sitePlayer.name)}* (\`${sitePlayer.steamid64}\`)${avisoAnterior}`,
    );
  } catch (err) {
    console.error("❌ Erro no comando !vincular:", err.message);
    await msg.reply(`❌ Erro ao vincular jogador: ${err.message}`);
  }
}

async function desvincularCmd({ msg, parametro }) {
  if (!parametro || !parametro.trim()) {
    return msg.reply(
      "⚠️ Informe o nick do bot ou número. Ex: *!desvincular son*",
    );
  }

  try {
    const botMatches = await panel.buscarUsuarioBot(parametro.trim());
    if (botMatches.length === 0) {
      return msg.reply(
        `❌ Usuário *${limparNickWa(parametro.trim())}* não encontrado.`,
      );
    }
    if (botMatches.length > 1) {
      const lista = botMatches
        .slice(0, 8)
        .map((u) => `• *${limparNickWa(u.nome)}* (\`${u.id.replace("@c.us", "")}\`)`)
        .join("\n");
      return msg.reply(
        `🤔 Mais de um usuário encontrado:\n${lista}\n\nInforme o nick completo ou número.`,
      );
    }

    const alvo = botMatches[0];
    const removido = await panel.removerVinculo(alvo.id);
    if (!removido) {
      return msg.reply(`ℹ️ *${limparNickWa(alvo.nome)}* não tinha vínculo salvo.`);
    }

    await msg.reply(
      `🗑️ Vínculo de *${limparNickWa(alvo.nome)}* removido com sucesso.`,
    );
  } catch (err) {
    console.error("❌ Erro no comando !desvincular:", err.message);
    await msg.reply(`❌ Erro ao desvincular: ${err.message}`);
  }
}

async function posJogoCmd({ msg, parametro, isOwner }) {
  if (isOwner === false) return;

  const arg = String(parametro || "").trim().toLowerCase();
  if (!arg) {
    const ativo = await panel.isPosJogoAtivo();
    const ultimo = await panel.getUltimoMatchAnunciado();
    return msg.reply(
      `🏁 *RESUMO AUTOMÁTICO PÓS-JOGO (ALIADOS)*\n\n` +
        `Status: ${ativo ? "🟢 *ATIVADO*" : "🔴 *DESATIVADO*"}\n` +
        `Última partida monitorada: \`${ultimo || "aguardando inicialização"}\`\n\n` +
        `Use *!posjogo on* ou *!posjogo off* para alternar.`,
    );
  }

  if (["on", "ativar", "ligar", "sim", "1", "true"].includes(arg)) {
    await panel.setPosJogoAtivo(true);
    return msg.reply(
      "🟢 *Resumo automático pós-jogo ATIVADO!*\nAssim que uma partida terminar no MatchZy, o card PNG será enviado no grupo do Aliados.",
    );
  }

  if (["off", "desativar", "desligar", "nao", "não", "0", "false"].includes(arg)) {
    await panel.setPosJogoAtivo(false);
    return msg.reply(
      "🔴 *Resumo automático pós-jogo DESATIVADO.*\nOs comandos manuais (*!ultimojogo* e *!partida*) continuam funcionando normalmente.",
    );
  }

  return msg.reply("⚠️ Use *!posjogo on* ou *!posjogo off*.");
}

async function comunicadoCmd({ msg, parametro, isOwner, client }) {
  if (isOwner === false) return;

  const raw = String(parametro || "").trim();
  if (!raw) {
    return msg.reply(
      `📢 *ENVIAR COMUNICADO NO GRUPO DO ALIADOS*\n\n` +
        `Use:\n` +
        `• *!comunicado <mensagem>* — envia o texto direto no grupo\n` +
        `• *!comunicado todos <mensagem>* — envia marcando a galera (@todos)\n\n` +
        `_Você pode usar quebras de linha, emojis e *negrito* normalmente._`,
    );
  }

  let marcarGeral = false;
  let texto = raw;

  const matchTodos = raw.match(/^@?todos(?:\s+([\s\S]+))?$/i);
  if (matchTodos) {
    marcarGeral = true;
    texto = (matchTodos[1] || "").trim();
  }

  if (!texto) {
    return msg.reply("⚠️ Informe a mensagem do comunicado após *todos*.");
  }

  const groupId = await panel.getGrupoAliadosId();
  if (!groupId) {
    return msg.reply(
      "⚠️ Grupo do Aliados não configurado. Use *!setaliados <#grupo>* primeiro.",
    );
  }

  try {
    if (marcarGeral) {
      let chatAlvo = null;
      try {
        chatAlvo = await client.getChatById(groupId);
      } catch (e) {}

      if (chatAlvo && typeof chatAlvo.sendMessage === "function") {
        await marcarTodos(chatAlvo, texto);
      } else {
        await client.sendMessage(groupId, texto);
      }
      return msg.reply(
        `✅ *Comunicado enviado no grupo do Aliados* (marcando @todos)!`,
      );
    }

    await client.sendMessage(groupId, texto);
    return msg.reply(`✅ *Comunicado enviado no grupo do Aliados!*`);
  } catch (err) {
    console.error("❌ Erro ao enviar comunicado:", err.message);
    return msg.reply(`❌ Erro ao enviar comunicado: ${err.message}`);
  }
}

async function boletimCmd({ msg, parametro, isOwner, client }) {
  if (isOwner === false) return;

  const arg = String(parametro || "").trim().toLowerCase();
  if (!arg) {
    const ativo = await panel.isBoletimSemanalAtivo();
    return msg.reply(
      `📰 *BOLETIM SEMANAL (GRUPO ALIADOS)*\n\n` +
        `Status automático: ${ativo ? "🟢 *ATIVADO*" : "🔴 *DESATIVADO*"}\n` +
        `Agendamento: *Todo domingo às 20h00*\n\n` +
        `Comandos:\n` +
        `• *!boletim testar* — gera uma prévia só aqui na DM\n` +
        `• *!boletim enviar* — envia o boletim agora no grupo do Aliados\n` +
        `• *!boletim on* / *!boletim off* — liga/desliga o envio automático de domingo`,
    );
  }

  if (["on", "ativar", "ligar", "sim", "1"].includes(arg)) {
    await panel.setBoletimSemanalAtivo(true);
    return msg.reply(
      "🟢 *Boletim semanal ATIVADO!* Será enviado todo domingo às 20h00 no grupo do Aliados.",
    );
  }

  if (["off", "desativar", "desligar", "nao", "não", "0"].includes(arg)) {
    await panel.setBoletimSemanalAtivo(false);
    return msg.reply("🔴 *Boletim semanal automático DESATIVADO.*");
  }

  if (["testar", "teste", "preview", "ver", "enviar", "agora"].includes(arg)) {
    try {
      const res = await panel.gerarBoletimSemanal(7);
      if (!res.ok) {
        return msg.reply(
          "ℹ️ Nenhuma partida registrada nos últimos 7 dias para gerar o boletim.",
        );
      }

      if (["enviar", "agora"].includes(arg)) {
        const groupId = await panel.getGrupoAliadosId();
        if (!groupId) {
          return msg.reply("⚠️ Grupo do Aliados não configurado.");
        }
        await client.sendMessage(groupId, res.texto);
        return msg.reply(
          `✅ *Boletim semanal enviado no grupo do Aliados* (${res.partidasCount} partidas analisadas)!`,
        );
      }

      return msg.reply(
        `👀 *PRÉVIA DO BOLETIM SEMANAL (só aqui na DM):*\n\n${res.texto}`,
      );
    } catch (err) {
      return msg.reply(`❌ Erro ao gerar boletim: ${err.message}`);
    }
  }

  return msg.reply(
    "⚠️ Use *!boletim*, *!boletim testar*, *!boletim enviar*, *!boletim on* ou *!boletim off*.",
  );
}

async function syncPatentesCmd({ msg, parametro, isOwner, client }) {
  if (isOwner === false) return;

  const arg = String(parametro || "").trim().toLowerCase();

  if (["on", "ativar", "ligar"].includes(arg)) {
    await externalRankService.setSyncPatentesAutoAtivo(true);
    return msg.reply(
      "🟢 *Sync semanal automático de patentes ATIVADO!* (Todo domingo às 19h50 no grupo do Aliados.)",
    );
  }

  if (["off", "desativar", "desligar"].includes(arg)) {
    await externalRankService.setSyncPatentesAutoAtivo(false);
    return msg.reply("🔴 *Sync semanal automático de patentes DESATIVADO.*");
  }

  if (arg === "status") {
    const ativo = await externalRankService.isSyncPatentesAutoAtivo();
    return msg.reply(
      `🔄 *SYNC SEMANAL DE PATENTES*\n\n` +
        `Status automático: ${ativo ? "🟢 *ATIVADO*" : "🔴 *DESATIVADO*"}\n` +
        `Agendamento: *Todo domingo às 19h50*\n\n` +
        `Comandos: *!syncpatentes* (roda e avisa no grupo), *!syncpatentes testar* (só na DM), *!syncpatentes on|off*`,
    );
  }

  try {
    const links = await panel.listarVinculos();
    if (links.length === 0) {
      return msg.reply("⚠️ Nenhum jogador vinculado para sincronizar.");
    }

    await msg.reply(
      `⏳ Sincronizando patentes (FACEIT + Premier) de *${links.length}* jogadores...`,
    );

    const rel = await externalRankService.sincronizarTodasPatentesVinculadas(
      links,
    );
    const texto = externalRankService.formatarMensagemSyncPatentes(rel);

    if (["testar", "teste", "silencioso", "dm"].includes(arg)) {
      return msg.reply(`👀 *SYNC CONCLUÍDO (só na DM):*\n\n${texto}`);
    }

    const groupId = await panel.getGrupoAliadosId();
    if (groupId && client?.sendMessage) {
      await client.sendMessage(groupId, texto);
      return msg.reply(
        `✅ *Patentes sincronizadas e aviso enviado no grupo do Aliados!*\n(${rel.comFaceit} FACEIT • ${rel.comPremier} Premier)`,
      );
    }

    return msg.reply(texto);
  } catch (err) {
    console.error("❌ Erro no comando !syncpatentes:", err.message);
    return msg.reply(`❌ Erro ao sincronizar patentes: ${err.message}`);
  }
}

async function superAdminHelp({ msg }) {
  const texto = [
    "🔗 *COMANDOS DE VÍNCULO (ALIADOS)*",
    "",
    "*!vinculos [pendentes|site]* — lista vínculos e pendentes",
    "*!autovincular* — vincula automaticamente os nicks parecidos",
    "*!vincular nick_bot = nick_site* — vincula manualmente (aceita número e SteamID64)",
    "*!desvincular nick_bot* — remove vínculo de um jogador",
  ].join("\n");

  await msg.reply(texto);
}

module.exports = {
  perfil,
  x1,
  ranking,
  zoeira,
  server,
  ultimoJogo,
  partida,
  mapas,
  carrasco,
  parceiro,
  times,
  presencial,
  gcCmd,
  faceitCmd,
  mmCmd,
  patentesCmd,
  setPatenteCmd,
  setAliadosGrupo,
  listarVinculosCmd,
  autoVincularCmd,
  vincularCmd,
  desvincularCmd,
  posJogoCmd,
  comunicadoCmd,
  boletimCmd,
  syncPatentesCmd,
  superAdminHelp,
  // Helpers exportados para testes
  parseArgsX1,
  parseDoisArgumentos,
};
