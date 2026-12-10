const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const { parseMessage } = require("./utils/messageParser");
const router = require("./commands/index");
const { iniciarCronJobs } = require("./utils/cronJobs");
const {
  isGrupoAutorizado,
  autorizarGrupo,
} = require("./services/grupoService");
const { ehSuperAdmin } = require("./services/adminService");
const { iniciarMonitoramentoAliados } = require("./services/aliadosUpdates");
const { iniciarMonitoramentoPosJogo } = require("./services/cs2PanelService");

const ADMIN_WA_ID = process.env.ADMIN_WA_ID;

const gruposJaNotificados = new Set();

let client;

function getClient() {
  if (!client) throw new Error("Client WhatsApp não inicializado.");
  return client;
}

/**
 * Workaround para bug do whatsapp-web.js com versões recentes do WhatsApp Web:
 * processMediaData() retorna um model cujo __x_id/id undefined sobrescreve
 * message.id (newMsgKey) ao fazer spread em WWebJS.sendMessage.
 */
async function aplicarPatchMidiaWWeb(waClient) {
  try {
    if (!waClient?.pupPage) return;
    const aplicado = await waClient.pupPage.evaluate(() => {
      if (
        !window.WWebJS ||
        typeof window.WWebJS.processMediaData !== "function"
      ) {
        return false;
      }
      if (window.WWebJS._mediaIdPatched) return true;

      const originalProcessMediaData = window.WWebJS.processMediaData;
      window.WWebJS.processMediaData = async (...args) => {
        const mediaData = await originalProcessMediaData(...args);
        if (!mediaData || typeof mediaData !== "object") return mediaData;

        const plain = {
          ...mediaData,
          ...(typeof mediaData.toJSON === "function" ? mediaData.toJSON() : {}),
        };
        delete plain.id;
        delete plain.__x_id;
        if (mediaData.preview !== undefined) plain.preview = mediaData.preview;
        return plain;
      };
      window.WWebJS._mediaIdPatched = true;
      return true;
    });
    if (aplicado) {
      console.log("🩹 Patch de envio de mídia do WhatsApp Web aplicado.");
    }
  } catch (err) {
    console.warn("⚠️ Não foi possível aplicar patch de mídia:", err.message);
  }
}

function initBot() {
  client = new Client({
    authStrategy: new LocalAuth(),
    authTimeoutMs: 120000,
    puppeteer: {
      headless: "new",
      protocolTimeout: 180000,
      bypassCSP: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-first-run",
        "--no-zygote",
        "--disable-extensions",
        "--disable-component-update",
      ],
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    },
  });

  client.on("qr", (qr) => {
    console.log("Escaneie o QR Code abaixo com seu WhatsApp:");
    qrcode.generate(qr, { small: true });
  });

  // ─── EVENTOS DE MONITORAMENTO DE SESSÃO ─────────────────────────────────────
  client.on("authenticated", () => {
    console.log("🔐 Autenticado com sucesso! Sincronizando mensagens...");
  });

  client.on("auth_failure", (msg) => {
    console.error("❌ Falha na autenticação do WhatsApp Web:", msg);
  });

  client.on("loading_screen", (percent, message) => {
    console.log(`⏳ Carregando WhatsApp Web: ${percent}% - ${message}`);
  });

  client.on("disconnected", (reason) => {
    console.warn("⚠️ Bot desconectado:", reason);
  });

  client.on("ready", async () => {
    console.log("✅ Bot tá ON e pronto pro jogo!");
    await aplicarPatchMidiaWWeb(client);
    iniciarCronJobs(client);
    console.log("⏰ Alarme da Hora H ativado com sucesso!");
    iniciarMonitoramentoAliados(client);
    iniciarMonitoramentoPosJogo(client);
  });

  client.on("message", async (msg) => {
    // 1. FILTRO DE SEGURANÇA INICIAL
    if (!msg || !msg.from || msg.isStatus || msg.fromMe || !msg.body) return;

    // 2. Ignora mensagens antigas (mais de 30 min)
    const tempoAtual = Math.floor(Date.now() / 1000);
    const idadeDaMensagem = tempoAtual - (msg.timestamp || 0);
    if (idadeDaMensagem > 1800) return;

    try {
      // 3. Extração segura de IDs e remetente
      const isGroup = msg.from.endsWith("@g.us");
      const groupId = msg.from;

      const rawSender = isGroup ? msg.author || msg.from : msg.from;
      if (!rawSender) return;

      const senderId = rawSender.includes("@")
        ? rawSender
        : `${rawSender}@c.us`;

      // 4. Fallback seguro para o objeto Chat
      let chat;
      try {
        chat = await msg.getChat();
      } catch (e) {
        chat = {
          id: { _serialized: groupId },
          isGroup: isGroup,
          name: isGroup ? "Grupo CS2" : "Privado",
          sendMessage: (text, options) =>
            client.sendMessage(groupId, text, options),
        };
      }

      // ─── 1. DM — owner e superadmins têm acesso ──────────────────────────────
      if (!isGroup) {
        const isOwner = senderId === ADMIN_WA_ID;
        const isSuperAdmin = isOwner ? true : await ehSuperAdmin(senderId);

        if (!isOwner && !isSuperAdmin) {
          return; // Ignora DM de estranhos sem logar nada
        }

        const context = await parseMessage(msg, chat);
        if (!context) return; // Não é comando, ignora

        console.log("🚀 Executando comando na DM...");
        await router({
          ...context,
          nomeGrupo: "Privado",
          isGroup: false,
          isOwner,
          isSuperAdmin,
          client,
        });
        return;
      }

      // ─── 2. FILTRO BARATO: É um comando válido? ──────────────────────────────
      const context = await parseMessage(msg, chat);
      if (!context) return; // Não é comando (ex: conversa normal do grupo)

      // ─── 3. FILTRO CARO: O grupo tem autorização? ───────────────────────────
      const autorizado = await isGrupoAutorizado(groupId);

      if (!autorizado) {
        console.log(
          `🚨 Grupo NÃO autorizado: ${chat.name || groupId} (${groupId})`,
        );

        if (ADMIN_WA_ID && !gruposJaNotificados.has(groupId)) {
          gruposJaNotificados.add(groupId);
          try {
            // Usa o ADMIN_WA_ID configurado no .env para notificar na DM do Admin
            const adminDestination = ADMIN_WA_ID.includes("@")
              ? ADMIN_WA_ID
              : `${ADMIN_WA_ID}@c.us`;

            await client.sendMessage(
              adminDestination,
              `🚨 *Tentativa de uso não autorizado!*\n\n` +
                `📍 *Grupo:* ${chat.name || "Sem Nome"}\n` +
                `🔑 *ID:* \`${groupId}\`\n\n` +
                `Para liberar, responda nesta DM:\n*!aprovar ${groupId}*`,
            );
            console.log(
              `📩 Notificação enviada ao Admin sobre o grupo ${groupId}`,
            );
          } catch (e) {
            console.error("⚠️ Erro ao notificar admin:", e.message);
          }
        }
        return;
      }

      // ─── 4. Verifica se é owner / superadmin ─────────────────────────────────
      const isOwner = senderId === ADMIN_WA_ID;
      const isSuperAdmin = isOwner ? true : await ehSuperAdmin(senderId);

      // ─── 5. Execução do Comando ──────────────────────────────────────────────
      console.log(
        `🚀 Executando comando [${context.comando}] no grupo: ${chat.name || groupId}`,
      );

      await router({
        ...context,
        nomeGrupo: chat.name || groupId,
        isGroup: true,
        isOwner,
        isSuperAdmin,
        client,
      });
    } catch (err) {
      console.error(
        "⚠️ Erro ao processar mensagem:",
        err?.stack || err?.message || err,
      );
    }
  });

  if (!ADMIN_WA_ID) {
    console.warn(
      "⚠️ ADMIN_WA_ID não definido! Aprovação de grupos desativada.",
    );
  }

  client.initialize();
}
async function shutdown(signal) {
  console.log(
    `\n🛑 Recebido ${signal}. Encerrando WhatsApp Web graciosamente...`,
  );
  try {
    if (client) {
      await client.destroy();
      console.log("✅ Cliente destruído com sucesso.");
    }
  } catch (err) {
    console.error("⚠️ Erro ao destruir cliente:", err.message);
  } finally {
    process.exit(0);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = { initBot, getClient };
