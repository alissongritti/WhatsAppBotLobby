const Parser = require("rss-parser");
const cheerio = require("cheerio");
const { getDb } = require("../database");
const { GoogleGenerativeAI } = require("@google/generative-ai");

// Inicializa o parser com timeout para evitar travar o cron
const parser = new Parser({ timeout: 15000 });
const CS2_RSS_URL = "https://steamcommunity.com/games/csgo/rss/";

const MODELOS_GEMINI = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];
const MAX_CHARS_ENTRADA_IA = 12000;
const MAX_CHARS_FALLBACK = 900;
const TENTATIVAS_POR_MODELO = 2;
const BACKOFF_BASE_MS = 1000;

// Verificação de debug no log do PM2
console.log(
  "🔑 Status da Chave Gemini:",
  process.env.GEMINI_API_KEY ? "CARREGADA" : "UNDEFINED VAZIO",
);

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extrairTextoLimpo(item) {
  const conteudoHtml =
    item?.["content:encoded"] ||
    item?.content ||
    item?.summary ||
    item?.contentSnippet ||
    "";

  if (!conteudoHtml) return "";

  const htmlComQuebras = String(conteudoHtml)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<\/li>/gi, "");

  const $ = cheerio.load(htmlComQuebras);
  return $.text()
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function montarFallbackLegivel(titulo, textoPuro, dataPub, link, motivo = true) {
  let trecho = "";
  if (textoPuro) {
    if (textoPuro.length > MAX_CHARS_FALLBACK) {
      const cortado = textoPuro.slice(0, MAX_CHARS_FALLBACK);
      const ultimaQuebra = cortado.lastIndexOf("\n");
      trecho =
        (ultimaQuebra > 200 ? cortado.slice(0, ultimaQuebra) : cortado).trim() +
        "\n...";
    } else {
      trecho = textoPuro;
    }
  }

  let msg = `🔔 *CS2 UPDATE* 🔔\n📋 *${titulo}*\n📅 ${dataPub}`;
  if (trecho) {
    msg += `\n\n${trecho}`;
  }
  if (motivo) {
    msg += `\n\n⚠️ _Resumo automático indisponível no momento — notas originais acima._`;
  }
  if (link) {
    msg += `\n🔗 ${link}`;
  }
  return msg;
}

function ehErroPermanenteModelo(err) {
  const msg = String(err?.message || "").toLowerCase();
  const status = err?.status;
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return true;
  }
  return (
    msg.includes("api key") ||
    msg.includes("not found") ||
    msg.includes("is not supported")
  );
}

// ─── O Cérebro (Integração com Gemini) ────────────────────────────────────────

async function resumirComIA(
  titulo,
  textoPuro,
  dataPub,
  link,
  {
    criarClienteGemini = (apiKey) => new GoogleGenerativeAI(apiKey),
    sleep = esperar,
  } = {},
) {
  if (!textoPuro) {
    return {
      texto: montarFallbackLegivel(titulo, "", dataPub, link, false),
      sucessoIA: true,
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("⚠️ GEMINI_API_KEY ausente. Usando fallback sem IA.");
    return {
      texto: montarFallbackLegivel(titulo, textoPuro, dataPub, link, true),
      sucessoIA: false,
    };
  }

  const textoLimitado =
    textoPuro.length > MAX_CHARS_ENTRADA_IA
      ? `${textoPuro.slice(0, MAX_CHARS_ENTRADA_IA)}\n...(conteúdo truncado)`
      : textoPuro;

  const prompt = `Você é um jogador experiente de Counter-Strike 2.
A Valve lançou as seguintes notas de atualização (patch notes) em inglês:

TÍTULO: ${titulo}
CONTEÚDO: ${textoLimitado}

Sua tarefa:
1. Faça um resumo direto ao ponto em português do Brasil.
2. Use uma lista com emojis (🔫, 💰, 📍) no início das linhas.
3. NUNCA misture negrito com itálico na mesma palavra ou frase.
4. Para destacar palavras, use APENAS o negrito simples do WhatsApp: *palavra*.
5. Evite usar dois ou três asteriscos juntos (ex: ** ou ***). Use sempre apenas um asterisco de cada lado para negrito: *exemplo*.

🔔 *CS2 UPDATE* 🔔
📋 *[Escreva o Título Traduzido/Adaptado]*
📅 ${dataPub}

[Seus bullet points resumidos aqui]

🔗 ${link}`;

  const genAI = criarClienteGemini(apiKey);
  let ultimoErro = null;

  for (const nomeModelo of MODELOS_GEMINI) {
    const model = genAI.getGenerativeModel({ model: nomeModelo });

    for (let tentativa = 1; tentativa <= TENTATIVAS_POR_MODELO; tentativa++) {
      try {
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const texto = response?.text?.()?.trim();

        if (!texto) {
          throw new Error("Resposta vazia retornada pelo Gemini.");
        }

        return { texto, sucessoIA: true };
      } catch (err) {
        ultimoErro = err;
        console.error(
          `❌ Erro no Gemini (${nomeModelo}, tentativa ${tentativa}/${TENTATIVAS_POR_MODELO}):`,
          err?.message || err,
        );

        if (ehErroPermanenteModelo(err)) {
          break; // Pula imediatamente para o próximo modelo
        }

        if (tentativa < TENTATIVAS_POR_MODELO) {
          await sleep(BACKOFF_BASE_MS * tentativa);
        }
      }
    }
  }

  console.error(
    "❌ Todos os modelos/tentativas do Gemini falharam:",
    ultimoErro?.message || ultimoErro,
  );
  return {
    texto: montarFallbackLegivel(titulo, textoPuro, dataPub, link, true),
    sucessoIA: false,
  };
}

// ─── Banco de Dados ───────────────────────────────────────────────────────────

async function getDadosSalvos() {
  const db = getDb();
  const guidRow = await db.get(
    "SELECT valor FROM config WHERE chave = 'rss_ultimo_guid'",
  );
  const resumoRow = await db.get(
    "SELECT valor FROM config WHERE chave = 'rss_ultimo_resumo'",
  );
  const okRow = await db.get(
    "SELECT valor FROM config WHERE chave = 'rss_ultimo_resumo_ok'",
  );
  return {
    guid: guidRow?.valor ?? null,
    resumo: resumoRow?.valor ?? null,
    resumoOk: okRow ? okRow.valor === "1" : true,
  };
}

async function salvarDados(guid, resumo, sucessoIA = true) {
  const db = getDb();
  const flagOk = sucessoIA ? "1" : "0";
  await db.run(
    "INSERT INTO config (chave, valor) VALUES ('rss_ultimo_guid', ?) ON CONFLICT(chave) DO UPDATE SET valor = ?",
    [guid, guid],
  );
  await db.run(
    "INSERT INTO config (chave, valor) VALUES ('rss_ultimo_resumo', ?) ON CONFLICT(chave) DO UPDATE SET valor = ?",
    [resumo, resumo],
  );
  await db.run(
    "INSERT INTO config (chave, valor) VALUES ('rss_ultimo_resumo_ok', ?) ON CONFLICT(chave) DO UPDATE SET valor = ?",
    [flagOk, flagOk],
  );
}

async function getGruposAutorizados() {
  const db = getDb();
  return db.all(
    `SELECT id_grupo FROM grupos_autorizados
     UNION
     SELECT id_grupo FROM grupos WHERE autorizado = 1`,
  );
}

function formatarDataItem(item) {
  return item?.pubDate
    ? new Date(item.pubDate).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "America/Sao_Paulo",
      })
    : "Hoje";
}

// ─── Funções Públicas ─────────────────────────────────────────────────────────

async function verificarNovaAtualizacao(deps = {}) {
  try {
    const parseUrl = deps.parseURL || ((url) => parser.parseURL(url));
    const feed = await parseUrl(CS2_RSS_URL);
    const item = feed?.items?.[0];
    if (!item) return null;

    const itemGuid = item.guid || item.link || item.title;
    if (!itemGuid) return null;

    const salvos = await getDadosSalvos();
    const ehNovoPatch = itemGuid !== salvos.guid;
    const precisaReprocessarFallback =
      itemGuid === salvos.guid && !salvos.resumoOk;

    if (!ehNovoPatch && !precisaReprocessarFallback) {
      return null;
    }

    const dataPub = formatarDataItem(item);
    const textoPuro = extrairTextoLimpo(item);

    if (ehNovoPatch) {
      console.log("📰 Nova atualização do CS2 detectada. Resumindo...");
      const { texto, sucessoIA } = await resumirComIA(
        item.title,
        textoPuro,
        dataPub,
        item.link,
        deps,
      );
      await salvarDados(itemGuid, texto, sucessoIA);
      return texto;
    }

    // Patch já notificado com fallback: tenta regenerar resumo silenciosamente no cache
    console.log("🔄 Tentando regenerar resumo de patch anterior sem IA...");
    const { texto, sucessoIA } = await resumirComIA(
      item.title,
      textoPuro,
      dataPub,
      item.link,
      deps,
    );
    if (sucessoIA) {
      await salvarDados(itemGuid, texto, true);
    }
    return null;
  } catch (e) {
    console.error("❌ Erro ao verificar RSS:", e.message);
    return null;
  }
}

async function getUltimoResumo(deps = {}) {
  const salvos = await getDadosSalvos();
  if (salvos.resumo && salvos.resumoOk) return salvos.resumo;

  const textoNovo = await verificarNovaAtualizacao(deps);
  if (textoNovo) return textoNovo;

  const atualizado = await getDadosSalvos();
  return atualizado.resumo ?? "😴 Nenhuma atualização encontrada no momento.";
}

module.exports = {
  verificarNovaAtualizacao,
  getUltimoResumo,
  getGruposAutorizados,
  resumirComIA,
  extrairTextoLimpo,
};
