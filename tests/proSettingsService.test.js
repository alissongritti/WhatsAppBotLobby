'use strict';

/**
 * proSettingsService.test.js
 *
 * Testa o proSettingsService e o proCmd sem realizar chamadas de rede reais.
 * Usa SQLite em memória com a tabela dedicada `pro_settings`.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const dbModule = require('../src/database');

let db;
const originalGetDb = dbModule.getDb;

before(async () => {
  db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE IF NOT EXISTS pro_settings (
      slug          TEXT PRIMARY KEY,
      dados_json    TEXT NOT NULL,
      atualizado_em INTEGER NOT NULL
    )
  `);
  dbModule.getDb = () => db;
});

after(async () => {
  dbModule.getDb = originalGetDb;
  if (db) await db.close();
});

const {
  normalizarSlug,
  parsearPagina,
  formatarParaWhatsApp,
  buscarConfigPro,
  CACHE_TTL_MS,
  _internals: { ehPaginaCloudflare },
} = require('../src/services/proSettingsService');

const proCmd = require('../src/commands/proCmd');

// ─── HTML fixture (estrutura real de prosettings.net/players/fallen/) ────────
const HTML_FIXTURE = `
<!DOCTYPE html>
<html>
<head><title>FalleN CS2 Settings, Crosshair & Config | ProSettings</title></head>
<body>
  <h1>FalleN</h1>

  <table class="intro_data">
    <tr><th>Name</th><td>Gabriel Toledo</td></tr>
    <tr><th>Country</th><td>Brazil</td></tr>
    <tr><th>Team</th><td>FURIA</td></tr>
  </table>

  <h2>Mouse</h2>
  <div class="settings-group section--mouse">
    <table>
      <tr><th>DPI</th><td>400</td></tr>
      <tr><th>Sensitivity</th><td>2</td></tr>
      <tr><th>eDPI</th><td>800.00</td></tr>
      <tr><th>Zoom Sensitivity</th><td>1</td></tr>
      <tr><th>Hz</th><td>1000</td></tr>
      <tr><th>Windows Sensitivity</th><td>6</td></tr>
    </table>
  </div>

  <h2>Crosshair</h2>
  <div class="settings-group section--crosshair" data-code="CSGO-ssxCh-Y9LFi-B9amu-NWkZo-ObaAB">
    <table>
      <tr><th>Style</th><td>Static Cross</td></tr>
      <tr><th>Dot</th><td>No</td></tr>
      <tr><th>Length (px)</th><td>3</td></tr>
      <tr><th>Thickness (px)</th><td>2</td></tr>
      <tr><th>Gap (px)</th><td>0</td></tr>
    </table>
  </div>

  <h2>Video Settings</h2>
  <div class="section--child section--video format-group field-video">
    <table>
      <tr><th>Resolution</th><td>1280x960</td></tr>
      <tr><th>Aspect Ratio</th><td>4:3</td></tr>
      <tr><th>Scaling Mode</th><td>Stretched</td></tr>
    </table>
  </div>

  <h2>Viewmodel</h2>
  <div class="settings-group section--viewmodel">
    <table>
      <tr><th>FOV</th><td>60</td></tr>
      <tr><th>Offset X</th><td>1</td></tr>
      <tr><th>Offset Y</th><td>1</td></tr>
      <tr><th>Offset Z</th><td>-1</td></tr>
    </table>
  </div>
</body>
</html>
`;

const HTML_CLOUDFLARE = `
<!DOCTYPE html>
<html>
<head><title>Just a moment...</title></head>
<body>
  <div id="cf-browser-verification">Checking your browser before accessing...</div>
  <p>Ray ID: 1234567890abcdef</p>
</body>
</html>
`;

// ─── Testes ───────────────────────────────────────────────────────────────────

describe('normalizarSlug()', () => {
  it('deve lowercase e remover caracteres especiais', () => {
    assert.equal(normalizarSlug('FalleN'), 'fallen');
    assert.equal(normalizarSlug('  s1mple!  '), 's1mple');
    assert.equal(normalizarSlug('NiKo'), 'niko');
  });

  it('deve converter espaços em hífens', () => {
    assert.equal(normalizarSlug('fallen br'), 'fallen-br');
    assert.equal(normalizarSlug('coldzera  cs'), 'coldzera-cs');
  });

  it('deve remover hífens duplicados nas pontas', () => {
    assert.equal(normalizarSlug('-fallen-'), 'fallen');
  });
});

describe('ehPaginaCloudflare()', () => {
  it('deve detectar challenge page do Cloudflare', () => {
    assert.equal(ehPaginaCloudflare(HTML_CLOUDFLARE), true);
  });

  it('deve retornar false para HTML normal', () => {
    assert.equal(ehPaginaCloudflare(HTML_FIXTURE), false);
  });

  it('deve retornar true para HTML vazio ou curto', () => {
    assert.equal(ehPaginaCloudflare(''), true);
    assert.equal(ehPaginaCloudflare('<html></html>'), true);
  });
});

describe('parsearPagina()', () => {
  it('deve extrair o nome e time do jogador', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/players/fallen/');
    assert.equal(cfg.nome, 'FalleN');
    assert.equal(cfg.time, 'FURIA');
  });

  it('deve extrair configurações de mouse corretamente', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/players/fallen/');
    assert.equal(cfg.mouse.dpi, '400');
    assert.equal(cfg.mouse.sens, '2');
    assert.equal(cfg.mouse.edpi, '800.00');
    assert.equal(cfg.mouse.polling, '1000');
    assert.equal(cfg.mouse.zoomSens, '1');
    assert.equal(cfg.mouse.winSens, '6');
  });

  it('deve extrair crosshair incluindo o code', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/players/fallen/');
    assert.equal(cfg.crosshair.style, 'Static Cross');
    assert.equal(cfg.crosshair.size, '3');
    assert.equal(cfg.crosshair.gap, '0');
    assert.equal(cfg.crosshair.thickness, '2');
    assert.equal(cfg.crosshair.dot, 'No');
    assert.equal(cfg.crosshair.code, 'CSGO-ssxCh-Y9LFi-B9amu-NWkZo-ObaAB');
  });

  it('deve extrair configurações de vídeo', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/players/fallen/');
    assert.equal(cfg.video.resolucao, '1280x960');
    assert.equal(cfg.video.aspecto, '4:3');
    assert.equal(cfg.video.scaling, 'Stretched');
  });

  it('deve extrair viewmodel', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/players/fallen/');
    assert.equal(cfg.viewmodel.fov, '60');
    assert.equal(cfg.viewmodel.offset, 'X:1 Y:1 Z:-1');
  });
});

describe('formatarParaWhatsApp()', () => {
  it('deve incluir nome, time e URL na saída', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/players/fallen/');
    const texto = formatarParaWhatsApp(cfg);
    assert.ok(texto.includes('FalleN (FURIA)'));
    assert.ok(texto.includes('https://prosettings.net/players/fallen/'));
    assert.ok(texto.includes('1000 Hz'));
  });

  it('deve incluir o crosshair code quando disponível', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/players/fallen/');
    const texto = formatarParaWhatsApp(cfg);
    assert.ok(texto.includes('CSGO-ssxCh-Y9LFi-B9amu-NWkZo-ObaAB'));
  });

  it('deve omitir a linha de code quando for "—"', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://x.com/');
    cfg.crosshair.code = '—';
    const texto = formatarParaWhatsApp(cfg);
    assert.ok(!texto.includes('Code:'));
  });
});

describe('buscarConfigPro() — banco pro_settings, TTL 30d e fallback', () => {
  it('deve retornar erro para slug vazio ou curto', async () => {
    assert.equal((await buscarConfigPro('')).erro, true);
    assert.equal((await buscarConfigPro('a')).erro, true);
  });

  it('deve buscar na web, usar URL /players/ e gravar na tabela pro_settings', async () => {
    let urlChamada = '';
    const mockGet = async (url) => {
      urlChamada = url;
      return { data: HTML_FIXTURE };
    };

    const r = await buscarConfigPro('mockplayer', { axiosGet: mockGet });
    assert.equal(urlChamada, 'https://prosettings.net/players/mockplayer/');
    assert.equal(r.erro, false);
    assert.equal(r.origem, 'web');
    assert.ok(r.texto.includes('FalleN'));

    const row = await db.get('SELECT dados_json, atualizado_em FROM pro_settings WHERE slug = ?', ['mockplayer']);
    assert.ok(row, 'Registro deve ter sido salvo em pro_settings');
    assert.equal(JSON.parse(row.dados_json).nome, 'FalleN');
  });

  it('deve servir direto do banco sem chamar axios novamente dentro de 30 dias', async () => {
    let chamadas = 0;
    const mockGet = async () => {
      chamadas++;
      return { data: HTML_FIXTURE };
    };

    const r = await buscarConfigPro('mockplayer', { axiosGet: mockGet });
    assert.equal(chamadas, 0);
    assert.equal(r.erro, false);
    assert.equal(r.origem, 'banco');
  });

  it('deve buscar novamente quando forcarAtualizacao=true', async () => {
    let chamadas = 0;
    const mockGet = async () => {
      chamadas++;
      return { data: HTML_FIXTURE.replace('<td>2</td>', '<td>2.1</td>') };
    };

    const r = await buscarConfigPro('mockplayer', { forcarAtualizacao: true, axiosGet: mockGet });
    assert.equal(chamadas, 1);
    assert.equal(r.erro, false);
    assert.equal(r.origem, 'web');
    assert.ok(r.texto.includes('Sens: *2.1*'));
  });

  it('deve usar fallback do banco quando cache vencer (>30d) e o site der Cloudflare 403', async () => {
    const expirado = Date.now() - CACHE_TTL_MS - 1000;
    await db.run('UPDATE pro_settings SET atualizado_em = ? WHERE slug = ?', [expirado, 'mockplayer']);

    const mockGet = async () => {
      const err = new Error('Forbidden');
      err.response = { status: 403 };
      throw err;
    };

    const r = await buscarConfigPro('mockplayer', { axiosGet: mockGet });
    assert.equal(r.erro, false);
    assert.equal(r.origem, 'fallback');
    assert.ok(r.texto.includes('não foi possível atualizar do site agora'));
  });

  it('deve retornar erro amigável em 404 quando não há registro no banco', async () => {
    const mockGet = async () => {
      const err = new Error('Not Found');
      err.response = { status: 404 };
      throw err;
    };

    const r = await buscarConfigPro('jogadorinexistente99', { axiosGet: mockGet });
    assert.equal(r.erro, true);
    assert.ok(r.texto.includes('não encontrado'));
  });

  it('deve retornar erro amigável em 403 quando não há registro no banco', async () => {
    const mockGet = async () => {
      const err = new Error('Forbidden');
      err.response = { status: 403 };
      throw err;
    };

    const r = await buscarConfigPro('bloqueado99', { axiosGet: mockGet });
    assert.equal(r.erro, true);
    assert.ok(r.texto.includes('Cloudflare') || r.texto.includes('bloqueou'));
  });
});

describe('proCmd.config() — permissão do atualizar', () => {
  it('deve bloquear usuário comum que tentar usar !config <player> atualizar', async () => {
    let replyMsg = '';
    const msg = { reply: async (t) => { replyMsg = t; } };
    const chat = { sendMessage: async () => {} };

    await proCmd.config({
      msg,
      chat,
      parametro: 'fallen atualizar',
      groupId: 'grupo1@g.us',
      senderId: '5511999999999@c.us',
      isSuperAdmin: false,
    });

    assert.ok(replyMsg.includes('Apenas administradores'));
  });
});
