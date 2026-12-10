const { getDb } = require("../database");

async function getNick(jogadorId) {
  const db = getDb();
  return db.get("SELECT nome FROM nicks WHERE id = ?", [jogadorId]);
}

async function setNick(jogadorId, nome) {
  const db = getDb();
  await db.run("INSERT OR REPLACE INTO nicks (id, nome) VALUES (?, ?)", [
    jogadorId,
    nome,
  ]);
}

async function adicionarJogador(partidaId, jogadorId, papel = "TITULAR") {
  const db = getDb();
  await db.run(
    "INSERT INTO jogadores_partida (partida_id, jogador_id, papel, is_complete) VALUES (?, ?, ?, 0)",
    [partidaId, jogadorId, papel],
  );
}

async function adicionarCompleteNaPartida(
  partidaId,
  nick,
  papel = "TITULAR",
) {
  const db = getDb();
  const syntheticId = `complete_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  await db.run(
    `INSERT INTO jogadores_partida (partida_id, jogador_id, papel, is_complete, nick_complete)
     VALUES (?, ?, ?, 1, ?)`,
    [partidaId, syntheticId, papel, nick],
  );
  return syntheticId;
}

async function temCompleteTitular(partidaId) {
  const db = getDb();
  const row = await db.get(
    `SELECT id
     FROM jogadores_partida
     WHERE partida_id = ? AND papel = 'TITULAR'
       AND (is_complete = 1 OR jogador_id LIKE 'complete_%')
     LIMIT 1`,
    [partidaId],
  );
  return !!row;
}

async function rebaixarCompleteMaisRecenteParaSuplente(
  partidaId,
  maxSuplentes = 5,
) {
  const db = getDb();
  const complete = await db.get(
    `SELECT id, jogador_id, nick_complete
     FROM jogadores_partida
     WHERE partida_id = ? AND papel = 'TITULAR' AND (is_complete = 1 OR jogador_id LIKE 'complete_%')
     ORDER BY id DESC LIMIT 1`,
    [partidaId],
  );
  if (!complete) return null;

  const suplentesRow = await db.get(
    `SELECT COUNT(id) as count
     FROM jogadores_partida
     WHERE partida_id = ? AND papel = 'SUPLENTE'`,
    [partidaId],
  );

  if ((suplentesRow?.count || 0) < maxSuplentes) {
    await db.run(
      "UPDATE jogadores_partida SET papel = 'SUPLENTE' WHERE id = ?",
      [complete.id],
    );
    return { ...complete, foiParaSuplente: true };
  }

  await db.run("DELETE FROM jogadores_partida WHERE id = ?", [complete.id]);
  return { ...complete, foiParaSuplente: false };
}

async function contarCompletesNaPartida(partidaId) {
  const db = getDb();
  const row = await db.get(
    `SELECT COUNT(id) as count
     FROM jogadores_partida
     WHERE partida_id = ? AND (is_complete = 1 OR jogador_id LIKE 'complete_%')`,
    [partidaId],
  );
  return row.count;
}

async function removerCompleteMaisRecente(partidaId) {
  const db = getDb();
  const complete = await db.get(
    `SELECT id, jogador_id, nick_complete
     FROM jogadores_partida
     WHERE partida_id = ? AND papel = 'TITULAR' AND (is_complete = 1 OR jogador_id LIKE 'complete_%')
     ORDER BY id DESC LIMIT 1`,
    [partidaId],
  );
  if (!complete) return null;

  await db.run("DELETE FROM jogadores_partida WHERE id = ?", [complete.id]);
  return complete;
}

async function removerJogador(registroId) {
  const db = getDb();
  await db.run("DELETE FROM jogadores_partida WHERE id = ?", [registroId]);
}

async function removerJogadorPartida(partidaId, jogadorId) {
  const db = getDb();
  await db.run(
    "DELETE FROM jogadores_partida WHERE partida_id = ? AND jogador_id = ?",
    [partidaId, jogadorId],
  );
}

async function substituirJogador(registroId, novoJogadorId) {
  const db = getDb();
  await db.run(
    "UPDATE jogadores_partida SET jogador_id = ?, is_complete = 0, nick_complete = NULL WHERE id = ?",
    [novoJogadorId, registroId],
  );
}

async function getRegistroJogador(partidaId, jogadorId) {
  const db = getDb();
  return db.get(
    "SELECT id, papel, is_complete, nick_complete FROM jogadores_partida WHERE partida_id = ? AND jogador_id = ?",
    [partidaId, jogadorId],
  );
}

async function getParticipantes(partidaId) {
  const db = getDb();
  return db.all(
    "SELECT id, jogador_id, papel, is_complete, nick_complete FROM jogadores_partida WHERE partida_id = ? ORDER BY id ASC",
    [partidaId],
  );
}

async function getTitulares(partidaId) {
  const db = getDb();
  return db.all(
    "SELECT id, jogador_id, is_complete, nick_complete FROM jogadores_partida WHERE partida_id = ? AND papel = 'TITULAR' ORDER BY id ASC",
    [partidaId],
  );
}

async function getSuplentes(partidaId) {
  const db = getDb();
  return db.all(
    "SELECT id, jogador_id, is_complete, nick_complete FROM jogadores_partida WHERE partida_id = ? AND papel = 'SUPLENTE' ORDER BY id ASC",
    [partidaId],
  );
}

async function promoverPrimeiroSuplente(partidaId) {
  const db = getDb();
  const suplente = await db.get(
    "SELECT id, jogador_id FROM jogadores_partida WHERE partida_id = ? AND papel = 'SUPLENTE' ORDER BY id ASC LIMIT 1",
    [partidaId],
  );
  if (!suplente) return null;

  await db.run("UPDATE jogadores_partida SET papel = 'TITULAR' WHERE id = ?", [
    suplente.id,
  ]);
  return suplente.jogador_id;
}

async function passarCoroa(partidaId, novoAdminId) {
  const db = getDb();
  await db.run("UPDATE partidas SET criador_id = ? WHERE id = ?", [
    novoAdminId,
    partidaId,
  ]);
}

async function getProximoTitular(partidaId) {
  const db = getDb();
  return db.get(
    `SELECT jogador_id
     FROM jogadores_partida
     WHERE partida_id = ? AND papel = 'TITULAR'
       AND COALESCE(is_complete, 0) = 0
       AND jogador_id NOT LIKE 'complete_%'
     ORDER BY id ASC LIMIT 1`,
    [partidaId],
  );
}

async function temAlguemNaPartida(partidaId) {
  const db = getDb();
  const row = await db.get(
    "SELECT id FROM jogadores_partida WHERE partida_id = ?",
    [partidaId],
  );
  return !!row;
}

async function temJogadorRealNaPartida(partidaId) {
  const db = getDb();
  const row = await db.get(
    `SELECT id
     FROM jogadores_partida
     WHERE partida_id = ?
       AND COALESCE(is_complete, 0) = 0
       AND jogador_id NOT LIKE 'complete_%'`,
    [partidaId],
  );
  return !!row;
}

async function silenciarJogador(jogadorId) {
  const db = getDb();
  await db.run("INSERT OR IGNORE INTO jogadores_silenciados (id) VALUES (?)", [
    jogadorId,
  ]);
}

async function notificarJogador(jogadorId) {
  const db = getDb();
  await db.run("DELETE FROM jogadores_silenciados WHERE id = ?", [jogadorId]);
}

async function getSilenciados() {
  const db = getDb();
  const rows = await db.all("SELECT id FROM jogadores_silenciados");
  return rows.map((r) => r.id);
}

module.exports = {
  getNick,
  setNick,
  adicionarJogador,
  adicionarCompleteNaPartida,
  contarCompletesNaPartida,
  temCompleteTitular,
  removerCompleteMaisRecente,
  rebaixarCompleteMaisRecenteParaSuplente,
  removerJogador,
  removerJogadorPartida,
  substituirJogador,
  getRegistroJogador,
  getParticipantes,
  getTitulares,
  getSuplentes,
  promoverPrimeiroSuplente,
  passarCoroa,
  getProximoTitular,
  temAlguemNaPartida,
  temJogadorRealNaPartida,
  silenciarJogador,
  notificarJogador,
  getSilenciados,
};
