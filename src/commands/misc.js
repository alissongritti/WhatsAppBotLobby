const partidaService = require("../services/partidaService");
const jogadorService = require("../services/jogadorService");
const { gerarListaTexto } = require("../utils/listFormatter");
const { dataDeHoje } = require("../utils/timeParser");
const { limparNickWa, sanitizarNickCadastro } = require("../utils/waFormat");
const cs2PanelService = require("../services/cs2PanelService");

const HORAS_AVISO_LOBBY_ANTIGA = 3;

async function meunick({ msg, parametro, senderId }) {
  if (!parametro) {
    const nickRow = await jogadorService.getNick(senderId);
    if (nickRow) {
      await msg.reply(
        `Seu nick atual é: *${limparNickWa(nickRow.nome)}*\n\nPara mudar, mande: *!nick NovoNome*`,
      );
    } else {
      await msg.reply(
        "Você ainda não definiu um nick.\nComo quer ser chamado? Exemplo: *!nick Sonzera*",
      );
    }
    return;
  }

  const nickLimpo = sanitizarNickCadastro(parametro);
  if (!nickLimpo) {
    await msg.reply(
      "⚠️ Nick inválido! Evite usar apenas asteriscos/símbolos de formatação.",
    );
    return;
  }

  if (nickLimpo.length > 15) {
    await msg.reply("Nick muito longo! Escolha um com até 15 caracteres.");
    return;
  }

  await jogadorService.setNick(senderId, nickLimpo);
  await msg.reply(`✅ Feito! A partir de agora você é *${limparNickWa(nickLimpo)}*.`);
}

async function status({ msg, chat, groupId }) {
  const abertas = await partidaService.getPartidasAbertas(groupId);
  const dataHoje = dataDeHoje();

  if (abertas.length === 0) {
    await msg.reply(
      "🟢 *Bot tá ON!*\nNão tem nenhuma partida aberta no momento.\nMande *!lobby* ou *!mix* para criar uma!",
    );
    return;
  }

  const agora = Date.now();
  const LIMITE_MS = HORAS_AVISO_LOBBY_ANTIGA * 60 * 60 * 1000;

  for (const partida of abertas) {
    const numTitulares = await partidaService.contarTitulares(partida.id);
    const vagasRestantes = partida.max_players - numTitulares;

    // Passa dataHoje para gerarListaTexto cuidar do prefixo de data/hora
    let texto = await gerarListaTexto(
      partida.id,
      partida.max_players,
      dataHoje,
    );

    if (vagasRestantes === 0) {
      texto += `\n🔥 Lista cheia! Mande *!eu ${partida.numero_lobby}* para ir pro banco de reservas.`;
    } else {
      texto += `\n${vagasRestantes} vaga${vagasRestantes > 1 ? "s" : ""} restante${vagasRestantes > 1 ? "s" : ""}! Mande *!eu ${partida.numero_lobby}* para entrar.`;
    }

    if (!partida.horario && partida.data_criacao) {
      const dataCriacao = new Date(partida.data_criacao).getTime();
      const idadeMs = agora - dataCriacao;

      if (idadeMs >= LIMITE_MS) {
        const horas = Math.floor(idadeMs / (60 * 60 * 1000));
        texto += `\n\n⏰ *Essa lobby tá aberta há ${horas}h sem horário definido.*\nUse *!horario HH:mm* para marcar ou *!cancelar* para liberar a fila.`;
      }
    }

    await chat.sendMessage(texto);
  }
}

async function comandos({ chat, groupId }) {
  const linhas = [
    "🤖 *COMANDOS DO BOT* 🤖",
    "",
    "🎮 *Criação de Partidas:*",
    "*!lobby [hora]* - Cria fila para 5 jogadores.",
    "*!lobby [DD/MM] [hora]* - Agenda fila para uma data futura (máx. 7 dias).",
    "*!mix [hora]* - Cria um 5x5 para 10 jogadores.",
    "*!mix [DD/MM] [hora]* - Agenda um 5x5 para uma data futura (máx. 7 dias).",
    "",
    "👤 *Interação:*",
    "*!eu* - Entra na lista.",
    "*!sair* - Sai da lista.",
    "*!passarvaga @jogador* - Passa sua vaga de titular.",
    "*!status* - Mostra as listas atuais.",
    "*!nick [nome]* - Muda seu nome.",
    "*!silenciar* - Não receberá notificações.",
    "*!notificar* - Reativa as notificações.",
    "*!discord* - Consulta o discord do grupo.",
    "*!jogos* - Consulta os jogos de CS2 do dia.",
    "*!jogosbr* - Consulta os jogos de times brasileiros do dia.",
    "*!resultados* - Consulta os resultados dos jogos do dia.",
    "*!resultadosbr* - Consulta os resultados dos jogos brasileiros do dia.",
    "*!novidades* - Mostra a última atualização oficial do CS2 (Patch Notes).",
    "*!aliados* - Mostra a última atualização do Aliados Gaming.",
    "*!config <jogador>* - Configurações de periféricos/crosshair de um pro (ex: !config fallen).",
  ];

  if (await cs2PanelService.isGrupoAliados(groupId)) {
    linhas.push(
      "",
      "🏆 *Aliados Gaming (Server & Stats):*",
      "*!perfil [nick ou @jogador]* - Estatísticas, ELO, Level e forma.",
      "*!x1 <nick1> <nick2>* - Duelo comparativo + histórico direto.",
      "*!ranking [elo|rating|kd|adr|hs|mvp|winrate]* - Top 10 da temporada.",
      "*!zoeira* - Ranking da Zoeira (5 melhores e 5 piores).",
      "*!ultimojogo* - Placar, scoreboard, MVP e demo da última partida.",
      "*!partida [ID]* - Lista IDs recentes ou abre o scoreboard de uma partida.",
      "*!mapas [nick|server]* - Melhores/piores mapas do jogador ou do servidor.",
      "*!carrasco [nick ou @jogador]* - Maiores carrascos e fregueses.",
      "*!parceiro [nick ou @jogador]* - Melhores parceiros e maiores zicas.",
      "*!times [lobby]* - Sugestão de times balanceados (ELO + FACEIT/GC/MM).",
      "*!faceit [1-10]* - Puxa seu Level FACEIT automático pela Steam ou registra manual.",
      "*!gc <1-21>* / *!mm <pontos>* - Cadastra sua patente GC ou Premier p/ calibrar o !times.",
      "*!patentes* - Lista as patentes da galera usadas na calibração.",
      "*!setpatente @jogador <gc|faceit|mm|destravar> [valor]* - (Admin) corrige/trava patente.",
      "*!presencial [ano|nick]* - Lista de campeões e edições da IEM Saint White.",
      "*!server* - Status ao vivo do servidor CS2 e comando connect.",
    );
  }

  linhas.push(
    "",
    "⚙️ *Gerenciamento:*",
    "*!horario [hora]* - Atualiza o horário.",
    "*!titulo [nome]* - Atualiza o título.",
    "*!start* - Fecha a lista e pontua titulares.",
    "*!cancelar* - Derruba a lista.",
    "*!complete <nick>* - Adiciona um complete na lista.",
    "*!kick [posição/nick]* - Remove jogador ou complete.",
    "*!setdiscord [link]* - Adiciona o link do Discord.",
  );

  await chat.sendMessage(linhas.join("\n"));
}

async function silenciar({ msg, senderId }) {
  await jogadorService.silenciarJogador(senderId);
  await msg.reply(
    "🔕 *Notificações desativadas!*\nVocê não será marcado em novas lobbies.\nPara voltar, mande *!notificar*.",
  );
}

async function notificar({ msg, senderId }) {
  await jogadorService.notificarJogador(senderId);
  await msg.reply(
    "🔔 *Notificações ativadas!*\nVocê voltará a ser marcado nas novas lobbies. Bora pro jogo!",
  );
}

module.exports = { meunick, status, comandos, silenciar, notificar };
