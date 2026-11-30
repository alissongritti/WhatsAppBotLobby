const jogadorService = require("../services/jogadorService");

function filtrarIdsMencionaveis(itens = []) {
  return itens
    .map((item) => {
      if (!item) return null;
      if (typeof item === "string") return item;
      if (item.is_complete === 1) return null;
      return item.jogador_id || null;
    })
    .filter((id) => typeof id === "string" && id.length > 0 && !id.startsWith("complete_"));
}

async function marcarTodos(chat, mensagem) {
  // 1. Pega o ID de absolutamente todo mundo que está no grupo
  const todosIds = filtrarIdsMencionaveis(
    (chat.participants || []).map((p) => p?.id?._serialized),
  );

  // 2. Puxa do banco de dados a "lista negra" de quem deu !silenciar
  const silenciados = await jogadorService.getSilenciados();

  // 3. Filtra a lista: só mantém quem NÃO está na lista de silenciados
  const mentionsIds = todosIds.filter((id) => !silenciados.includes(id));

  // 4. Envia a mensagem. O texto vai com "@todos" escrito, mas o WhatsApp
  // só vai apitar/notificar os IDs que sobraram na array 'mentionsIds'
  await chat.sendMessage(`${mensagem}\n\n@todos`, { mentions: mentionsIds });
}

async function mencionarJogadores(chat, mensagem, jogadoresIds) {
  const mentionsIds = filtrarIdsMencionaveis(jogadoresIds);
  if (mentionsIds.length === 0) {
    await chat.sendMessage(mensagem);
    return;
  }
  // Essa aqui é a função cirúrgica (usada pra chamar suplentes ou confirmar horário)
  await chat.sendMessage(mensagem, { mentions: mentionsIds });
}

module.exports = { marcarTodos, mencionarJogadores, filtrarIdsMencionaveis };