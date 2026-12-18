const partidaService = require("../services/partidaService");
const jogadorService = require("../services/jogadorService");
const statsService = require("../services/statsService");
const { gerarListaTexto } = require("../utils/listFormatter");
const { mencionarJogadores } = require("../utils/mentions");
const { parseHorario } = require("../utils/timeParser");
const grupoService = require("../services/grupoService");
const { ehSuperAdmin } = require("../services/adminService");
const cs2PanelService = require("../services/cs2PanelService");
const { limparNickWa } = require("../utils/waFormat");

// Helper para formatar linha de lobby nas listagens
function formatarLinhaLobby(p) {
  const infoData = p.data_partida ? ` 📅 ${p.data_partida}` : "";
  const infoHora = p.horario ? ` às ${p.horario}` : "";
  return `Lobby #${p.numero_lobby} - ${p.titulo}${infoData}${infoHora}\n`;
}

async function start({ msg, chat, senderId, groupId, isSuperAdmin }) {
  let partida = await partidaService.getPartidaDoAdmin(groupId, senderId);
  if (!partida)
    partida = await partidaService.getPartidaDoTitular(groupId, senderId);

  if (!partida && isSuperAdmin) {
    const abertas = await partidaService.getPartidasAbertas(groupId);
    if (abertas.length === 0) {
      await msg.reply("⚠️ Nenhuma lobby aberta no momento.");
      return;
    }
    partida = abertas[0];
  }

  if (!partida) {
    await msg.reply(
      "⚠️ Você precisa estar na lobby como titular para dar start!",
    );
    return;
  }

  const titulares = await jogadorService.getTitulares(partida.id);
  const ids = titulares
    .filter((t) => t.is_complete !== 1 && !t.jogador_id.startsWith("complete_"))
    .map((t) => t.jogador_id);

  await partidaService.concluirPartida(partida.id);
  await statsService.registrarPartidaJogada(ids);

  let texto =
    `🚀 *PARTIDA INICIADA! GG!* 🚀\n\n` +
    `A Lobby #${partida.numero_lobby} (*${partida.titulo}*) foi fechada e o jogo começou!\n` +
    `O número #${partida.numero_lobby} está livre novamente.\n\n` +
    `📈 *+1 Partida contabilizada nas estatísticas dos titulares!* Boa sorte!`;

  if (await cs2PanelService.isGrupoAliados(groupId)) {
    const preview = await cs2PanelService.gerarPreviewLobbyFechada(titulares, {
      mostrarDicaTimes: false,
      tipo: partida.tipo,
    });
    if (preview) {
      texto += `\n\n${preview}`;
    }
  }

  await chat.sendMessage(texto);
}

async function cancelar({
  msg,
  chat,
  parametro,
  senderId,
  groupId,
  isSuperAdmin,
}) {
  let partida = null;

  if (parametro) {
    const numeroLobby = parseInt(parametro);
    if (isNaN(numeroLobby))
      return msg.reply(
        "⚠️ Formato inválido. Use *!cancelar* ou *!cancelar [número]*. Ex: *!cancelar 2*",
      );

    partida = await partidaService.getPartidaPorLobby(groupId, numeroLobby);
    if (!partida)
      return msg.reply(
        `⚠️ Não encontrei a lobby #${numeroLobby} ou ela já foi encerrada.`,
      );

    if (partida.criador_id !== senderId && !isSuperAdmin)
      return msg.reply(
        "⛔ Só o dono da lobby ou o super admin pode cancelar esta partida.",
      );
  } else {
    partida = await getPartidaOuErro(msg, groupId, senderId, isSuperAdmin);
    if (!partida) return;
  }

  await partidaService.cancelarPartida(partida.id);
  await chat.sendMessage(
    `🛑 *Partida #${partida.numero_lobby} cancelada.* A fila foi resetada!`,
  );
}

async function horario({
  msg,
  parametro,
  senderId,
  groupId,
  chat,
  isSuperAdmin,
}) {
  if (!parametro) {
    await msg.reply(
      "⚠️ Você precisa informar o novo horário. Exemplo: *!horario 22:30*",
    );
    return;
  }

  const horarioFormatado = parseHorario(parametro);
  if (!horarioFormatado) {
    await msg.reply(
      "⚠️ Horário inválido! Use formatos como *22h*, *22:30* ou *22*.",
    );
    return;
  }

  let partida = await partidaService.getPartidaDoAdmin(groupId, senderId);

  if (!partida && isSuperAdmin) {
    const abertas = await partidaService.getPartidasAbertas(groupId);
    if (abertas.length === 1) {
      partida = abertas[0];
    } else if (abertas.length > 1) {
      let texto = `⚠️ Há ${abertas.length} lobbies abertas. Qual deseja alterar?\n\n`;
      abertas.forEach((p) => {
        texto += formatarLinhaLobby(p);
      });
      await msg.reply(texto);
      return;
    }
  }

  if (!partida) {
    await msg.reply(
      "⚠️ Você não é o dono de nenhuma partida aberta no momento para mudar o horário.",
    );
    return;
  }

  // ─── CHECK DE CONFLITO PARA CADA TITULAR ─────────────────────────────────
  const titulares = await jogadorService.getTitulares(partida.id);
  const conflitantes = [];

  for (const titular of titulares) {
    if (titular.is_complete === 1 || titular.jogador_id.startsWith("complete_")) {
      continue;
    }
    const conflito = await partidaService.verificarConflitoDeHorario(
      groupId,
      titular.jogador_id,
      horarioFormatado,
      partida.data_partida,
      partida.id,
    );
    if (conflito) {
      const nick = await jogadorService.getNick(titular.jogador_id);
      const nomeExibido = nick ? limparNickWa(nick.nome) : "Jogador";
      conflitantes.push(
        `• *${nomeExibido}* já tem a *Lobby #${conflito.numero_lobby}* às *${conflito.horario}*`,
      );
    }
  }

  if (conflitantes.length > 0) {
    await msg.reply(
      `⚠️ O horário *${horarioFormatado}* conflita com outra partida para os seguintes jogadores:\n\n` +
        conflitantes.join("\n") +
        `\n\nEles teriam menos de *1h30* entre as duas partidas. Escolha outro horário.`,
    );
    return;
  }

  await partidaService.atualizarHorario(partida.id, horarioFormatado);

  const mentionsIds = titulares
    .filter((t) => t.is_complete !== 1 && !t.jogador_id.startsWith("complete_"))
    .map((t) => t.jogador_id);
  await mencionarJogadores(
    chat,
    `⏰ O horário da partida #${partida.numero_lobby} foi alterado para *${horarioFormatado}* pelo dono da sala!`,
    mentionsIds,
  );
}

async function titulo({
  msg,
  chat,
  parametro,
  senderId,
  groupId,
  isSuperAdmin,
}) {
  const partida = await getPartidaOuErro(msg, groupId, senderId, isSuperAdmin);
  if (!partida) return;

  if (!parametro) {
    await msg.reply("Manda o título junto! Exemplo: *!titulo Lobby do Almoço*");
    return;
  }

  const novoTitulo = parametro.toUpperCase();
  await partidaService.atualizarTitulo(partida.id, novoTitulo);

  let texto = `📝 *TÍTULO ATUALIZADO* 📝\nLobby #${partida.numero_lobby}: *${novoTitulo}*\n\n`;
  if (partida.horario) texto += `⏰ *Horário:* ${partida.horario}\n\n`;
  texto += await gerarListaTexto(partida.id, partida.max_players);

  await chat.sendMessage(texto);
}

async function getPartidaOuErro(msg, groupId, senderId, isSuperAdmin) {
  let partida = await partidaService.getPartidaDoAdmin(groupId, senderId);

  if (!partida && isSuperAdmin) {
    const abertas = await partidaService.getPartidasAbertas(groupId);
    if (abertas.length === 0) {
      await msg.reply("⚠️ Nenhuma lobby aberta no momento.");
      return null;
    }
    if (abertas.length === 1) {
      partida = abertas[0];
    } else {
      let texto = `⚠️ Há ${abertas.length} lobbies abertas. Qual deseja operar?\n\n`;
      abertas.forEach((p) => {
        texto += formatarLinhaLobby(p);
      });
      await msg.reply(texto);
      return null;
    }
  }

  if (!partida) {
    await msg.reply(
      "Tá achando que é admin? Você não criou nenhuma partida aberta!",
    );
  }
  return partida;
}

async function setDiscord({ msg, chat, parametro, senderId, groupId }) {
  if (!chat.isGroup) {
    await msg.reply("⚠️ Este comando só funciona dentro de grupos.");
    return;
  }

  let isGroupAdmin = false;
  try {
    if (Array.isArray(chat.participants)) {
      const participant = chat.participants.find(
        (p) => p.id && p.id._serialized === senderId,
      );
      isGroupAdmin =
        participant && (participant.isAdmin || participant.isSuperAdmin);
    }
  } catch (error) {
    console.error("Erro ao ler os administradores do grupo:", error);
  }

  if (!isGroupAdmin) {
    await msg.reply(
      "⛔ Apenas os administradores do grupo podem configurar o link do Discord.",
    );
    return;
  }

  if (!parametro) {
    await msg.reply(
      "⚠️ Envie o link junto com o comando. Exemplo: *!setdiscord https://discord.gg/seulink*",
    );
    return;
  }

  const link = parametro.trim();
  await grupoService.setDiscord(groupId, link);
  await msg.reply(
    `✅ Link do Discord atualizado com sucesso para este grupo!\n\n🔗 ${link}`,
  );
}

async function consultarDiscord({ msg, chat, groupId }) {
  if (!chat.isGroup) {
    await msg.reply("⚠️ Este comando só funciona dentro de grupos.");
    return;
  }

  const link = await grupoService.obterDiscord(groupId);

  if (!link) {
    await msg.reply(
      "⚠️ Nenhum Discord configurado. Um Admin pode configurar utilizando !setdiscord [link]",
    );
    return;
  }

  await msg.reply(`🎧 *Discord da Galera:*\n${link}`);
}

module.exports = {
  start,
  cancelar,
  horario,
  titulo,
  setDiscord,
  consultarDiscord,
};
