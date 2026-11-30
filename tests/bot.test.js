const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const sqlite3 = require("sqlite3");
const { open } = require("sqlite");

const workspaceRoot = path.resolve(__dirname, "..");

let db;
let partidaService;
let jogadorService;
let statsService;
let marcarTodos;
let mencionarJogadores;
let parseMessage;
let playerCmd;
let adminCmd;
let miscCmd;
let router;
let dataDeHoje;

function makeChatAndMsg(senderId, body = "", mentions = [], groupId = "120363000000000000@g.us") {
  const replies = [];
  const sent = [];
  const chat = {
    id: { _serialized: groupId },
    isGroup: true,
    name: "Grupo Teste",
    participants: [
      { id: { _serialized: "5511999990001@c.us" } },
      { id: { _serialized: "5511999990002@c.us" } },
      { id: { _serialized: "complete_fake_123" } },
    ],
    sendMessage: async (text, opts) => {
      sent.push({ text, opts });
    },
  };
  const msg = {
    body,
    reply: async (text) => {
      replies.push(text);
    },
    getContact: async () => ({
      id: { _serialized: senderId },
      pushname: "PushName",
      number: senderId.split("@")[0],
    }),
    getMentions: async () => mentions.map((id) => ({ id: { _serialized: id } })),
  };
  return { chat, msg, replies, sent };
}

describe("BotAliados - Complete, PassarVaga e Melhorias Técnicas", () => {
  before(async () => {
    db = await open({
      filename: ":memory:",
      driver: sqlite3.Database,
    });

    await db.exec(`
      CREATE TABLE nicks (id TEXT PRIMARY KEY, nome TEXT NOT NULL);
      CREATE TABLE estatisticas (id TEXT PRIMARY KEY, partidas_jogadas INTEGER DEFAULT 0, arregadas INTEGER DEFAULT 0);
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
        FOREIGN KEY(partida_id) REFERENCES partidas(id) ON DELETE CASCADE
      );
      CREATE TABLE jogadores_silenciados (id TEXT PRIMARY KEY);
      CREATE TABLE grupos (id_grupo TEXT PRIMARY KEY, link_discord TEXT, autorizado INTEGER DEFAULT 0);
      CREATE TABLE grupos_autorizados (id_grupo TEXT PRIMARY KEY, criado_em DATETIME DEFAULT (datetime('now', 'localtime')));
      CREATE TABLE superadmins (id TEXT PRIMARY KEY, atribuido_em DATETIME DEFAULT (datetime('now', 'localtime')));
      CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      PRAGMA foreign_keys = ON;
    `);

    for (let i = 0; i < 2; i++) {
      try {
        await db.exec("ALTER TABLE jogadores_partida ADD COLUMN is_complete INTEGER DEFAULT 0");
      } catch (e) {}
      try {
        await db.exec("ALTER TABLE jogadores_partida ADD COLUMN nick_complete TEXT");
      } catch (e) {}
    }

    const dbModulePath = require.resolve(path.join(workspaceRoot, "src/database.js"));
    require.cache[dbModulePath] = {
      id: dbModulePath,
      filename: dbModulePath,
      loaded: true,
      exports: {
        iniciarBanco: async () => db,
        getDb: () => db,
      },
    };

    partidaService = require(path.join(workspaceRoot, "src/services/partidaService.js"));
    jogadorService = require(path.join(workspaceRoot, "src/services/jogadorService.js"));
    statsService = require(path.join(workspaceRoot, "src/services/statsService.js"));
    ({ marcarTodos, mencionarJogadores } = require(path.join(workspaceRoot, "src/utils/mentions.js")));
    ({ parseMessage } = require(path.join(workspaceRoot, "src/utils/messageParser.js")));
    playerCmd = require(path.join(workspaceRoot, "src/commands/player.js"));
    adminCmd = require(path.join(workspaceRoot, "src/commands/admin.js"));
    miscCmd = require(path.join(workspaceRoot, "src/commands/misc.js"));
    router = require(path.join(workspaceRoot, "src/commands/index.js"));
    ({ dataDeHoje } = require(path.join(workspaceRoot, "src/utils/timeParser.js")));

    await jogadorService.setNick("5511999990001@c.us", "João");
    await jogadorService.setNick("5511999990002@c.us", "Coldzera");
    await jogadorService.setNick("5511999990003@c.us", "Fer");
    await jogadorService.setNick("5511999990004@c.us", "Taco");
    await jogadorService.setNick("5511999990005@c.us", "Boltz");
    await jogadorService.setNick("5511999990006@c.us", "Felps");
  });

  after(async () => {
    if (db) await db.close();
  });

  it("parser valida fronteira de palavra e reconhece !complete e !passarvaga", async () => {
    const leaderId = "5511999990001@c.us";

    const falsoEu = makeChatAndMsg(leaderId, "!euforia");
    assert.equal(await parseMessage(falsoEu.msg, falsoEu.chat), null);

    const falsoMix = makeChatAndMsg(leaderId, "!mixagem");
    assert.equal(await parseMessage(falsoMix.msg, falsoMix.chat), null);

    const completeMsg = makeChatAndMsg(leaderId, "!complete   @FalleN\n");
    const parsedComplete = await parseMessage(completeMsg.msg, completeMsg.chat);
    assert.equal(parsedComplete.comando, "!complete");
    assert.equal(parsedComplete.parametro, "@FalleN");

    const passarMsg = makeChatAndMsg(leaderId, "!passarvaga @5511999990002", ["5511999990002@c.us"]);
    const parsedPassar = await parseMessage(passarMsg.msg, passarMsg.chat);
    assert.equal(parsedPassar.comando, "!passarvaga");
    assert.deepEqual(parsedPassar.mentionedIds, ["5511999990002@c.us"]);
  });

  it("aplica travas anti-troll no !complete, isola tabelas e filtra menções", async () => {
    const groupId = "grupo-complete@g.us";
    const leaderId = "5511999990001@c.us";
    const player2Id = "5511999990002@c.us";
    const superAdminId = "5511999999999@c.us";

    const resLobby = await partidaService.criarPartida({
      groupId,
      senderId: leaderId,
      titulo: "LOBBY COMPLETE",
      horario: "22:00",
      dataPartida: dataDeHoje(),
      tipo: "LOBBY",
      maxPlayers: 5,
      numeroLobby: 1,
    });
    const lobbyId = resLobby.lastID;
    await jogadorService.adicionarJogador(lobbyId, leaderId, "TITULAR");

    // Permissão negada
    const cNegado = makeChatAndMsg(player2Id, "", [], groupId);
    await playerCmd.adicionarComplete({
      msg: cNegado.msg,
      chat: cNegado.chat,
      parametro: "FalleN",
      senderId: player2Id,
      isSuperAdmin: false,
      groupId,
    });
    assert.match(cNegado.replies[0], /Sem permissão/);

    // Tamanho mínimo/máximo e duplicado case-insensitive/acento
    const cCurto = makeChatAndMsg(leaderId, "", [], groupId);
    await playerCmd.adicionarComplete({
      msg: cCurto.msg,
      chat: cCurto.chat,
      parametro: " @a\n ",
      senderId: leaderId,
      isSuperAdmin: false,
      groupId,
    });
    assert.match(cCurto.replies[0], /2 e 18 caracteres/);

    const cDup = makeChatAndMsg(leaderId, "", [], groupId);
    await playerCmd.adicionarComplete({
      msg: cDup.msg,
      chat: cDup.chat,
      parametro: " @joao\n ",
      senderId: leaderId,
      isSuperAdmin: false,
      groupId,
    });
    assert.match(cDup.replies[0], /Já existe um jogador/);

    // Adiciona 2 completes (líder e superadmin) e bloqueia o 3º no modo LOBBY
    const c1 = makeChatAndMsg(leaderId, "", [], groupId);
    await router({
      msg: c1.msg,
      chat: c1.chat,
      comando: "!complete",
      parametro: " @FalleN\n ",
      senderId: leaderId,
      nome: "João",
      groupId,
      isGroup: true,
      isSuperAdmin: false,
    });
    assert.match(c1.sent[0].text, /FalleN \[Complete\]/);
    assert(!c1.sent[0].text.includes("@FalleN"));

    const c2 = makeChatAndMsg(superAdminId, "", [], groupId);
    await playerCmd.adicionarComplete({
      msg: c2.msg,
      chat: c2.chat,
      parametro: "kNgV-",
      senderId: superAdminId,
      isSuperAdmin: true,
      groupId,
    });
    assert.match(c2.sent[0].text, /kNgV- \[Complete\]/);

    const c3 = makeChatAndMsg(leaderId, "", [], groupId);
    await playerCmd.adicionarComplete({
      msg: c3.msg,
      chat: c3.chat,
      parametro: "fnx",
      senderId: leaderId,
      isSuperAdmin: false,
      groupId,
    });
    assert.match(c3.replies[0], /Limite de completes atingido/);

    // Menções ignoram complete_
    const m = makeChatAndMsg(leaderId, "", [], groupId);
    await marcarTodos(m.chat, "Aviso");
    assert.deepEqual(m.sent[0].opts.mentions, [leaderId, player2Id]);

    const titulares = await jogadorService.getTitulares(lobbyId);
    await mencionarJogadores(m.chat, "Alarme", titulares);
    assert.deepEqual(m.sent[1].opts.mentions, [leaderId]);

    // !start não suja estatisticas com complete_
    const st = makeChatAndMsg(leaderId, "", [], groupId);
    await adminCmd.start({
      msg: st.msg,
      chat: st.chat,
      senderId: leaderId,
      groupId,
      isSuperAdmin: false,
    });
    const statsRows = await db.all("SELECT * FROM estatisticas");
    assert.equal(statsRows.length, 1);
    assert.equal(statsRows[0].id, leaderId);
    const nicksRows = await db.all("SELECT * FROM nicks");
    assert(nicksRows.every((r) => !r.id.startsWith("complete_")));
  });

  it("serializa concorrência na última vaga sem ultrapassar max_players", async () => {
    const groupId = "grupo-race@g.us";
    const res = await partidaService.criarPartida({
      groupId,
      senderId: "5511999990001@c.us",
      titulo: "RACE TEST",
      horario: "21:00",
      dataPartida: dataDeHoje(),
      tipo: "LOBBY",
      maxPlayers: 5,
      numeroLobby: 1,
    });
    const lobbyId = res.lastID;
    await jogadorService.adicionarJogador(lobbyId, "5511999990001@c.us", "TITULAR");
    await jogadorService.adicionarJogador(lobbyId, "5511999990002@c.us", "TITULAR");
    await jogadorService.adicionarJogador(lobbyId, "5511999990003@c.us", "TITULAR");
    await jogadorService.adicionarJogador(lobbyId, "5511999990004@c.us", "TITULAR");

    const m5 = makeChatAndMsg("5511999990005@c.us", "", [], groupId);
    const m6 = makeChatAndMsg("5511999990006@c.us", "", [], groupId);

    await Promise.all([
      playerCmd.entrar({
        msg: m5.msg,
        chat: m5.chat,
        parametro: "",
        senderId: "5511999990005@c.us",
        nome: "Boltz",
        groupId,
      }),
      playerCmd.entrar({
        msg: m6.msg,
        chat: m6.chat,
        parametro: "",
        senderId: "5511999990006@c.us",
        nome: "Felps",
        groupId,
      }),
    ]);

    assert.equal(await partidaService.contarTitulares(lobbyId), 5);
    const suplentes = await jogadorService.getSuplentes(lobbyId);
    assert.equal(suplentes.length, 1);
    assert.equal(suplentes[0].jogador_id, "5511999990006@c.us");

    await partidaService.cancelarPartida(lobbyId);
  });

  it("permite !passarvaga transferindo coroa e passa coroa no !kick ao líder", async () => {
    const groupId = "grupo-vaga@g.us";
    const p1 = "5511999990001@c.us";
    const p2 = "5511999990002@c.us";
    const p3 = "5511999990003@c.us";
    const p4 = "5511999990004@c.us";

    const res = await partidaService.criarPartida({
      groupId,
      senderId: p1,
      titulo: "VAGA TEST",
      horario: "22:00",
      dataPartida: dataDeHoje(),
      tipo: "LOBBY",
      maxPlayers: 5,
      numeroLobby: 1,
    });
    const lobbyId = res.lastID;
    await jogadorService.adicionarJogador(lobbyId, p1, "TITULAR");
    await jogadorService.adicionarJogador(lobbyId, p2, "TITULAR");

    // p1 passa a vaga para p3 via !passarvaga -> p3 vira titular e líder
    const pv = makeChatAndMsg(p1, `!passarvaga @${p3.split("@")[0]}`, [p3], groupId);
    await router({
      msg: pv.msg,
      chat: pv.chat,
      comando: "!passarvaga",
      parametro: `@${p3.split("@")[0]}`,
      senderId: p1,
      nome: "João",
      groupId,
      mentionedIds: [p3],
      isGroup: true,
      isSuperAdmin: false,
    });
    assert.match(pv.sent[0].text, /VAGA TRANSFERIDA/);
    assert.match(pv.sent[0].text, /Nova gerência/);
    assert.deepEqual(pv.sent[0].opts.mentions, [p3]);

    let partidaAtual = await partidaService.getPartidaPorLobby(groupId, 1);
    assert.equal(partidaAtual.criador_id, p3);

    // SuperAdmin kicka o líder p3 -> coroa passa para p2
    const kLeader = makeChatAndMsg("5511999999999@c.us", "", [], groupId);
    await playerCmd.kick({
      msg: kLeader.msg,
      chat: kLeader.chat,
      parametro: "1",
      senderId: "5511999999999@c.us",
      isSuperAdmin: true,
      groupId,
      mentionedIds: [],
    });
    assert.match(kLeader.sent[0].text, /Nova gerência/);
    partidaAtual = await partidaService.getPartidaPorLobby(groupId, 1);
    assert.equal(partidaAtual.criador_id, p2);

    // Verifica !comandos inclui !complete e !passarvaga
    const mc = makeChatAndMsg(p2, "", [], groupId);
    await miscCmd.comandos({ chat: mc.chat });
    assert.match(mc.sent[0].text, /!complete <nick>/);
    assert.match(mc.sent[0].text, /!passarvaga @jogador/);

    // Limpeza — !passarvaga não registra arregada
    await partidaService.cancelarPartida(lobbyId);
    assert.equal((await statsService.getEstatisticas(p1)).arregadas, 0);
  });

  it("vassoura trata virada de ano e data_partida nula sem erro", async () => {
    const groupId = "grupo-vassoura@g.us";
    const criador = "5511999990001@c.us";

    const rFuturaJan = await partidaService.criarPartida({
      groupId,
      senderId: criador,
      titulo: "ANO NOVO FUTURA",
      horario: "20:00",
      dataPartida: "02/01",
      tipo: "LOBBY",
      maxPlayers: 5,
      numeroLobby: 1,
    });
    const rAntigaDez = await partidaService.criarPartida({
      groupId,
      senderId: criador,
      titulo: "PASSADA DEZ",
      horario: "20:00",
      dataPartida: "28/12",
      tipo: "LOBBY",
      maxPlayers: 5,
      numeroLobby: 2,
    });
    const rSemData = await partidaService.criarPartida({
      groupId,
      senderId: criador,
      titulo: "SEM DATA",
      horario: "",
      dataPartida: null,
      tipo: "LOBBY",
      maxPlayers: 5,
      numeroLobby: 3,
    });

    // Simula estar em 30/12 às 05:00
    await partidaService.limparPartidasEsquecidas(new Date(2026, 11, 30, 5, 0));

    const abertas = await partidaService.getPartidasAbertas(groupId);
    const idsAbertos = abertas.map((p) => p.id);
    assert(idsAbertos.includes(rFuturaJan.lastID));
    assert(!idsAbertos.includes(rAntigaDez.lastID));
    assert(!idsAbertos.includes(rSemData.lastID));
  });
});
