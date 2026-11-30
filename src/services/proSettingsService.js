'use strict';

/**
 * proSettingsService.js
 *
 * Busca as configurações de periféricos e crosshair de jogadores profissionais
 * de CS2 no site prosettings.net/lists/cs2/{slug}/.
 *
 * Estratégia anti-Cloudflare:
 *   1. Primeira tentativa com axios + headers de browser realistas.
 *   2. Se receber 403 / HTML de challenge → retorna erro amigável com link direto.
 *
 * Cache: SQLite (tabela `config`) com TTL de 24h, chave `prosettings_cache_{slug}`.
 */

const axios = require('axios');
const cheerio = require('cheerio');
const { getDb } = require('../database');

// ─── Constantes ────────────────────────────────────────────────────────────────
const BASE_URL = 'https://prosettings.net/lists/cs2/';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const REQUEST_TIMEOUT_MS = 15_000;

// Headers que imitam um browser real (mitiga o WAF básico do Cloudflare)
const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Accept':
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  'Accept-Encoding': 'gzip, deflate, br',
  'DNT': '1',
  'Connection': 'keep-alive',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Cache-Control': 'max-age=0',
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Normaliza o nome/slug digitado pelo usuário para o formato usado na URL.
 * Ex: "FalleN", "fallen br", "s1mple!" → "fallen", "fallen-br", "s1mple"
 */
function normalizarSlug(entrada) {
  return entrada
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')   // remove chars especiais
    .replace(/\s+/g, '-')            // espaço → hífen
    .replace(/-+/g, '-')             // hífens duplos
    .replace(/^-|-$/g, '');          // remove hífens nas pontas
}

/**
 * Lê linha limpa de texto de um elemento cheerio.
 */
function textoLimpo($, seletor, contexto) {
  return $(seletor, contexto).first().text().trim().replace(/\s+/g, ' ') || '—';
}

// ─── Cache ─────────────────────────────────────────────────────────────────────

async function lerCache(slug) {
  try {
    const db = getDb();
    const chave = `prosettings_cache_${slug}`;
    const row = await db.get('SELECT valor FROM config WHERE chave = ?', [chave]);
    if (!row) return null;

    const payload = JSON.parse(row.valor);
    if (Date.now() - payload.ts > CACHE_TTL_MS) return null; // expirado

    return payload.dados;
  } catch {
    return null;
  }
}

async function salvarCache(slug, dados) {
  try {
    const db = getDb();
    const chave = `prosettings_cache_${slug}`;
    const valor = JSON.stringify({ ts: Date.now(), dados });
    await db.run(
      'INSERT OR REPLACE INTO config (chave, valor) VALUES (?, ?)',
      [chave, valor]
    );
  } catch (err) {
    console.warn('[proSettings] Erro ao salvar cache:', err.message);
  }
}

// ─── Parsing ───────────────────────────────────────────────────────────────────

/**
 * Detecta se o HTML retornado é uma página de challenge do Cloudflare.
 */
function ehPaginaCloudflare(html) {
  if (!html || html.length < 500) return true;
  const lower = html.toLowerCase();
  return (
    lower.includes('just a moment') ||
    lower.includes('cf-browser-verification') ||
    lower.includes('challenge-platform') ||
    lower.includes('ray id') ||
    lower.includes('checking your browser')
  );
}

/**
 * Tenta extrair um valor de tabela procurando o rótulo na primeira coluna.
 * Suporta tanto <table> quanto listas de definição <dl>.
 */
function extrairCampoTabela($, secao, label) {
  let valor = null;

  // Busca em <tr> onde o <th> ou primeiro <td> contém o label
  $('tr', secao).each((_, tr) => {
    const cells = $('th, td', tr);
    const titulo = cells.first().text().trim().toLowerCase();
    if (titulo.includes(label.toLowerCase())) {
      valor = cells.eq(1).text().trim() || cells.last().text().trim();
      return false; // break
    }
  });

  if (!valor) {
    // Fallback: procura qualquer elemento com data-label ou aria-label
    $(`[data-label*="${label}" i], [aria-label*="${label}" i]`, secao).each((_, el) => {
      valor = $(el).text().trim();
      return false;
    });
  }

  return valor && valor !== '' ? valor : '—';
}

/**
 * Faz o parse do HTML da página do jogador e extrai as configurações.
 */
function parsearPagina(html, slug, url) {
  const $ = cheerio.load(html);

  // Nome real do jogador (título da página)
  const nomeReal =
    $('h1').first().text().trim() ||
    $('title').text().split('|')[0].trim() ||
    slug;

  // ── Mouse ──────────────────────────────────────────────────────────────────
  // prosettings usa uma tabela com th "DPI", "Sensitivity", etc.
  const secaoMouse = $('h2, h3').filter((_, el) =>
    $(el).text().toLowerCase().includes('mouse')
  ).first().parent();

  const dpi        = extrairCampoTabela($, secaoMouse, 'dpi');
  const sens       = extrairCampoTabela($, secaoMouse, 'sensitivity');
  const edpi       = extrairCampoTabela($, secaoMouse, 'edpi');
  const polling    = extrairCampoTabela($, secaoMouse, 'polling');
  const rawInput   = extrairCampoTabela($, secaoMouse, 'raw input');
  const accel      = extrairCampoTabela($, secaoMouse, 'acceleration');
  const zoomSens   = extrairCampoTabela($, secaoMouse, 'zoom sensitivity');

  // ── Crosshair ──────────────────────────────────────────────────────────────
  const secaoCross = $('h2, h3').filter((_, el) =>
    $(el).text().toLowerCase().includes('crosshair')
  ).first().parent();

  const crossStyle  = extrairCampoTabela($, secaoCross, 'style');
  const crossSize   = extrairCampoTabela($, secaoCross, 'size');
  const crossGap    = extrairCampoTabela($, secaoCross, 'gap');
  const crossColor  = extrairCampoTabela($, secaoCross, 'color');
  const crossAlpha  = extrairCampoTabela($, secaoCross, 'alpha');
  const crossThick  = extrairCampoTabela($, secaoCross, 'thickness');

  // Código do crosshair (campo especial — costuma ser uma string longa)
  let crossCode = extrairCampoTabela($, secaoCross, 'crosshair code');
  if (crossCode === '—') crossCode = extrairCampoTabela($, secaoCross, 'code');

  // ── Vídeo ──────────────────────────────────────────────────────────────────
  const secaoVideo = $('h2, h3').filter((_, el) =>
    $(el).text().toLowerCase().includes('video') ||
    $(el).text().toLowerCase().includes('vídeo')
  ).first().parent();

  const resolucao  = extrairCampoTabela($, secaoVideo, 'resolution');
  const aspecto    = extrairCampoTabela($, secaoVideo, 'aspect ratio');
  const scaling    = extrairCampoTabela($, secaoVideo, 'scaling');

  // ── Viewmodel ──────────────────────────────────────────────────────────────
  const secaoVM = $('h2, h3').filter((_, el) =>
    $(el).text().toLowerCase().includes('viewmodel')
  ).first().parent();

  const vmFov    = extrairCampoTabela($, secaoVM, 'fov');
  const vmOffset = extrairCampoTabela($, secaoVM, 'offset');
  const vmArms   = extrairCampoTabela($, secaoVM, 'arm');

  return {
    nome: nomeReal,
    url,
    mouse: { dpi, sens, edpi, polling, rawInput, accel, zoomSens },
    crosshair: { style: crossStyle, size: crossSize, gap: crossGap, color: crossColor, alpha: crossAlpha, thickness: crossThick, code: crossCode },
    video: { resolucao, aspecto, scaling },
    viewmodel: { fov: vmFov, offset: vmOffset, arms: vmArms },
  };
}

// ─── Formatação para WhatsApp ──────────────────────────────────────────────────

function formatarParaWhatsApp(cfg) {
  const linhas = [
    `🎯 *${cfg.nome} — CS2 Pro Settings*`,
    `🔗 ${cfg.url}`,
    '',
    '🖱️ *Mouse*',
    `  DPI: *${cfg.mouse.dpi}*  |  Sens: *${cfg.mouse.sens}*  |  eDPI: *${cfg.mouse.edpi}*`,
    `  Polling Rate: *${cfg.mouse.polling}*  |  Raw Input: *${cfg.mouse.rawInput}*`,
    `  Aceleração: *${cfg.mouse.accel}*  |  Zoom Sens: *${cfg.mouse.zoomSens}*`,
    '',
    '➕ *Crosshair*',
    `  Style: *${cfg.crosshair.style}*  |  Size: *${cfg.crosshair.size}*  |  Gap: *${cfg.crosshair.gap}*`,
    `  Color: *${cfg.crosshair.color}*  |  Alpha: *${cfg.crosshair.alpha}*  |  Thickness: *${cfg.crosshair.thickness}*`,
  ];

  if (cfg.crosshair.code && cfg.crosshair.code !== '—') {
    linhas.push(`  Code: \`${cfg.crosshair.code}\``);
  }

  linhas.push(
    '',
    '🖥️ *Vídeo*',
    `  Resolução: *${cfg.video.resolucao}*  |  Aspect Ratio: *${cfg.video.aspecto}*  |  Scaling: *${cfg.video.scaling}*`,
    '',
    '👐 *Viewmodel*',
    `  FOV: *${cfg.viewmodel.fov}*  |  Offset: *${cfg.viewmodel.offset}*  |  Arms: *${cfg.viewmodel.arms}*`,
    '',
    '_(Cache de 24h — use !config novamente para atualizar)_'
  );

  return linhas.join('\n');
}

// ─── Função principal ──────────────────────────────────────────────────────────

/**
 * Busca as configurações do jogador.
 *
 * @param {string} entrada - Nome ou slug digitado pelo usuário
 * @param {{ axiosGet?: Function }} deps - Injeção de dependências (para testes)
 * @returns {{ texto: string, erro: boolean }}
 */
async function buscarConfigPro(entrada, deps = {}) {
  const slug = normalizarSlug(entrada);

  if (!slug || slug.length < 2) {
    return {
      texto: '⚠️ Nome inválido. Ex: *!config fallen* ou *!config s1mple*',
      erro: true,
    };
  }

  // 1. Verifica cache
  const cached = await lerCache(slug);
  if (cached) {
    console.log(`[proSettings] Cache hit: ${slug}`);
    return { texto: formatarParaWhatsApp(cached), erro: false };
  }

  const url = `${BASE_URL}${slug}/`;
  const get = deps.axiosGet || ((u, o) => axios.get(u, o));

  // 2. Requisição HTTP
  let html;
  try {
    const resp = await get(url, {
      headers: BROWSER_HEADERS,
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 5,
      responseType: 'text',
    });
    html = typeof resp === 'string' ? resp : resp.data;
  } catch (err) {
    const status = err.response?.status;

    if (status === 404) {
      return {
        texto:
          `❌ Jogador *${slug}* não encontrado em prosettings.net.\n` +
          `Verifique o nome e tente novamente.\n` +
          `🔗 Lista completa: https://prosettings.net/lists/cs2/`,
        erro: true,
      };
    }

    if (status === 403 || status === 503) {
      return {
        texto:
          `🛡️ O prosettings.net bloqueou a requisição (Cloudflare).\n` +
          `Acesse diretamente: ${url}`,
        erro: true,
      };
    }

    console.error('[proSettings] Erro na requisição:', err.message);
    return {
      texto: `❌ Não foi possível buscar as configs de *${slug}* agora. Tente em alguns minutos.`,
      erro: true,
    };
  }

  // 3. Verifica challenge page
  if (ehPaginaCloudflare(html)) {
    return {
      texto:
        `🛡️ O prosettings.net exibiu uma página de verificação (Cloudflare).\n` +
        `Acesse diretamente: ${url}`,
      erro: true,
    };
  }

  // 4. Parse
  let dados;
  try {
    dados = parsearPagina(html, slug, url);
  } catch (err) {
    console.error('[proSettings] Erro no parse:', err.message);
    return {
      texto: `❌ Não consegui ler os dados da página de *${slug}*. O site pode ter mudado de layout.`,
      erro: true,
    };
  }

  // 5. Salva cache e retorna
  await salvarCache(slug, dados);

  return { texto: formatarParaWhatsApp(dados), erro: false };
}

// ─── Exports ───────────────────────────────────────────────────────────────────
module.exports = {
  buscarConfigPro,
  normalizarSlug,     // exportado para testes
  parsearPagina,      // exportado para testes
  formatarParaWhatsApp, // exportado para testes
  _internals: { ehPaginaCloudflare, extrairCampoTabela }, // para testes unitários
};
