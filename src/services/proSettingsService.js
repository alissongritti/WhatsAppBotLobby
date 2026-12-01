'use strict';

/**
 * proSettingsService.js
 *
 * Busca as configurações de periféricos e crosshair de jogadores profissionais
 * de CS2 no site prosettings.net/players/{slug}/.
 *
 * Estratégia anti-Cloudflare + Banco de Dados:
 *   - Persiste na tabela `pro_settings` com TTL de 30 dias (1x por mês sob demanda).
 *   - Consultas dentro do prazo retornam direto do SQLite sem bater no site.
 *   - Se passar de 30 dias (ou se um admin forçar atualização) e o site falhar
 *     (403 Cloudflare / timeout), retorna os dados antigos do banco como fallback.
 */

const axios = require('axios');
const cheerio = require('cheerio');
const database = require('../database');

// ─── Constantes ────────────────────────────────────────────────────────────────
const BASE_URL = 'https://prosettings.net/players/';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias (1x por mês)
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
  return String(entrada || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')   // remove chars especiais
    .replace(/\s+/g, '-')            // espaço → hífen
    .replace(/-+/g, '-')             // hífens duplos
    .replace(/^-|-$/g, '');          // remove hífens nas pontas
}

function formatarData(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

// ─── Banco de Dados (tabela pro_settings) ─────────────────────────────────────

async function lerDoBanco(slug) {
  try {
    const db = database.getDb();
    const row = await db.get(
      'SELECT dados_json, atualizado_em FROM pro_settings WHERE slug = ?',
      [slug]
    );
    if (!row) return null;

    return {
      dados: JSON.parse(row.dados_json),
      atualizadoEm: row.atualizado_em,
    };
  } catch {
    return null;
  }
}

async function salvarNoBanco(slug, dados) {
  const agora = Date.now();
  try {
    const db = database.getDb();
    await db.run(
      'INSERT OR REPLACE INTO pro_settings (slug, dados_json, atualizado_em) VALUES (?, ?, ?)',
      [slug, JSON.stringify(dados), agora]
    );
  } catch (err) {
    console.warn('[proSettings] Erro ao salvar no banco:', err.message);
  }
  return agora;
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
 * Faz match exato primeiro e depois por substring (case-insensitive).
 */
function extrairCampoTabela($, secao, label) {
  if (!secao || secao.length === 0) return '—';

  const alvo = label.toLowerCase();
  let valorExato = null;
  let valorParcial = null;

  $('tr', secao).each((_, tr) => {
    const cells = $('th, td', tr);
    const titulo = cells.first().text().trim().toLowerCase();
    const conteudo = (cells.eq(1).text().trim() || cells.last().text().trim()).replace(/\s+/g, ' ');
    if (!conteudo) return;

    if (titulo === alvo) {
      valorExato = conteudo;
      return false; // break
    }
    if (!valorParcial && titulo.includes(alvo)) {
      valorParcial = conteudo;
    }
  });

  const encontrado = valorExato || valorParcial;
  return encontrado && encontrado !== '' ? encontrado : '—';
}

/**
 * Localiza uma seção pelo seletor CSS principal ou fallback por heading (h2/h3).
 */
function obterSecao($, seletorCss, textoHeading) {
  const porClasse = $(seletorCss).first();
  if (porClasse.length > 0) return porClasse;

  return $('h2, h3')
    .filter((_, el) => $(el).text().toLowerCase().includes(textoHeading.toLowerCase()))
    .first()
    .parent();
}

/**
 * Faz o parse do HTML da página do jogador e extrai as configurações.
 */
function parsearPagina(html, slug, url) {
  const $ = cheerio.load(html);

  const nomeReal =
    $('h1').first().text().trim() ||
    $('title').text().split('|')[0].trim() ||
    slug;

  // ── Intro (Time) ───────────────────────────────────────────────────────────
  const secaoIntro = $('.intro_data').first();
  const time = extrairCampoTabela($, secaoIntro, 'team');

  // ── Mouse ──────────────────────────────────────────────────────────────────
  const secaoMouse = obterSecao($, '.section--mouse', 'mouse');

  const dpi       = extrairCampoTabela($, secaoMouse, 'dpi');
  const sens      = extrairCampoTabela($, secaoMouse, 'sensitivity');
  const edpi      = extrairCampoTabela($, secaoMouse, 'edpi');
  const zoomSens  = extrairCampoTabela($, secaoMouse, 'zoom sensitivity');
  let polling     = extrairCampoTabela($, secaoMouse, 'hz');
  if (polling === '—') polling = extrairCampoTabela($, secaoMouse, 'polling');
  const winSens   = extrairCampoTabela($, secaoMouse, 'windows sensitivity');

  // ── Crosshair ──────────────────────────────────────────────────────────────
  const secaoCross = obterSecao($, '.section--crosshair', 'crosshair');

  const crossStyle = extrairCampoTabela($, secaoCross, 'style');
  let crossSize    = extrairCampoTabela($, secaoCross, 'length');
  if (crossSize === '—') crossSize = extrairCampoTabela($, secaoCross, 'size');
  const crossGap   = extrairCampoTabela($, secaoCross, 'gap');
  const crossThick = extrairCampoTabela($, secaoCross, 'thickness');
  const crossDot   = extrairCampoTabela($, secaoCross, 'dot');

  let crossCode = extrairCampoTabela($, secaoCross, 'crosshair code');
  if (crossCode === '—') {
    const htmlCross = secaoCross.html() || '';
    const matchSecao = htmlCross.match(/CSGO-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}/);
    const matchGlobal = !matchSecao
      ? html.match(/CSGO-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}/)
      : null;
    crossCode = (matchSecao && matchSecao[0]) || (matchGlobal && matchGlobal[0]) || '—';
  }

  // ── Vídeo ──────────────────────────────────────────────────────────────────
  const secaoVideo = obterSecao($, '.section--video', 'video');

  const resolucao = extrairCampoTabela($, secaoVideo, 'resolution');
  const aspecto   = extrairCampoTabela($, secaoVideo, 'aspect ratio');
  const scaling   = extrairCampoTabela($, secaoVideo, 'scaling mode');

  // ── Viewmodel ──────────────────────────────────────────────────────────────
  const secaoVM = obterSecao($, '.section--viewmodel', 'viewmodel');

  const vmFov     = extrairCampoTabela($, secaoVM, 'fov');
  const vmOffsetX = extrairCampoTabela($, secaoVM, 'offset x');
  const vmOffsetY = extrairCampoTabela($, secaoVM, 'offset y');
  const vmOffsetZ = extrairCampoTabela($, secaoVM, 'offset z');

  const offsetParts = [vmOffsetX, vmOffsetY, vmOffsetZ].filter((v) => v !== '—');
  const vmOffset =
    offsetParts.length === 3
      ? `X:${vmOffsetX} Y:${vmOffsetY} Z:${vmOffsetZ}`
      : extrairCampoTabela($, secaoVM, 'offset');

  return {
    nome: nomeReal,
    time,
    url,
    mouse: { dpi, sens, edpi, polling, zoomSens, winSens },
    crosshair: { style: crossStyle, size: crossSize, gap: crossGap, thickness: crossThick, dot: crossDot, code: crossCode },
    video: { resolucao, aspecto, scaling },
    viewmodel: { fov: vmFov, offset: vmOffset },
  };
}

// ─── Formatação para WhatsApp ──────────────────────────────────────────────────

function formatarParaWhatsApp(cfg, opcoes = {}) {
  const tituloTime = cfg.time && cfg.time !== '—' ? ` (${cfg.time})` : '';
  const pollingFmt =
    cfg.mouse.polling !== '—' && !cfg.mouse.polling.toLowerCase().includes('hz')
      ? `${cfg.mouse.polling} Hz`
      : cfg.mouse.polling;

  const linhas = [
    `🎯 *${cfg.nome}${tituloTime} — CS2 Pro Settings*`,
    `🔗 ${cfg.url}`,
    '',
    '🖱️ *Mouse*',
    `  DPI: *${cfg.mouse.dpi}*  |  Sens: *${cfg.mouse.sens}*  |  eDPI: *${cfg.mouse.edpi}*`,
    `  Hz: *${pollingFmt}*  |  Zoom: *${cfg.mouse.zoomSens}*  |  Win Sens: *${cfg.mouse.winSens}*`,
    '',
    '➕ *Crosshair*',
    `  Style: *${cfg.crosshair.style}*  |  Length: *${cfg.crosshair.size}*  |  Gap: *${cfg.crosshair.gap}*`,
    `  Thickness: *${cfg.crosshair.thickness}*  |  Dot: *${cfg.crosshair.dot}*`,
  ];

  if (cfg.crosshair.code && cfg.crosshair.code !== '—') {
    linhas.push(`  Code: \`${cfg.crosshair.code}\``);
  }

  linhas.push(
    '',
    '🖥️ *Vídeo*',
    `  Resolução: *${cfg.video.resolucao}*  |  Aspect: *${cfg.video.aspecto}*  |  Scaling: *${cfg.video.scaling}*`,
    '',
    '👐 *Viewmodel*',
    `  FOV: *${cfg.viewmodel.fov}*  |  Offset: *${cfg.viewmodel.offset}*`,
  );

  if (opcoes.atualizadoEm) {
    const dataFmt = formatarData(opcoes.atualizadoEm);
    const nota = opcoes.fallback
      ? `_(Salvo em ${dataFmt} — não foi possível atualizar do site agora)_`
      : `_(Atualizado em ${dataFmt})_`;
    linhas.push('', nota);
  }

  return linhas.join('\n');
}

// ─── Função principal ──────────────────────────────────────────────────────────

/**
 * Busca as configurações do jogador (priorizando o banco SQLite).
 *
 * @param {string} entrada - Nome ou slug digitado pelo usuário
 * @param {{ forcarAtualizacao?: boolean, axiosGet?: Function }} deps
 * @returns {Promise<{ texto: string, erro: boolean, origem?: 'banco'|'web'|'fallback' }>}
 */
async function buscarConfigPro(entrada, deps = {}) {
  const slug = normalizarSlug(entrada);

  if (!slug || slug.length < 2) {
    return {
      texto: '⚠️ Nome inválido. Ex: *!config fallen* ou *!config s1mple*',
      erro: true,
    };
  }

  const { forcarAtualizacao = false, axiosGet } = deps;

  // 1. Verifica banco SQLite
  const registro = await lerDoBanco(slug);
  const cacheValido =
    registro && Date.now() - registro.atualizadoEm <= CACHE_TTL_MS;

  if (registro && cacheValido && !forcarAtualizacao) {
    console.log(`[proSettings] Banco hit: ${slug}`);
    return {
      texto: formatarParaWhatsApp(registro.dados, { atualizadoEm: registro.atualizadoEm }),
      erro: false,
      origem: 'banco',
    };
  }

  const url = `${BASE_URL}${slug}/`;
  const get = axiosGet || ((u, o) => axios.get(u, o));

  // Helper para fallback caso já exista dado salvo no banco
  const retornarFallbackOuErro = (mensagemErro) => {
    if (registro) {
      console.warn(`[proSettings] Falha ao atualizar ${slug}; usando fallback do banco.`);
      return {
        texto: formatarParaWhatsApp(registro.dados, {
          atualizadoEm: registro.atualizadoEm,
          fallback: true,
        }),
        erro: false,
        origem: 'fallback',
      };
    }
    return { texto: mensagemErro, erro: true };
  };

  // 2. Requisição HTTP (só ocorre se não existe no banco, venceu 30 dias, ou admin forçou)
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
      return retornarFallbackOuErro(
        `❌ Jogador *${slug}* não encontrado em prosettings.net.\n` +
          `Verifique o nome e tente novamente.\n` +
          `🔗 Lista completa: https://prosettings.net/lists/cs2/`
      );
    }

    if (status === 403 || status === 503) {
      return retornarFallbackOuErro(
        `🛡️ O prosettings.net bloqueou a requisição (Cloudflare).\n` +
          `Acesse diretamente: ${url}`
      );
    }

    console.error('[proSettings] Erro na requisição:', err.message);
    return retornarFallbackOuErro(
      `❌ Não foi possível buscar as configs de *${slug}* agora. Tente em alguns minutos.`
    );
  }

  // 3. Verifica challenge page
  if (ehPaginaCloudflare(html)) {
    return retornarFallbackOuErro(
      `🛡️ O prosettings.net exibiu uma página de verificação (Cloudflare).\n` +
        `Acesse diretamente: ${url}`
    );
  }

  // 4. Parse
  let dados;
  try {
    dados = parsearPagina(html, slug, url);
  } catch (err) {
    console.error('[proSettings] Erro no parse:', err.message);
    return retornarFallbackOuErro(
      `❌ Não consegui ler os dados da página de *${slug}*. O site pode ter mudado de layout.`
    );
  }

  // 5. Salva no banco e retorna
  const atualizadoEm = await salvarNoBanco(slug, dados);

  return {
    texto: formatarParaWhatsApp(dados, { atualizadoEm }),
    erro: false,
    origem: 'web',
  };
}

// ─── Exports ───────────────────────────────────────────────────────────────────
module.exports = {
  buscarConfigPro,
  normalizarSlug,
  parsearPagina,
  formatarParaWhatsApp,
  CACHE_TTL_MS,
  _internals: { ehPaginaCloudflare, extrairCampoTabela, lerDoBanco, salvarNoBanco },
};
