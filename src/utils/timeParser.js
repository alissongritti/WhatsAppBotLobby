/**
 * Parseia uma string de horário e retorna "HH:mm" ou null.
 *
 * Formatos aceitos:
 *   "20h", "20h30", "20:30", "20:30h", "9", "9h", "9:05", "0h", "23:59"
 *   "12:15" (o caso que gerou o bug — hora no meio do título)
 */
function parseHorario(texto) {
  if (!texto) return null;

  let limpo = texto.toLowerCase().trim();

  // Remove sufixos de hora para normalizar
  limpo = limpo.replace(/horas?|hrs?|hs|h/g, ":").replace(/min/g, "");

  // Remove ":" trailing
  if (limpo.endsWith(":")) limpo = limpo.slice(0, -1);

  const regex = /^([01]?[0-9]|2[0-3])(?:[:]?([0-5][0-9]))?$/;
  const match = limpo.match(regex);
  if (!match) return null;

  const hora = parseInt(match[1], 10);
  const minuto = match[2] ? parseInt(match[2], 10) : 0;

  return `${hora.toString().padStart(2, "0")}:${minuto.toString().padStart(2, "0")}`;
}

/**
 * Parseia uma string de data e retorna "DD/MM" ou null.
 *
 * Formatos aceitos:
 *   "10/05", "10-05", "10.05", "10/5", "1/5"
 */
function parseData(texto) {
  if (!texto) return null;

  const limpo = texto.trim();
  const match = limpo.match(/^([0-2]?[0-9]|3[01])[\/\-\.](0?[1-9]|1[0-2])$/);
  if (!match) return null;

  const dia = match[1].padStart(2, "0");
  const mes = match[2].padStart(2, "0");

  return `${dia}/${mes}`;
}

function ehUnidadeHora(token) {
  return /^(?:horas?|hrs?|hs|h)$/i.test(String(token || "").trim());
}

function ehPreposicaoHora(token) {
  return /^(?:[àa]s?)$/i.test(String(token || "").trim());
}

function ehHorarioExplicito(token) {
  const limpo = String(token || "").trim();
  return /[:h]|hrs?|horas?/i.test(limpo) && Boolean(parseHorario(limpo));
}

/**
 * Varre TODOS os tokens do parâmetro procurando data e hora em qualquer posição,
 * mantendo o texto completo no título quando o usuário informa um nome para a lobby/mix
 * (ex.: "!mix Mix de Natal as 20 horas" extrai horario="20:00" e mantém "MIX DE NATAL AS 20 HORAS").
 *
 * Se o usuário informar apenas data/horário (ex.: "!mix 20h" ou "!mix 25/12 20h"),
 * retorna tituloTokens=[] para usar o título padrão ("MIX 5X5" / "LOBBY").
 *
 * Retorna: { data, horario, tituloTokens }
 */
function parseDateHorario(parametro) {
  if (!parametro) return { data: null, horario: null, tituloTokens: [] };

  const tokens = String(parametro).trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { data: null, horario: null, tituloTokens: [] };

  let data = null;
  let dataIdx = -1;
  let horario = null;
  let horaIdx = -1;
  let horaUnitIdx = -1;

  // 1. Procura data (DD/MM)
  for (let i = 0; i < tokens.length; i++) {
    const d = parseData(tokens[i]);
    if (d) {
      data = d;
      dataIdx = i;
      break;
    }
  }

  // 2. Procura horário explícito primeiro ("20h", "20:30", "20h30", "20 horas")
  for (let i = 0; i < tokens.length; i++) {
    if (i === dataIdx) continue;
    if (ehHorarioExplicito(tokens[i])) {
      horario = parseHorario(tokens[i]);
      horaIdx = i;
      break;
    }
    if (i + 1 < tokens.length && ehUnidadeHora(tokens[i + 1])) {
      const h = parseHorario(tokens[i]);
      if (h) {
        horario = h;
        horaIdx = i;
        horaUnitIdx = i + 1;
        break;
      }
    }
  }

  // 3. Fallback: número solto representando hora (ex.: "!mix 20" ou "!mix 25/12 21")
  if (!horario) {
    for (let i = 0; i < tokens.length; i++) {
      if (i === dataIdx) continue;
      const h = parseHorario(tokens[i]);
      if (h) {
        horario = h;
        horaIdx = i;
        break;
      }
    }
  }

  // Verifica se existe texto real de título além da data/horário (e conectores como "as"/"horas")
  const tokensTextoReal = tokens.filter((tok, idx) => {
    if (idx === dataIdx || idx === horaIdx || idx === horaUnitIdx) return false;
    if (horaIdx !== -1 && idx === horaIdx - 1 && ehPreposicaoHora(tok)) {
      return false;
    }
    return true;
  });

  // Se há texto de título, preserva todos os tokens originais (incluindo o horário no título)
  const tituloTokens = tokensTextoReal.length > 0 ? [...tokens] : [];

  return { data, horario, tituloTokens };
}

/**
 * Valida se a data DD/MM é hoje ou futura, tratando viradas de ano.
 */
function dataEFutura(ddmm) {
  if (!ddmm) return false;
  const [dia, mes] = ddmm.split("/").map(Number);
  const agora = new Date();
  const ano = agora.getFullYear();

  let alvo = new Date(ano, mes - 1, dia);
  if (alvo < new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())) {
    alvo = new Date(ano + 1, mes - 1, dia);
  }

  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return alvo >= hoje;
}

/**
 * Retorna a data atual no formato DD/MM.
 */
function dataDeHoje() {
  const agora = new Date();
  return `${agora.getDate().toString().padStart(2, "0")}/${(agora.getMonth() + 1).toString().padStart(2, "0")}`;
}

/**
 * Calcula a diferença em dias até a data alvo (0 = hoje).
 */
function diasAteData(ddmm) {
  if (!ddmm) return 0;
  const [dia, mes] = ddmm.split("/").map(Number);
  const agora = new Date();
  const ano = agora.getFullYear();

  let alvo = new Date(ano, mes - 1, dia);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());

  if (alvo < hoje) alvo = new Date(ano + 1, mes - 1, dia);

  return Math.round((alvo - hoje) / (1000 * 60 * 60 * 24));
}

const HORA_LIBERACAO_COMPLETE_ALIADOS = 15;

/**
 * Regra do grupo Aliados para completes:
 * - Completes são liberados a partir das 15h00 do dia do jogo, independente do
 *   horário em que a lista foi criada.
 * - Antes das 15h00 (ou em lobbies agendadas para dias futuros), !complete fica
 *   bloqueado para garantir prioridade exclusiva ao grupo.
 * - Uma vez liberado (>= 15h), completes titulares ficam protegidos contra
 *   substituição automática no !eu.
 */
function verificarRegraCompleteAliados(partida, agora = new Date()) {
  const ddmmHoje = `${agora.getDate().toString().padStart(2, "0")}/${(agora.getMonth() + 1).toString().padStart(2, "0")}`;

  if (partida?.data_partida && partida.data_partida !== ddmmHoje) {
    const [dia, mes] = String(partida.data_partida).split("/").map(Number);
    if (!isNaN(dia) && !isNaN(mes)) {
      const hoje = new Date(
        agora.getFullYear(),
        agora.getMonth(),
        agora.getDate(),
      );
      let alvo = new Date(agora.getFullYear(), mes - 1, dia);
      if (alvo < hoje) alvo = new Date(agora.getFullYear() + 1, mes - 1, dia);
      if (alvo > hoje) {
        return {
          liberado: false,
          motivo: "dia_futuro",
          horaLiberacao: HORA_LIBERACAO_COMPLETE_ALIADOS,
        };
      }
    }
  }

  const liberado = agora.getHours() >= HORA_LIBERACAO_COMPLETE_ALIADOS;
  return {
    liberado,
    motivo: liberado ? "liberado_15h" : "antes_15h",
    horaLiberacao: HORA_LIBERACAO_COMPLETE_ALIADOS,
  };
}

module.exports = {
  parseHorario,
  parseData,
  parseDateHorario,
  dataEFutura,
  dataDeHoje,
  diasAteData,
  HORA_LIBERACAO_COMPLETE_ALIADOS,
  verificarRegraCompleteAliados,
};