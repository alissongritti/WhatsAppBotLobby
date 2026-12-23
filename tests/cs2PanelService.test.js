const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const sqlite3 = require("sqlite3");
const { open } = require("sqlite");
const axios = require("axios");

const workspaceRoot = path.resolve(__dirname, "..");

const ALIADOS_GROUP_ID = "5511000000000-1000000000@g.us";
const OUTRO_GROUP_ID = "120363000000000001@g.us";

const MOCK_STATS = {
  ok: true,
  summary: { valid_matches: 10, total_players: 5, total_rounds: 200 },
  players: [
    {
      steamid64: "76561198000000001",
      name: "Comar - Re <3",
      rank: 1,
      elo: 1185,
      level: 5,
      level_label: "Level 5",
      level_next_elo: 1201,
      rating: 1.32,
      matches: 4,
      wins: 3,
      losses: 1,
      winrate: 75.0,
      kills: 84,
      deaths: 58,
      assists: 20,
      kd: 1.45,
      adr: 86.2,
      hs_pct: 41.0,
      head_shot_kills: 34,
      mvp_count: 2,
      clutches_won: 2,
      win_streak: 3,
      on_fire: true,
      trophies_count: 1,
      utility_damage_per_match: 70.0,
      enemies_flashed_per_match: 12.0,
      utility_score_per_match: 166.0,
      form: ["W", "W", "W", "L"],
      maps: [{ map: "de_mirage", matches: 2, wins: 2, winrate: 100.0, kd: 1.8 }],
    },
    {
      steamid64: "76561198000000002",
      name: "Hideki",
      rank: 2,
      elo: 1120,
      level: 5,
      level_label: "Level 5",
      level_next_elo: 1201,
      rating: 1.05,
      matches: 3,
      wins: 2,
      losses: 1,
      winrate: 66.7,
      kills: 54,
      deaths: 50,
      assists: 12,
      kd: 1.08,
      adr: 74.0,
      hs_pct: 52.0,
      head_shot_kills: 28,
      mvp_count: 1,
      clutches_won: 1,
      win_streak: 1,
      on_fire: false,
      trophies_count: 0,
      utility_damage_per_match: 45.0,
      enemies_flashed_per_match: 8.0,
      utility_score_per_match: 109.0,
      form: ["W", "L", "W"],
      maps: [{ map: "de_inferno", matches: 2, wins: 2, winrate: 100.0, kd: 1.2 }],
    },
    {
      steamid64: "76561198000000003",
      name: "sonZERA",
      rank: 3,
      elo: 1030,
      level: 4,
      level_label: "Level 4",
      level_next_elo: 1051,
      rating: 0.88,
      matches: 3,
      wins: 0,
      losses: 3,
      winrate: 0.0,
      kills: 35,
      deaths: 60,
      assists: 8,
      kd: 0.58,
      adr: 61.5,
      hs_pct: 25.0,
      head_shot_kills: 9,
      mvp_count: 0,
      clutches_won: 0,
      win_streak: 0,
      on_fire: false,
      trophies_count: 0,
      utility_damage_per_match: 15.0,
      enemies_flashed_per_match: 2.0,
      utility_score_per_match: 31.0,
      form: ["L", "L", "L"],
      maps: [],
    },
    {
      steamid64: "76561198000000004",
      name: "h1gh",
      rank: 4,
      elo: 1100,
      level: 5,
      level_label: "Level 5",
      level_next_elo: 1201,
      rating: 0.0,
      matches: 0,
      wins: 0,
      losses: 0,
      winrate: 0.0,
      kills: 0,
      deaths: 0,
      assists: 0,
      kd: 0.0,
      adr: 0.0,
      hs_pct: 0.0,
      head_shot_kills: 0,
      mvp_count: 0,
      clutches_won: 0,
      win_streak: 0,
      on_fire: false,
      trophies_count: 0,
      utility_damage_per_match: 0,
      enemies_flashed_per_match: 0,
      utility_score_per_match: 0,
      form: [],
      maps: [],
    },
    {
      steamid64: "76561198000000005",
      name: "RLK",
      rank: 5,
      elo: 1100,
      level: 5,
      level_label: "Level 5",
      level_next_elo: 1201,
      rating: 0.0,
      matches: 0,
      wins: 0,
      losses: 0,
      winrate: 0.0,
      kills: 0,
      deaths: 0,
      assists: 0,
      kd: 0.0,
      adr: 0.0,
      hs_pct: 0.0,
      head_shot_kills: 0,
      mvp_count: 0,
      clutches_won: 0,
      win_streak: 0,
      on_fire: false,
      trophies_count: 0,
      utility_damage_per_match: 0,
      enemies_flashed_per_match: 0,
      utility_score_per_match: 0,
      form: [],
      maps: [],
    },
  ],
  zoeira: {
    min_matches_used: 3,
    best: [
      {
        id: "best_hs",
        icon: "🎯",
        title: "Só no Coco (Aimbot?)",
        winner: {
          steamid64: "76561198000000002",
          name: "Hideki",
          value: "52% HS",
        },
      },
    ],
    worst: [
      {
        id: "worst_aim",
        icon: "🙈",
        title: "Stormtrooper",
        winner: {
          steamid64: "76561198000000003",
          name: "sonZERA",
          value: "9.2% precisão",
        },
      },
    ],
  },
  iem_editions: [
    {
      tournament_id: 1,
      event: "IEM SAINT WHITE",
      title: "5º Presencial 2026",
      year: 2026,
      team_name: "Campeões 2026",
      winners: [
        { name: "Hideki", steamid64: "76561198000000002" },
        { name: "Rlk", steamid64: null },
      ],
    },
    {
      tournament_id: 2,
      event: "IEM SAINT WHITE",
      title: "4º Presencial 2025",
      year: 2025,
      team_name: "Campeões 2025",
      winners: [
        { name: "son", steamid64: "76561198000000003" },
        { name: "Rlk", steamid64: null },
      ],
    },
  ],
};

const MOCK_PLAYER_DETAILS = {
  "76561198000000001": {
    ...MOCK_STATS.players[0],
    recent_matches: [
      {
        matchid: 50,
        mapnumber: 0,
        date: new Date().toISOString().replace("T", " ").slice(0, 19),
        team: "team_A",
        won: true,
        elo_delta: 30,
      },
      {
        matchid: 51,
        mapnumber: 0,
        date: new Date().toISOString().replace("T", " ").slice(0, 19),
        team: "team_A",
        won: true,
        elo_delta: 25,
      },
    ],
  },
  "76561198000000002": {
    ...MOCK_STATS.players[1],
    recent_matches: [
      {
        matchid: 50,
        mapnumber: 0,
        date: new Date().toISOString().replace("T", " ").slice(0, 19),
        team: "team_B",
        won: false,
        elo_delta: -20,
      },
      {
        matchid: 51,
        mapnumber: 0,
        date: new Date().toISOString().replace("T", " ").slice(0, 19),
        team: "team_A",
        won: true,
        elo_delta: 25,
      },
    ],
  },
  "76561198000000003": {
    ...MOCK_STATS.players[2],
    recent_matches: [
      {
        matchid: 50,
        mapnumber: 0,
        date: new Date().toISOString().replace("T", " ").slice(0, 19),
        team: "team_B",
        won: false,
        elo_delta: -25,
      },
    ],
  },
};

const MOCK_STATUS = {
  status: "online",
  name: "ALIADOS GAMING",
  map: "de_mirage",
  players_count: 2,
  max_players: 16,
  players: [{ name: "Comar - Re <3" }, { name: "Hideki" }],
  connect_cmd: "connect aliadosgaming.duckdns.org:27015; password teste",
  gotv_enabled: true,
  gotv_connect_cmd: "connect aliadosgaming.duckdns.org:27020",
};

const MOCK_MATCHES = [
  {
    matchid: 51,
    mapnumber: 0,
    start_time: "2026-12-03 21:00:00",
    end_time: "2026-12-03 21:40:00",
    map: "de_mirage",
    team1_name: "team_Comar",
    team1_score: 13,
    team2_name: "team_son",
    team2_score: 7,
    winner: "team_Comar",
    rounds: 20,
    mvp: { name: "Comar - Re <3", rating: 1.85 },
    demo: { filename: "demo51.dem", size_mb: 120.5, url: "/api/demos/demo51.dem" },
  },
  {
    matchid: 50,
    mapnumber: 0,
    start_time: "2026-12-02 21:00:00",
    end_time: "2026-12-02 21:45:00",
    map: "de_inferno",
    team1_name: "team_Comar",
    team1_score: 13,
    team2_name: "team_Hideki",
    team2_score: 10,
    winner: "team_Comar",
    rounds: 23,
    mvp: { name: "Comar - Re <3", rating: 1.6 },
    demo: null,
  },
];

const MOCK_MATCH_DETAILS = {
  "51:0": {
    ...MOCK_MATCHES[0],
    scoreboard: [
      {
        steamid64: "76561198000000001",
        name: "Comar - Re <3",
        team: "team_Comar",
        won: true,
        is_mvp: true,
        kills: 24,
        deaths: 10,
        assists: 5,
        adr: 112.4,
        rating: 1.85,
        elo_delta: 30,
      },
      {
        steamid64: "76561198000000002",
        name: "Hideki",
        team: "team_Comar",
        won: true,
        is_mvp: false,
        kills: 18,
        deaths: 12,
        assists: 4,
        adr: 82.1,
        rating: 1.25,
        elo_delta: 22,
      },
      {
        steamid64: "76561198000000003",
        name: "sonZERA",
        team: "team_son",
        won: false,
        is_mvp: false,
        kills: 10,
        deaths: 18,
        assists: 2,
        adr: 55.0,
        rating: 0.68,
        elo_delta: -25,
      },
    ],
  },
  "50:0": {
    ...MOCK_MATCHES[1],
    scoreboard: [
      {
        steamid64: "76561198000000001",
        name: "Comar - Re <3",
        team: "team_Comar",
        won: true,
        is_mvp: true,
        kills: 21,
        deaths: 14,
        assists: 3,
        adr: 96.0,
        rating: 1.6,
        elo_delta: 25,
      },
      {
        steamid64: "76561198000000002",
        name: "Hideki",
        team: "team_Hideki",
        won: false,
        is_mvp: false,
        kills: 16,
        deaths: 17,
        assists: 4,
        adr: 75.0,
        rating: 0.95,
        elo_delta: -18,
      },
      {
        steamid64: "76561198000000003",
        name: "sonZERA",
        team: "team_Hideki",
        won: false,
        is_mvp: false,
        kills: 11,
        deaths: 19,
        assists: 3,
        adr: 58.0,
        rating: 0.7,
        elo_delta: -22,
      },
    ],
  },
};

describe("Integração Aliados CS2 Panel ↔ Bot WhatsApp", () => {
  let db;
  let cs2PanelService;
  let aliadosCmd;
  let miscCmd;
  let originalAxiosGet;
  let originalEnvGroup;
  let originalAutoPost;

  before(async () => {
    originalEnvGroup = process.env.GRUPO_ALIADOS_ID;
    originalAutoPost = process.env.ALIADOS_AUTO_POST;
    process.env.GRUPO_ALIADOS_ID = ALIADOS_GROUP_ID;
    delete process.env.ALIADOS_AUTO_POST;

    db = await open({ filename: ":memory:", driver: sqlite3.Database });
    await db.exec(`
      CREATE TABLE nicks (id TEXT PRIMARY KEY, nome TEXT NOT NULL);
      CREATE TABLE estatisticas (id TEXT PRIMARY KEY, partidas_jogadas INTEGER DEFAULT 0, arregadas INTEGER DEFAULT 0);
      CREATE TABLE jogadores_silenciados (id TEXT PRIMARY KEY);
      CREATE TABLE grupos (id_grupo TEXT PRIMARY KEY, link_discord TEXT, autorizado INTEGER DEFAULT 0);
      CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      CREATE TABLE grupos_autorizados (id_grupo TEXT PRIMARY KEY, criado_em DATETIME DEFAULT (datetime('now', 'localtime')));
      CREATE TABLE partidas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id TEXT NOT NULL,
        criador_id TEXT NOT NULL,
        titulo TEXT NOT NULL,
        horario TEXT,
        tipo TEXT NOT NULL,
        max_players INTEGER NOT NULL,
        status TEXT DEFAULT 'ABERTA',
        data_criacao DATETIME DEFAULT (datetime('now', 'localtime')),
        numero_lobby INTEGER,
        cancelada_em DATETIME,
        alarme_disparado INTEGER DEFAULT 0,
        data_partida TEXT
      );
      CREATE TABLE jogadores_partida (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        partida_id INTEGER NOT NULL,
        jogador_id TEXT NOT NULL,
        papel TEXT DEFAULT 'TITULAR',
        is_complete INTEGER DEFAULT 0,
        nick_complete TEXT
      );
      CREATE TABLE player_links (
        wa_id TEXT PRIMARY KEY,
        steamid64 TEXT NOT NULL,
        steam_name TEXT,
        origem TEXT DEFAULT 'manual',
        atualizado_em DATETIME DEFAULT (datetime('now', 'localtime'))
      );
      CREATE TABLE player_ranks (
        wa_id TEXT PRIMARY KEY,
        steamid64 TEXT,
        gc_level INTEGER,
        faceit_level INTEGER,
        faceit_elo INTEGER,
        faceit_nick TEXT,
        faceit_auto INTEGER DEFAULT 0,
        mm_rating INTEGER,
        mm_auto INTEGER DEFAULT 0,
        travado INTEGER DEFAULT 0,
        faceit_sync_em INTEGER,
        atualizado_em DATETIME DEFAULT (datetime('now', 'localtime'))
      );
    `);

    await db.run("INSERT INTO nicks (id, nome) VALUES (?, ?)", [
      "5512999990001@c.us",
      "comar",
    ]);
    await db.run("INSERT INTO nicks (id, nome) VALUES (?, ?)", [
      "5512999990002@c.us",
      "Hideki",
    ]);
    await db.run("INSERT INTO nicks (id, nome) VALUES (?, ?)", [
      "5512999990003@c.us",
      "son",
    ]);
    await db.run("INSERT INTO nicks (id, nome) VALUES (?, ?)", [
      "5512999990004@c.us",
      "high",
    ]);
    await db.run("INSERT INTO nicks (id, nome) VALUES (?, ?)", [
      "5512999990005@c.us",
      "RLK 🦔",
    ]);
    await db.run("INSERT INTO nicks (id, nome) VALUES (?, ?)", [
      "5512999990006@c.us",
      "tadalafilo 20mg",
    ]);

    const dbModulePath = require.resolve(
      path.join(workspaceRoot, "src/database.js"),
    );
    require.cache[dbModulePath] = {
      id: dbModulePath,
      filename: dbModulePath,
      loaded: true,
      exports: { iniciarBanco: async () => db, getDb: () => db },
    };

    originalAxiosGet = axios.get;
    axios.get = async (url) => {
      if (url.endsWith("/api/stats")) return { data: MOCK_STATS };
      if (url.endsWith("/api/status")) return { data: MOCK_STATUS };
      if (url.endsWith("/api/matches")) return { data: { ok: true, matches: MOCK_MATCHES } };
      if (url.includes("/api/match/")) {
        const [mid, mnum] = url.split("/api/match/")[1].split("/");
        return { data: { ok: true, match: MOCK_MATCH_DETAILS[`${mid}:${mnum}`] } };
      }
      if (url.includes("/api/h2h?")) {
        return {
          data: {
            ok: true,
            matches_against: 1,
            p1_wins_against: 1,
            p2_wins_against: 0,
            matches_together: 1,
            wins_together: 1,
            winrate_together: 100.0,
            duels: {
              p1_kills: 9,
              p2_kills: 7,
              p1_hs: 4,
              p2_hs: 3,
              total: 16,
              demos_with_duels: 2,
              total_demos_indexed: 10,
            },
          },
        };
      }
      if (url.includes("/api/player/")) {
        const sid = url.split("/api/player/")[1];
        return { data: { ok: true, player: MOCK_PLAYER_DETAILS[sid] } };
      }
      if (url.startsWith("https://open.faceit.com/data/v4/players")) {
        return {
          data: {
            nickname: "__Comar__",
            games: { cs2: { skill_level: 10, faceit_elo: 2419 } },
          },
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    delete require.cache[
      require.resolve(path.join(workspaceRoot, "src/services/cs2PanelService.js"))
    ];
    delete require.cache[
      require.resolve(path.join(workspaceRoot, "src/commands/aliadosCmd.js"))
    ];
    delete require.cache[
      require.resolve(path.join(workspaceRoot, "src/commands/misc.js"))
    ];

    cs2PanelService = require(
      path.join(workspaceRoot, "src/services/cs2PanelService.js"),
    );
    aliadosCmd = require(
      path.join(workspaceRoot, "src/commands/aliadosCmd.js"),
    );
    miscCmd = require(path.join(workspaceRoot, "src/commands/misc.js"));
  });

  after(async () => {
    axios.get = originalAxiosGet;
    if (originalEnvGroup === undefined) delete process.env.GRUPO_ALIADOS_ID;
    else process.env.GRUPO_ALIADOS_ID = originalEnvGroup;
    if (originalAutoPost === undefined) delete process.env.ALIADOS_AUTO_POST;
    else process.env.ALIADOS_AUTO_POST = originalAutoPost;
    await db.close();
  });

  beforeEach(async () => {
    cs2PanelService.limparCacheStats();
    cs2PanelService.limparCacheReacoes();
    await db.run("DELETE FROM player_links");
    await db.run("DELETE FROM config");
  });

  it("isola totalmente comandos extras e !comandos apenas para o grupo do Aliados", async () => {
    const repliesOutro = [];
    const sentOutro = [];
    const msgOutro = { reply: async (t) => repliesOutro.push(t) };
    const chatOutro = { sendMessage: async (t) => sentOutro.push(t) };

    await aliadosCmd.perfil({
      msg: msgOutro,
      parametro: "comar",
      senderId: "5512999990001@c.us",
      mentionedIds: [],
      groupId: OUTRO_GROUP_ID,
    });
    await aliadosCmd.x1({
      msg: msgOutro,
      parametro: "comar hideki",
      senderId: "5512999990001@c.us",
      mentionedIds: [],
      groupId: OUTRO_GROUP_ID,
    });
    await aliadosCmd.ranking({ msg: msgOutro, parametro: "", groupId: OUTRO_GROUP_ID });
    await aliadosCmd.zoeira({ msg: msgOutro, groupId: OUTRO_GROUP_ID });
    await aliadosCmd.server({ msg: msgOutro, groupId: OUTRO_GROUP_ID });
    await aliadosCmd.ultimoJogo({ msg: msgOutro, groupId: OUTRO_GROUP_ID });
    await aliadosCmd.partida({ msg: msgOutro, parametro: "51", groupId: OUTRO_GROUP_ID });
    await aliadosCmd.mapas({ msg: msgOutro, parametro: "comar", senderId: "5512999990001@c.us", mentionedIds: [], groupId: OUTRO_GROUP_ID });
    await aliadosCmd.carrasco({ msg: msgOutro, parametro: "comar", senderId: "5512999990001@c.us", mentionedIds: [], groupId: OUTRO_GROUP_ID });
    await aliadosCmd.parceiro({ msg: msgOutro, parametro: "comar", senderId: "5512999990001@c.us", mentionedIds: [], groupId: OUTRO_GROUP_ID });

    assert.equal(repliesOutro.length, 0);

    await miscCmd.comandos({ chat: chatOutro, groupId: OUTRO_GROUP_ID });
    assert.equal(sentOutro.length, 1);
    assert.ok(!sentOutro[0].includes("!perfil"));
    assert.ok(!sentOutro[0].includes("!x1"));

    const sentAliados = [];
    await miscCmd.comandos({
      chat: { sendMessage: async (t) => sentAliados.push(t) },
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(sentAliados[0].includes("!perfil"));
    assert.ok(sentAliados[0].includes("!x1"));
    assert.ok(sentAliados[0].includes("!zoeira"));
  });

  it("faz auto-vínculo inteligente por aproximação e deixa nicks sem match pendentes", async () => {
    const res = await cs2PanelService.executarAutoVinculo();
    const mapa = Object.fromEntries(
      res.novosVinculos.map((v) => [v.bot_nick, v.steam_name]),
    );

    assert.equal(mapa["comar"], "Comar - Re <3");
    assert.equal(mapa["Hideki"], "Hideki");
    assert.equal(mapa["son"], "sonZERA");
    assert.equal(mapa["high"], "h1gh");
    assert.equal(mapa["RLK 🦔"], "RLK");
    assert.equal(res.pendentes.length, 1);
    assert.equal(res.pendentes[0].nome, "tadalafilo 20mg");
  });

  it("permite vincular e desvincular manualmente na DM", async () => {
    const replies = [];
    const msg = { reply: async (t) => replies.push(t) };

    await aliadosCmd.vincularCmd({
      msg,
      parametro: "tadalafilo = Hideki",
    });
    assert.ok(replies[0].includes("Vínculo salvo"));

    const link = await cs2PanelService.getVinculoPorWaId("5512999990006@c.us");
    assert.equal(link.steamid64, "76561198000000002");

    await aliadosCmd.desvincularCmd({ msg, parametro: "tadalafilo" });
    assert.ok(replies[1].includes("removido"));
    const linkAfter = await cs2PanelService.getVinculoPorWaId(
      "5512999990006@c.us",
    );
    assert.equal(linkAfter, undefined);

    // Testa filtros de !vinculos (pendentes, [pendentes], sites, site)
    await aliadosCmd.listarVinculosCmd({ msg, parametro: "pendentes" });
    assert.ok(replies[2].includes("PENDENTES DE VÍNCULO NO ALIADOS"));
    assert.ok(replies[2].includes("tadalafilo 20mg"));

    await aliadosCmd.listarVinculosCmd({ msg, parametro: "[pendentes]" });
    assert.ok(replies[3].includes("PENDENTES DE VÍNCULO NO ALIADOS"));

    await aliadosCmd.listarVinculosCmd({ msg, parametro: "sites" });
    assert.ok(replies[4].includes("PLAYERS DO SITE SEM VÍNCULO"));
    assert.ok(replies[4].includes("Comar - Re <3"));
  });

  it("executa !perfil, !x1 (com H2H), !ranking, !zoeira e !server no grupo do Aliados", async () => {
    const replies = [];
    const msg = { reply: async (t) => replies.push(t) };

    await aliadosCmd.perfil({
      msg,
      parametro: "",
      senderId: "5512999990001@c.us",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(replies[0].includes("Comar - Re <3"));
    assert.ok(replies[0].includes("1185 ELO"));
    assert.ok(replies[0].includes("ON FIRE"));

    await aliadosCmd.x1({
      msg,
      parametro: "comar hideki",
      senderId: "5512999990001@c.us",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(replies[1].includes("DUELO X1"));
    assert.ok(
      replies[1].includes(
        "Trocação (1v1 • 16 kills): *Comar - Re <3* 9 × 7 *Hideki* _(HS: 4×3)_",
      ),
    );
    assert.ok(replies[1].includes("Juntos (1 jogos): 1V/0D (*100%* WR)"));

    await aliadosCmd.ranking({ msg, parametro: "hs", groupId: ALIADOS_GROUP_ID });
    assert.ok(replies[2].includes("Headshot %"));
    assert.ok(replies[2].includes("🥇 *Hideki*"));

    await aliadosCmd.zoeira({ msg, groupId: ALIADOS_GROUP_ID });
    assert.ok(replies[3].includes("Só no Coco"));
    assert.ok(replies[3].includes("Stormtrooper"));

    await aliadosCmd.server({ msg, groupId: ALIADOS_GROUP_ID });
    assert.ok(replies[4].includes("ONLINE"));
    assert.ok(replies[4].includes("de_mirage"));
    assert.ok(replies[4].includes("connect aliadosgaming.duckdns.org:27015"));
  });

  it("executa !ultimojogo, !partida, !mapas, !carrasco e !parceiro no grupo do Aliados", async () => {
    const replies = [];
    const msg = { reply: async (t) => replies.push(t) };

    await aliadosCmd.ultimoJogo({ msg, groupId: ALIADOS_GROUP_ID });
    assert.ok(replies[0].includes("PARTIDA #51"));
    assert.ok(replies[0].includes("MIRAGE"));
    assert.ok(replies[0].includes("demo51.dem"));
    assert.ok(replies[0].includes("!partida <ID>"));

    await aliadosCmd.partida({ msg, parametro: "", groupId: ALIADOS_GROUP_ID });
    assert.ok(replies[1].includes("ÚLTIMAS PARTIDAS"));
    assert.ok(replies[1].includes("#51"));
    assert.ok(replies[1].includes("#50"));

    await aliadosCmd.partida({ msg, parametro: "50", groupId: ALIADOS_GROUP_ID });
    assert.ok(replies[2].includes("PARTIDA #50"));
    assert.ok(replies[2].includes("INFERNO"));

    await aliadosCmd.mapas({
      msg,
      parametro: "server",
      senderId: "5512999990001@c.us",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(replies[3].includes("MAPAS MAIS JOGADOS"));
    assert.ok(replies[3].includes("MIRAGE"));

    await aliadosCmd.mapas({
      msg,
      parametro: "comar",
      senderId: "5512999990001@c.us",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(replies[4].includes("MAPAS DE Comar - Re <3"));
    assert.ok(replies[4].includes("MIRAGE"));

    await aliadosCmd.carrasco({
      msg,
      parametro: "son",
      senderId: "5512999990003@c.us",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(replies[5].includes("CARRASCOS & FREGUESES"));
    assert.ok(replies[5].includes("Comar - Re <3"));
    assert.ok(replies[5].includes("0V / 2D"));

    await aliadosCmd.parceiro({
      msg,
      parametro: "hideki",
      senderId: "5512999990002@c.us",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(replies[6].includes("PARCEIROS & ZICAS"));
    assert.ok(replies[6].includes("Comar - Re <3"));
    assert.ok(replies[6].includes("sonZERA"));
  });

  it("gera HTML do card de perfil e balanceia times com !times", async () => {
    const profileCardService = require(
      path.join(workspaceRoot, "src/services/profileCardService.js"),
    );

    const html = profileCardService.buildProfileCardHtml({
      player: MOCK_STATS.players[0],
      statsData: MOCK_STATS,
      semanal: { jogos: 2, vitorias: 2, derrotas: 0, eloDelta: 55 },
      avatarDataUri: "data:image/jpeg;base64,AAAA",
      siteUrl: "aliadosgaming.duckdns.org:8888",
    });
    assert.ok(html.includes("Comar - Re &lt;3"));
    assert.ok(html.includes("data:image/jpeg;base64,AAAA"));
    assert.ok(html.includes("+55 ELO"));
    assert.ok(html.includes("ON FIRE"));

    const x1Html = profileCardService.buildX1CardHtml({
      p1: MOCK_STATS.players[0],
      p2: MOCK_STATS.players[1],
      h2h: {
        duelsTotal: 16,
        p1DuelKills: 9,
        p2DuelKills: 7,
        p1DuelHs: 4,
        p2DuelHs: 3,
        demosWithDuels: 2,
        contraTotal: 3,
        p1WinsContra: 2,
        p2WinsContra: 1,
        juntosTotal: 2,
        juntosWins: 2,
        juntosLosses: 0,
        juntosWinrate: 100,
      },
      avatar1DataUri: "data:image/jpeg;base64,AAA1",
      avatar2DataUri: "data:image/jpeg;base64,AAA2",
      siteUrl: "aliadosgaming.duckdns.org:8888",
    });
    assert.ok(x1Html.includes("Comar - Re &lt;3"));
    assert.ok(x1Html.includes("Hideki"));
    assert.ok(x1Html.includes("data:image/jpeg;base64,AAA1"));
    assert.ok(x1Html.includes("data:image/jpeg;base64,AAA2"));
    assert.ok(x1Html.includes("ALIADOS X1"));
    assert.ok(x1Html.includes("DANO UTIL / JOGO"));
    assert.ok(x1Html.includes("CEGOS / JOGO"));
    assert.ok(x1Html.includes("Trocação Direta (1v1)"));
    assert.ok(x1Html.includes("16 kills 1v1 • HS 4×3 • 2 mapas"));

    // Balanceamento puro com 6 jogadores
    const bal = cs2PanelService.balancearTimes([
      { nome: "A", elo: 1400, rating: 1.3, matches: 5, calibrado: true },
      { nome: "B", elo: 1300, rating: 1.2, matches: 5, calibrado: true },
      { nome: "C", elo: 1200, rating: 1.1, matches: 5, calibrado: true },
      { nome: "D", elo: 1100, rating: 1.0, matches: 5, calibrado: true },
      { nome: "E", elo: 1000, rating: 0.9, matches: 5, calibrado: true },
      { nome: "F", elo: 900, rating: 0.8, matches: 5, calibrado: true },
    ]);
    assert.equal(bal.timeA.length, 3);
    assert.equal(bal.timeB.length, 3);
    assert.ok(bal.diferencaElo <= 35);
    assert.equal(bal.capitaes[0].nome, "A");
    assert.equal(bal.capitaes[1].nome, "B");

    // Comando !times em lobby aberta no grupo do Aliados
    const ins = await db.run(
      `INSERT INTO partidas (group_id, criador_id, titulo, horario, tipo, max_players, status, numero_lobby)
       VALUES (?, '5512999990001@c.us', 'Mix Sexta', '21:00', 'MIX', 10, 'ABERTA', 1)`,
      [ALIADOS_GROUP_ID],
    );
    const pid = ins.lastID;
    for (const wa of [
      "5512999990001@c.us",
      "5512999990002@c.us",
      "5512999990003@c.us",
      "5512999990006@c.us",
    ]) {
      await db.run(
        "INSERT INTO jogadores_partida (partida_id, jogador_id, papel) VALUES (?, ?, 'TITULAR')",
        [pid, wa],
      );
    }

    const replies = [];
    await aliadosCmd.times({
      msg: { reply: async (t) => replies.push(t) },
      parametro: "",
      groupId: ALIADOS_GROUP_ID,
    });
    assert.equal(replies.length, 1);
    assert.ok(replies[0].includes("SUGESTÃO DE TIMES"));
    assert.ok(replies[0].includes("TIME A"));
    assert.ok(replies[0].includes("TIME B"));
    assert.ok(replies[0].includes("Capitães sugeridos"));
    assert.ok(replies[0].includes("Apenas sugestão"));

    // Garante isolamento fora do grupo do Aliados
    const repliesOutro = [];
    await aliadosCmd.times({
      msg: { reply: async (t) => repliesOutro.push(t) },
      parametro: "",
      groupId: OUTRO_GROUP_ID,
    });
    await aliadosCmd.presencial({
      msg: { reply: async (t) => repliesOutro.push(t) },
      parametro: "",
      mentionedIds: [],
      groupId: OUTRO_GROUP_ID,
    });
    assert.equal(repliesOutro.length, 0);

    // Testa !presencial (geral, por ano e por jogador)
    const pReplies = [];
    const pMsg = { reply: async (t) => pReplies.push(t) };
    await aliadosCmd.presencial({
      msg: pMsg,
      parametro: "",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(pReplies[0].includes("IEM SAINT WHITE"));
    assert.ok(pReplies[0].includes("5º Presencial 2026"));
    assert.ok(pReplies[0].includes("Rlk* — *2x*"));

    await aliadosCmd.presencial({
      msg: pMsg,
      parametro: "2025",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(pReplies[1].includes("4º Presencial 2025"));
    assert.ok(pReplies[1].includes("son"));

    await aliadosCmd.presencial({
      msg: pMsg,
      parametro: "rlk",
      mentionedIds: [],
      groupId: ALIADOS_GROUP_ID,
    });
    assert.ok(pReplies[2].includes("2x Campeão"));
  });

  it("gera card PNG de partida, badge VIP, monitor pós-jogo (!posjogo) e preview de lobby fechada", async () => {
    const profileCardService = require(
      path.join(workspaceRoot, "src/services/profileCardService.js"),
    );

    // Badge VIP no !perfil
    const vipHtml = profileCardService.buildProfileCardHtml({
      player: { ...MOCK_STATS.players[0], is_vip: true },
      statsData: MOCK_STATS,
      semanal: null,
      avatarDataUri: null,
      siteUrl: "aliadosgaming.duckdns.org:8888",
    });
    assert.ok(vipHtml.includes("★ VIP"));

    // HTML do card de partida (scoreboard + mapa + MVP)
    const matchHtml = profileCardService.buildMatchCardHtml({
      match: MOCK_MATCH_DETAILS["51:0"],
      mvpAvatarDataUri: "data:image/jpeg;base64,MVP1",
      mapBgDataUri: "data:image/jpeg;base64,MAP1",
      siteUrl: "aliadosgaming.duckdns.org:8888",
      isAuto: true,
    });
    assert.ok(matchHtml.includes("FIM DE JOGO • PARTIDA #51"));
    assert.ok(matchHtml.includes("MIRAGE"));
    assert.ok(matchHtml.includes("Comar - Re &lt;3"));
    assert.ok(matchHtml.includes("data:image/jpeg;base64,MAP1"));
    assert.ok(matchHtml.includes("data:image/jpeg;base64,MVP1"));

    // Monitor pós-jogo: 1ª chamada faz seed sem enviar; nova partida envia; !posjogo off bloqueia
    const sentMsgs = [];
    const fakeClient = {
      sendMessage: async (gid, content, opts) =>
        sentMsgs.push({ gid, content, opts }),
    };

    const seedRes = await cs2PanelService.verificarNovoPosJogo(fakeClient);
    assert.equal(seedRes.sent, false);
    assert.equal(seedRes.reason, "seeded");
    assert.equal(sentMsgs.length, 0);

    // Simula que o último anunciado era anterior (#50:0) -> #51:0 deve ser enviado!
    await cs2PanelService.setUltimoMatchAnunciado("50:0");
    const pubRes = await cs2PanelService.verificarNovoPosJogo(fakeClient);
    assert.equal(pubRes.sent, true);
    assert.equal(pubRes.matchid, 51);
    assert.equal(sentMsgs.length, 1);
    assert.equal(sentMsgs[0].gid, ALIADOS_GROUP_ID);
    assert.ok(sentMsgs[0].content.includes("PARTIDA #51"));

    // Segunda chamada não duplica
    const dupRes = await cs2PanelService.verificarNovoPosJogo(fakeClient);
    assert.equal(dupRes.sent, false);
    assert.equal(dupRes.reason, "up_to_date");

    // !posjogo off desativa envio automático
    const dmReplies = [];
    const dmMsg = { reply: async (t) => dmReplies.push(t) };
    await aliadosCmd.posJogoCmd({ msg: dmMsg, parametro: "off", isOwner: true });
    assert.ok(dmReplies[0].includes("DESATIVADO"));
    await cs2PanelService.setUltimoMatchAnunciado("49:0");
    const offRes = await cs2PanelService.verificarNovoPosJogo(fakeClient);
    assert.equal(offRes.sent, false);
    assert.equal(offRes.reason, "disabled");

    // Reativa com !posjogo on
    await aliadosCmd.posJogoCmd({ msg: dmMsg, parametro: "on", isOwner: true });
    assert.ok(dmReplies[1].includes("ATIVADO"));

    // Preview de lobby fechada (ELO médio + connect) só aparece para MIX, nunca para LOBBY
    const preview = await cs2PanelService.gerarPreviewLobbyFechada([
      { jogador_id: "5512999990001@c.us", is_complete: 0 },
      { jogador_id: "5512999990002@c.us", is_complete: 0 },
      { jogador_id: "5512999990003@c.us", is_complete: 0 },
    ], { tipo: "MIX" });
    assert.ok(preview && preview.includes("ELO médio do mix"));
    assert.ok(preview.includes("connect aliadosgaming.duckdns.org:27015"));
    assert.ok(preview.includes("!times"));

    const previewLobby = await cs2PanelService.gerarPreviewLobbyFechada([
      { jogador_id: "5512999990001@c.us", is_complete: 0 },
      { jogador_id: "5512999990002@c.us", is_complete: 0 },
      { jogador_id: "5512999990003@c.us", is_complete: 0 },
    ], { tipo: "LOBBY" });
    assert.equal(previewLobby, null);
  });

  it("aplica regra de completes a partir das 15h apenas no grupo Aliados", async () => {
    const timeParser = require(
      path.join(workspaceRoot, "src/utils/timeParser.js"),
    );
    const { verificarRegraCompleteAliados } = timeParser;

    // 1. Testes unitários da regra das 15h
    assert.equal(
      verificarRegraCompleteAliados(
        { data_partida: "09/12", horario: "21:00" },
        new Date(2026, 11, 9, 14, 59),
      ).liberado,
      false,
    );
    assert.equal(
      verificarRegraCompleteAliados(
        { data_partida: "09/12", horario: "21:00" },
        new Date(2026, 11, 9, 15, 0),
      ).liberado,
      true,
    );
    assert.equal(
      verificarRegraCompleteAliados(
        { data_partida: null, horario: null },
        new Date(2026, 11, 9, 15, 1),
      ).liberado,
      true,
    );
    // Lobby agendada para dia futuro não libera antes do dia do jogo
    const rFuturo = verificarRegraCompleteAliados(
      { data_partida: "11/12", horario: "21:00" },
      new Date(2026, 11, 9, 16, 0),
    );
    assert.equal(rFuturo.liberado, false);
    assert.equal(rFuturo.motivo, "dia_futuro");

    // 2. Fluxo end-to-end com playerCmd testando bloqueio antes das 15h e liberação >= 15h
    const playerCmdPath = require.resolve(
      path.join(workspaceRoot, "src/commands/player.js"),
    );
    const origVerificar = timeParser.verificarRegraCompleteAliados;

    try {
      let mockLiberado = false;
      timeParser.verificarRegraCompleteAliados = () => ({
        liberado: mockLiberado,
        motivo: mockLiberado ? "liberado_15h" : "antes_15h",
        horaLiberacao: 15,
      });
      delete require.cache[playerCmdPath];
      const playerCmd = require(playerCmdPath);

      await db.run("DELETE FROM jogadores_partida");
      await db.run("DELETE FROM partidas");

      const insAliados = await db.run(
        `INSERT INTO partidas (group_id, criador_id, titulo, horario, tipo, max_players, status, numero_lobby)
         VALUES (?, '5512999990001@c.us', 'Mix 21h', '21:00', 'MIX', 2, 'ABERTA', 1)`,
        [ALIADOS_GROUP_ID],
      );
      const pidA = insAliados.lastID;
      await db.run(
        "INSERT INTO jogadores_partida (partida_id, jogador_id, papel) VALUES (?, '5512999990001@c.us', 'TITULAR')",
        [pidA],
      );

      const sentA = [];
      const repliesA = [];
      const chatA = { sendMessage: async (t) => sentA.push(t), participants: [] };
      const msgA = { reply: async (t) => repliesA.push(t) };

      // ANTES das 15h: !complete é bloqueado no Aliados
      mockLiberado = false;
      await playerCmd.adicionarComplete({
        msg: msgA,
        chat: chatA,
        parametro: "FalleN",
        senderId: "5512999990001@c.us",
        isSuperAdmin: false,
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(repliesA[0].includes("a partir das 15h"));

      // A PARTIR das 15h: !complete entra como TITULAR e fecha a lobby (2/2)
      mockLiberado = true;
      await playerCmd.adicionarComplete({
        msg: msgA,
        chat: chatA,
        parametro: "FalleN",
        senderId: "5512999990001@c.us",
        isSuperAdmin: false,
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(sentA[0].includes("FalleN [Complete]"));
      assert.ok(sentA[0].includes("LOBBY FECHADA"));

      // Membro do grupo manda !eu com lista cheia (>= 15h): complete NÃO é kickado; membro vai para SUPLENTE
      await playerCmd.entrar({
        msg: msgA,
        chat: chatA,
        parametro: "",
        senderId: "5512999990002@c.us",
        nome: "Hideki",
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(sentA[1].includes("Completes já estão garantidos na lista"));
      const regHideki = await db.get(
        "SELECT papel FROM jogadores_partida WHERE partida_id = ? AND jogador_id = '5512999990002@c.us'",
        [pidA],
      );
      assert.equal(regHideki.papel, "SUPLENTE");

      // !complete com lista cheia (>= 15h) no Aliados: qualquer membro comum do grupo pode adicionar (entra nos suplentes)
      await playerCmd.adicionarComplete({
        msg: msgA,
        chat: chatA,
        parametro: "Coldzera",
        senderId: "5512999990003@c.us",
        isSuperAdmin: false,
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(sentA[2].includes("Complete *Coldzera* entrou no banco (Reserva #2)"));

      // !kick nos suplentes: por nick (Coldzera) e por posição S1 (Hideki), sem mexer nos titulares!
      await playerCmd.kick({
        msg: msgA,
        chat: chatA,
        parametro: "Coldzera",
        senderId: "5512999990001@c.us",
        isSuperAdmin: false,
        groupId: ALIADOS_GROUP_ID,
        mentionedIds: [],
      });
      assert.ok(sentA[3].includes("*Coldzera* foi removido dos suplentes (S2)"));
      assert.ok(!sentA[3].includes("subiu para o time titular"));

      await playerCmd.kick({
        msg: msgA,
        chat: chatA,
        parametro: "S1",
        senderId: "5512999990001@c.us",
        isSuperAdmin: false,
        groupId: ALIADOS_GROUP_ID,
        mentionedIds: [],
      });
      assert.ok(sentA[4].includes("*Hideki* foi removido dos suplentes (S1)"));
      const supsRestantes = await db.all(
        "SELECT id FROM jogadores_partida WHERE partida_id = ? AND papel = 'SUPLENTE'",
        [pidA],
      );
      assert.equal(supsRestantes.length, 0);
      const titsRestantes = await db.all(
        "SELECT id FROM jogadores_partida WHERE partida_id = ? AND papel = 'TITULAR'",
        [pidA],
      );
      assert.equal(titsRestantes.length, 2);

      // 3. Outro grupo (não-Aliados): mesmo antes das 15h, !complete continua funcionando normalmente!
      mockLiberado = false;
      const insOutro = await db.run(
        `INSERT INTO partidas (group_id, criador_id, titulo, horario, tipo, max_players, status, numero_lobby)
         VALUES (?, '5512999990001@c.us', 'Mix Outro', '21:00', 'MIX', 2, 'ABERTA', 1)`,
        [OUTRO_GROUP_ID],
      );
      const pidO = insOutro.lastID;
      await db.run(
        "INSERT INTO jogadores_partida (partida_id, jogador_id, papel) VALUES (?, '5512999990001@c.us', 'TITULAR')",
        [pidO],
      );

      const sentO = [];
      const repliesO = [];
      await playerCmd.adicionarComplete({
        msg: { reply: async (t) => repliesO.push(t) },
        chat: { sendMessage: async (t) => sentO.push(t), participants: [] },
        parametro: "OutroComp",
        senderId: "5512999990001@c.us",
        isSuperAdmin: false,
        groupId: OUTRO_GROUP_ID,
      });
      assert.equal(repliesO.length, 0);
      assert.ok(sentO[0].includes("OutroComp [Complete]"));
    } finally {
      timeParser.verificarRegraCompleteAliados = origVerificar;
      delete require.cache[playerCmdPath];
    }

    // 4. Testa !comunicado (DM owner) simples e com @todos
    const dmReplies = [];
    const sentGroup = [];
    const sentChat = [];
    const fakeClient = {
      sendMessage: async (gid, text) => sentGroup.push({ gid, text }),
      getChatById: async (gid) => ({
        id: { _serialized: gid },
        participants: [{ id: { _serialized: "5512999990001@c.us" } }],
        sendMessage: async (text, opts) => sentChat.push({ text, opts }),
      }),
    };

    await aliadosCmd.comunicadoCmd({
      msg: { reply: async (t) => dmReplies.push(t) },
      parametro: "📢 *AVISO*\nLinha 2",
      isOwner: true,
      client: fakeClient,
    });
    assert.equal(sentGroup.length, 1);
    assert.equal(sentGroup[0].gid, ALIADOS_GROUP_ID);
    assert.equal(sentGroup[0].text, "📢 *AVISO*\nLinha 2");
    assert.ok(dmReplies[0].includes("Comunicado enviado"));

    await aliadosCmd.comunicadoCmd({
      msg: { reply: async (t) => dmReplies.push(t) },
      parametro: "todos\n📢 *NOVA REGRA*",
      isOwner: true,
      client: fakeClient,
    });
    assert.equal(sentChat.length, 1);
    assert.ok(sentChat[0].text.includes("📢 *NOVA REGRA*"));
    assert.ok(sentChat[0].text.includes("@todos"));
    assert.deepEqual(sentChat[0].opts.mentions, ["5512999990001@c.us"]);

    // Não-owner é ignorado
    await aliadosCmd.comunicadoCmd({
      msg: { reply: async (t) => dmReplies.push(t) },
      parametro: "tentativa",
      isOwner: false,
      client: fakeClient,
    });
    assert.equal(sentGroup.length, 1);
  });

  it("calibra !times com FACEIT automático + !gc / !faceit / !mm / !patentes e trava admin (!setpatente)", async () => {
    const extRank = require(
      path.join(workspaceRoot, "src/services/externalRankService.js"),
    );
    const origKey = process.env.FACEIT_API_KEY;
    process.env.FACEIT_API_KEY = "test-faceit-key";

    try {
      await db.run("DELETE FROM player_ranks");

      // Parse MM inputs (14.5k, 14500)
      assert.equal(extRank.parseMmInput("14.5k"), 14500);
      assert.equal(extRank.parseMmInput("18000"), 18000);
      assert.equal(extRank.parseMmInput("500"), null);

      const replies = [];
      const msg = { reply: async (t) => replies.push(t) };

      // !faceit sem argumento puxa automaticamente da API FACEIT
      await aliadosCmd.faceitCmd({
        msg,
        parametro: "",
        senderId: "5512999990001@c.us",
        nome: "comar",
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(replies[0].includes("FACEIT sincronizada automaticamente"));
      assert.ok(replies[0].includes("Level 10"));
      assert.ok(replies[0].includes("2419 ELO"));

      // !gc e !mm manuais
      await aliadosCmd.gcCmd({
        msg,
        parametro: "15",
        senderId: "5512999990002@c.us",
        nome: "Hideki",
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(replies[1].includes("GC Level 15"));

      await aliadosCmd.mmCmd({
        msg,
        parametro: "14.5k",
        senderId: "5512999990002@c.us",
        nome: "Hideki",
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(replies[2].includes("Premier 14.500"));

      // !setpatente trava patente de um jogador (anti-mula)
      await aliadosCmd.setPatenteCmd({
        msg,
        parametro: "@5512999990002 gc 18",
        mentionedIds: ["5512999990002@c.us"],
        groupId: ALIADOS_GROUP_ID,
        isOwner: true,
        isSuperAdmin: true,
      });
      assert.ok(replies[3].includes("atualizada e travada"));

      // Usuário travado não consegue alterar a própria patente
      await aliadosCmd.gcCmd({
        msg,
        parametro: "1",
        senderId: "5512999990002@c.us",
        nome: "Hideki",
        groupId: ALIADOS_GROUP_ID,
      });
      assert.ok(replies[4].includes("travada por um admin"));

      // !patentes lista as patentes cadastradas
      await aliadosCmd.patentesCmd({ msg, groupId: ALIADOS_GROUP_ID });
      assert.ok(replies[5].includes("PATENTES CADASTRADAS"));
      assert.ok(replies[5].includes("FACEIT Lvl 10"));
      assert.ok(replies[5].includes("GC Lvl 18"));

      // Isolamento: outros grupos ignoram !gc, !faceit, !mm, !patentes
      const outroReplies = [];
      const outroMsg = { reply: async (t) => outroReplies.push(t) };
      await aliadosCmd.gcCmd({ msg: outroMsg, parametro: "15", senderId: "5512999990001@c.us", nome: "x", groupId: OUTRO_GROUP_ID });
      await aliadosCmd.faceitCmd({ msg: outroMsg, parametro: "8", senderId: "5512999990001@c.us", nome: "x", groupId: OUTRO_GROUP_ID });
      await aliadosCmd.mmCmd({ msg: outroMsg, parametro: "15k", senderId: "5512999990001@c.us", nome: "x", groupId: OUTRO_GROUP_ID });
      await aliadosCmd.patentesCmd({ msg: outroMsg, groupId: OUTRO_GROUP_ID });
      assert.equal(outroReplies.length, 0);

      // Boletim semanal (usa data recente do mock para testar geração + !boletim testar/on/off)
      const nowIso = new Date().toISOString().replace("T", " ").slice(0, 19);
      const origEnd51 = MOCK_MATCH_DETAILS["51:0"].end_time;
      MOCK_MATCH_DETAILS["51:0"].end_time = nowIso;
      try {
        const bolRes = await cs2PanelService.gerarBoletimSemanal(7);
        assert.equal(bolRes.ok, true);
        assert.ok(bolRes.texto.includes("BOLETIM SEMANAL"));
        assert.ok(bolRes.texto.includes("MAIS ATIVOS DA SEMANA"));
        assert.ok(bolRes.texto.includes("Comar - Re <3"));

        const bolReplies = [];
        const bolMsg = { reply: async (t) => bolReplies.push(t) };
        await aliadosCmd.boletimCmd({
          msg: bolMsg,
          parametro: "testar",
          isOwner: true,
          client: {},
        });
        assert.ok(bolReplies[0].includes("PRÉVIA DO BOLETIM SEMANAL"));

        await aliadosCmd.boletimCmd({
          msg: bolMsg,
          parametro: "off",
          isOwner: true,
          client: {},
        });
        assert.equal(await cs2PanelService.isBoletimSemanalAtivo(), false);

        await aliadosCmd.boletimCmd({
          msg: bolMsg,
          parametro: "on",
          isOwner: true,
          client: {},
        });
        assert.equal(await cs2PanelService.isBoletimSemanalAtivo(), true);
      } finally {
        MOCK_MATCH_DETAILS["51:0"].end_time = origEnd51;
      }

      // Sync semanal de patentes: detecta subida de level/ELO
      await db.run(
        `INSERT OR REPLACE INTO player_ranks (wa_id, steamid64, faceit_level, faceit_elo, faceit_auto)
         VALUES ('5512999990001@c.us', '76561198000000001', 9, 1950, 1)`,
      );
      const relSync = await extRank.sincronizarTodasPatentesVinculadas([
        {
          wa_id: "5512999990001@c.us",
          steamid64: "76561198000000001",
          bot_nick: "comar",
          steam_name: "Comar - Re <3",
        },
      ]);
      assert.equal(relSync.comFaceit, 1);
      assert.equal(relSync.subidas.length, 1);
      assert.ok(relSync.subidas[0].includes("FACEIT Lvl 10"));
      const msgSync = extRank.formatarMensagemSyncPatentes(relSync);
      assert.ok(msgSync.includes("PATENTES ATUALIZADAS"));
      assert.ok(msgSync.includes("Subiram na semana"));
    } finally {
      if (origKey === undefined) delete process.env.FACEIT_API_KEY;
      else process.env.FACEIT_API_KEY = origKey;
    }
  });

  it("gera reações inteligentes no !eu sem repetir na mesma lobby", async () => {
    // Top #1
    const r1 = await cs2PanelService.gerarReacaoEntradaLobby(
      10,
      "5512999990001@c.us",
    );
    assert.ok(r1 && r1.includes("Top #1"));

    // Mesma lobby + mesmo jogador não repete
    const r1Dup = await cs2PanelService.gerarReacaoEntradaLobby(
      10,
      "5512999990001@c.us",
    );
    assert.equal(r1Dup, null);

    // Stormtrooper (prêmio negativo)
    const r2 = await cs2PanelService.gerarReacaoEntradaLobby(
      10,
      "5512999990003@c.us",
    );
    assert.ok(r2 && r2.includes("Stormtrooper"));

    // Só no Coco (prêmio positivo)
    const r3 = await cs2PanelService.gerarReacaoEntradaLobby(
      10,
      "5512999990002@c.us",
    );
    assert.ok(r3 && r3.includes("Só no Coco"));

    // Jogador com 0 jogos na temporada não gera spam
    const r4 = await cs2PanelService.gerarReacaoEntradaLobby(
      10,
      "5512999990004@c.us",
    );
    assert.equal(r4, null);
  });

  it("não ativa envio automático do !aliados quando ALIADOS_AUTO_POST não está true", async () => {
    const aliadosUpdates = require(
      path.join(workspaceRoot, "src/services/aliadosUpdates.js"),
    );
    let sent = 0;
    await aliadosUpdates.iniciarMonitoramentoAliados({
      sendMessage: async () => {
        sent++;
      },
    });
    assert.equal(sent, 0);
  });

  it("sanitiza nicks com negrito/itálico/símbolos do WhatsApp sem quebrar o layout", async () => {
    const {
      limparNickWa,
      boldWa,
      sanitizarNickCadastro,
    } = require(path.join(workspaceRoot, "src/utils/waFormat.js"));

    // Wrappers de negrito/itálico/tachado são removidos
    assert.equal(limparNickWa("*Fulano*"), "Fulano");
    assert.equal(limparNickWa("  *Meztre*  🏹💀 "), "Meztre 🏹💀");
    assert.equal(limparNickWa("*_Fulano_*"), "Fulano");
    assert.equal(limparNickWa("*Fulano* *Silva*"), "Fulano Silva");
    assert.equal(limparNickWa("~Soneca~"), "Soneca");

    // Asterisco solto ou kaomoji vira ∗ (não quebra *...*) e underline ganha \u2060
    const kaomoji = limparNickWa("Onça GooD *_*");
    assert.ok(!kaomoji.includes("*"));
    assert.ok(kaomoji.includes("∗"));
    assert.ok(kaomoji.includes("_\u2060"));

    const snake = limparNickWa("mega_gozao");
    assert.equal(snake, "mega_\u2060gozao");

    const shrug = limparNickWa("99K | denis ¯\\_(ツ)_/¯");
    assert.ok(shrug.includes("_\u2060(ツ)_\u2060"));

    assert.equal(boldWa("*Fulano*"), "*Fulano*");
    assert.equal(sanitizarNickCadastro("*João*"), "João");
    assert.equal(sanitizarNickCadastro("*Meztre* 🏹"), "Meztre 🏹");
    assert.equal(sanitizarNickCadastro("  ***  "), "");

    // !nick com asteriscos salva limpo no banco
    const replies = [];
    await miscCmd.meunick({
      msg: { reply: async (t) => replies.push(t) },
      parametro: "*TestUser*",
      senderId: "5512999990099@c.us",
    });
    assert.ok(replies[0].includes("*TestUser*"));
    const row = await db.get("SELECT nome FROM nicks WHERE id = ?", [
      "5512999990099@c.us",
    ]);
    assert.equal(row.nome, "TestUser");
  });

  it("extrai horário do !mix/!lobby preservando o título completo quando informado", () => {
    const { parseDateHorario } = require(
      path.join(workspaceRoot, "src/utils/timeParser.js"),
    );

    const r1 = parseDateHorario("Mix de Natal as 20 horas");
    assert.equal(r1.horario, "20:00");
    assert.equal(r1.data, null);
    assert.equal(r1.tituloTokens.join(" "), "Mix de Natal as 20 horas");

    const r2 = parseDateHorario("Mix de Natal 20h");
    assert.equal(r2.horario, "20:00");
    assert.equal(r2.tituloTokens.join(" "), "Mix de Natal 20h");

    const r3 = parseDateHorario("Mix 2 de Natal as 20 horas");
    assert.equal(r3.horario, "20:00");
    assert.equal(r3.tituloTokens.join(" "), "Mix 2 de Natal as 20 horas");

    const r4 = parseDateHorario("20h");
    assert.equal(r4.horario, "20:00");
    assert.deepEqual(r4.tituloTokens, []);

    const r5 = parseDateHorario("25/12 20h");
    assert.equal(r5.data, "25/12");
    assert.equal(r5.horario, "20:00");
    assert.deepEqual(r5.tituloTokens, []);

    const r6 = parseDateHorario("as 20 horas");
    assert.equal(r6.horario, "20:00");
    assert.deepEqual(r6.tituloTokens, []);
  });
});
