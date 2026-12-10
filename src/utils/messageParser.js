const { getDb } = require("../database");
const { limparNickWa } = require("./waFormat");

// Mapa de aliases para comandos canônicos
const COMMAND_ALIASES = {
  "!lobby": "!lobby",
  "!mix": "!mix",
  "!eu": "!eu",
  "!entrar": "!eu",
  "!join": "!eu",
  "!sair": "!sair",
  "!quit": "!sair",
  "!horario": "!horario",
  "!horário": "!horario",
  "!horas": "!horario",
  "!hrs": "!horario",
  "!titulo": "!titulo",
  "!título": "!titulo",
  "!meunick": "!meunick",
  "!nick": "!meunick",
  "!cancelar": "!cancelar",
  "!fechar": "!cancelar",
  "!drop": "!cancelar",
  "!status": "!status",
  "!lista": "!status",
  "!start": "!start",
  "!comandos": "!comandos",
  "!help": "!comandos",
  "!silenciar": "!silenciar",
  "!notificar": "!notificar",
  "!kick": "!kick",
  "!complete": "!complete",
  "!passarvaga": "!passarvaga",
  "!cedervaga": "!passarvaga",
  "!discord": "!discord",
  "!setdiscord": "!setdiscord",
  "!jogos": "!jogos",
  "!jogosbr": "!jogosbr",
  "!resultados": "!resultados",
  "!resultadosbr": "!resultadosbr",
  "!novidades": "!novidades",
  "!atualizarjogos": "!atualizarjogos",
  "!aliados": "!aliados",
  "!config": "!config",
  "!settings": "!config",
  "!cfg": "!config",
  // Comandos exclusivos do grupo Aliados (integração com painel/server CS2)
  "!perfil": "!perfil",
  "!stats": "!perfil",
  "!elo": "!perfil",
  "!x1": "!x1",
  "!comparar": "!x1",
  "!vs": "!x1",
  "!ranking": "!ranking",
  "!top": "!ranking",
  "!zoeira": "!zoeira",
  "!premios": "!zoeira",
  "!prêmios": "!zoeira",
  "!server": "!server",
  "!ip": "!server",
  "!ultimojogo": "!ultimojogo",
  "!últimojogo": "!ultimojogo",
  "!ultimajogo": "!ultimojogo",
  "!partida": "!partida",
  "!partidas": "!partida",
  "!mapas": "!mapas",
  "!mapa": "!mapas",
  "!carrasco": "!carrasco",
  "!carrascos": "!carrasco",
  "!fregues": "!carrasco",
  "!freguês": "!carrasco",
  "!parceiro": "!parceiro",
  "!parceiros": "!parceiro",
  "!duo": "!parceiro",
  "!times": "!times",
  "!balancear": "!times",
  "!equipes": "!times",
  "!presencial": "!presencial",
  "!presenciais": "!presencial",
  "!iem": "!presencial",
  "!campeoes": "!presencial",
  "!campeões": "!presencial",
  "!trofeus": "!presencial",
  "!troféus": "!presencial",
  "!gc": "!gc",
  "!faceit": "!faceit",
  "!mm": "!mm",
  "!premier": "!mm",
  "!patentes": "!patentes",
  "!ranks": "!patentes",
  "!setpatente": "!setpatente",
  "!setaliados": "!setaliados",
  // Comandos exclusivos do owner / superadmins (DM) — precisam estar aqui para o parse funcionar
  "!grupos": "!grupos",
  "!revogar": "!revogar",
  "!addadmin": "!addadmin",
  "!removeadmin": "!removeadmin",
  "!admins": "!admins",
  "!logs": "!logs",
  "!ajuda": "!ajuda", // NÃO mapeia para !comandos — owner usa !ajuda no privado
  "!aprovar": "!aprovar",
  "!vinculos": "!vinculos",
  "!vínculos": "!vinculos",
  "!autovincular": "!autovincular",
  "!vincular": "!vincular",
  "!desvincular": "!desvincular",
  "!posjogo": "!posjogo",
  "!pósjogo": "!posjogo",
  "!postgame": "!posjogo",
  "!comunicado": "!comunicado",
  "!aviso": "!comunicado",
  "!boletim": "!boletim",
  "!semanal": "!boletim",
  "!syncpatentes": "!syncpatentes",
};

async function parseMessage(msg, chat) {
  const textoTrim = msg.body.trim();
  const textoLower = textoTrim.toLowerCase();

  const aliasEncontrado = Object.keys(COMMAND_ALIASES)
    .sort((a, b) => b.length - a.length) // mais longos primeiro
    .find((alias) => {
      if (!textoLower.startsWith(alias)) return false;
      const proximoChar = textoLower.charAt(alias.length);
      return proximoChar === "" || /\s/.test(proximoChar);
    });
  if (!aliasEncontrado) return null;

  const comando = COMMAND_ALIASES[aliasEncontrado];
  let parametro = textoTrim.substring(aliasEncontrado.length).trim();

  if (["!lobby", "!mix", "!titulo"].includes(comando) && parametro) {
    parametro = await resolverMencoes(parametro, msg);
  }

  const contact = await msg.getContact();
  const senderId = contact.id._serialized;

  const db = getDb();
  const nickRow = await db.get("SELECT nome FROM nicks WHERE id = ?", [
    senderId,
  ]);
  const nome =
    limparNickWa(nickRow ? nickRow.nome : contact.pushname || contact.number) ||
    contact.number;

  const mentionedIds = (await msg.getMentions()).map((m) => m.id._serialized);

  return {
    msg,
    chat,
    comando,
    parametro,
    senderId,
    nome,
    groupId: chat.id._serialized,
    mentionedIds,
  };
}

async function resolverMencoes(parametro, msg) {
  const db = getDb();
  const mentions = await msg.getMentions();
  if (!mentions || mentions.length === 0) return parametro;

  const IDsNoTexto = parametro.match(/@\d+/g);
  if (!IDsNoTexto) return parametro;

  for (let i = 0; i < IDsNoTexto.length; i++) {
    const m = mentions[i];
    if (!m) continue;
    const mRow = await db.get("SELECT nome FROM nicks WHERE id = ?", [
      m.id._serialized,
    ]);
    const mNome = mRow ? mRow.nome : m.pushname || m.name || "Jogador";
    parametro = parametro.replace(IDsNoTexto[i], mNome);
  }

  return parametro;
}

module.exports = { parseMessage };
