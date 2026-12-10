const fs = require("fs");
const path = require("path");
const { getDb } = require("../database");

const JSON_PATH =
  process.env.ALIADOS_JSON_PATH ||
  path.join(__dirname, "..", "utils", "atu_aliados.json");
const GRUPO_ALIADOS_ID =
  process.env.GRUPO_ALIADOS_ID || "SEU_GRUPO_ALIADOS@g.us";

function formatarMensagemAliados(dados, isAutomatico = false) {
  const atu = dados.ultima_atualizacao;
  const cabecalho = isAutomatico
    ? `🚨 *NOVA ATUALIZAÇÃO NO ALIADOS GAMING!*`
    : `📢 *ÚLTIMA ATUALIZAÇÃO DO ALIADOS GAMING*`;

  let msg = `${cabecalho}\n\n`;
  msg += `🏷️ *Categoria:* ${atu.category} | 📅 *Data:* ${atu.date}\n`;
  msg += `🔥 *${atu.title}*\n\n`;
  msg += `${atu.summary}\n`;

  if (atu.format_info) {
    msg += `\n⚙️ *Como funciona:*\n_${atu.format_info}_\n`;
  }

  if (atu.commands && atu.commands.length > 0) {
    msg += `\n💻 *Comandos Novos:*\n`;
    atu.commands.forEach((c) => {
      msg += `• \`${c.cmd}\` — ${c.desc}\n`;
    });
  }

  if (atu.highlights && atu.highlights.length > 0) {
    msg += `\n✨ *Destaques:*\n`;
    atu.highlights.forEach((h) => {
      msg += `• ${h}\n`;
    });
  }

  msg += `\n🎮 *Conectar no Server:*\n\`${dados.connect}\`\n`;
  msg += `🌐 *Site:* ${dados.site_url}`;

  return msg;
}

function lerJsonAliados() {
  try {
    if (!fs.existsSync(JSON_PATH)) return null;
    const raw = fs.readFileSync(JSON_PATH, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    console.error("❌ Erro ao ler atu_aliados.json:", err.message);
    return null;
  }
}

let monitoramentoIntervalId = null;

async function iniciarMonitoramentoAliados(client) {
  if (process.env.ALIADOS_AUTO_POST !== "true") {
    console.log(
      "ℹ️ Envio automático do !aliados desativado (uso manual apenas).",
    );
    return;
  }

  const db = getDb();

  // Migra valor legado de bot_config (se existir) para a tabela central config
  try {
    const legado = await db.get(
      `SELECT valor FROM bot_config WHERE chave = 'ultimo_id_aliados'`,
    );
    if (legado?.valor) {
      await db.run(
        `INSERT OR IGNORE INTO config (chave, valor) VALUES ('ultimo_id_aliados', ?)`,
        [legado.valor],
      );
    }
  } catch (e) {}

  if (monitoramentoIntervalId) {
    clearInterval(monitoramentoIntervalId);
  }

  monitoramentoIntervalId = setInterval(async () => {
    try {
      const dados = lerJsonAliados();
      if (!dados || !dados.ultima_atualizacao) return;

      const idAtual = String(dados.ultima_atualizacao.id);
      const row = await db.get(
        `SELECT valor FROM config WHERE chave = 'ultimo_id_aliados'`,
      );
      const idSalvo = row ? row.valor : null;

      if (!idSalvo) {
        await db.run(
          `INSERT OR REPLACE INTO config (chave, valor) VALUES ('ultimo_id_aliados', ?)`,
          [idAtual],
        );
        return;
      }

      if (idAtual !== idSalvo) {
        console.log(
          `🆕 Nova atualização do Aliados detectada (ID #${idAtual})! Enviando no grupo...`,
        );
        const mensagem = formatarMensagemAliados(dados, true);

        try {
          await client.sendMessage(GRUPO_ALIADOS_ID, mensagem);
          await db.run(
            `INSERT INTO config (chave, valor) VALUES ('ultimo_id_aliados', ?)
             ON CONFLICT(chave) DO UPDATE SET valor = ?`,
            [idAtual, idAtual],
          );
        } catch (sendErr) {
          console.error(
            "❌ Erro ao enviar update do Aliados no WhatsApp:",
            sendErr,
          );
        }
      }
    } catch (err) {
      console.error("❌ Erro no monitoramento do Aliados:", err);
    }
  }, 2 * 60 * 1000);
}

async function responderComandoAliados({ msg }) {
  const dados = lerJsonAliados();
  if (!dados || !dados.ultima_atualizacao) {
    return msg.reply(
      "⚠️ Não consegui carregar as atualizações do Aliados no momento.",
    );
  }
  const resposta = formatarMensagemAliados(dados, false);
  return msg.reply(resposta);
}

module.exports = {
  iniciarMonitoramentoAliados,
  responderComandoAliados,
};
