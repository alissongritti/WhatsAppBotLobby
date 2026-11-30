'use strict';

/**
 * proSettingsService.test.js
 *
 * Testa o proSettingsService sem realizar nenhuma chamada de rede real.
 * Usa um HTML fixture inline que imita a estrutura do prosettings.net.
 */

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

// ─── Banco de dados em memória para o cache ────────────────────────────────────
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

let db;
before(async () => {
  db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`CREATE TABLE IF NOT EXISTS config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)`);

  // Monkey-patch do módulo database para retornar o DB em memória
  const dbModule = require('../src/database');
  dbModule.getDb = () => db;
});

// ─── Importa após o monkey-patch ──────────────────────────────────────────────
const {
  normalizarSlug,
  parsearPagina,
  formatarParaWhatsApp,
  buscarConfigPro,
  _internals: { ehPaginaCloudflare },
} = require('../src/services/proSettingsService');

// ─── HTML fixture (simula estrutura do prosettings.net) ───────────────────────
const HTML_FIXTURE = `
<!DOCTYPE html>
<html>
<head><title>FalleN CS2 Settings & Config | ProSettings</title></head>
<body>
  <h1>FalleN</h1>

  <h2>Mouse Settings</h2>
  <div>
    <table>
      <tr><th>DPI</th><td>400</td></tr>
      <tr><th>Sensitivity</th><td>2.5</td></tr>
      <tr><th>eDPI</th><td>1000</td></tr>
      <tr><th>Polling Rate</th><td>1000 Hz</td></tr>
      <tr><th>Raw Input</th><td>On</td></tr>
      <tr><th>Acceleration</th><td>Off</td></tr>
      <tr><th>Zoom Sensitivity</th><td>1.0</td></tr>
    </table>
  </div>

  <h2>Crosshair Settings</h2>
  <div>
    <table>
      <tr><th>Style</th><td>4</td></tr>
      <tr><th>Size</th><td>2</td></tr>
      <tr><th>Gap</th><td>-2</td></tr>
      <tr><th>Color</th><td>1</td></tr>
      <tr><th>Alpha</th><td>200</td></tr>
      <tr><th>Thickness</th><td>1</td></tr>
      <tr><th>Crosshair Code</th><td>CSGO-AbcDe-FghIj-KlmNO-PqrSt-UvwXy</td></tr>
    </table>
  </div>

  <h2>Video Settings</h2>
  <div>
    <table>
      <tr><th>Resolution</th><td>1280x960</td></tr>
      <tr><th>Aspect Ratio</th><td>4:3</td></tr>
      <tr><th>Scaling</th><td>Stretched</td></tr>
    </table>
  </div>

  <h2>Viewmodel Settings</h2>
  <div>
    <table>
      <tr><th>FOV</th><td>68</td></tr>
      <tr><th>Offset</th><td>2</td></tr>
      <tr><th>Arm</th><td>2</td></tr>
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
  it('deve extrair o nome do jogador do <h1>', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/lists/cs2/fallen/');
    assert.equal(cfg.nome, 'FalleN');
  });

  it('deve extrair configurações de mouse corretamente', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/lists/cs2/fallen/');
    assert.equal(cfg.mouse.dpi, '400');
    assert.equal(cfg.mouse.sens, '2.5');
    assert.equal(cfg.mouse.edpi, '1000');
    assert.equal(cfg.mouse.polling, '1000 Hz');
    assert.equal(cfg.mouse.rawInput, 'On');
    assert.equal(cfg.mouse.accel, 'Off');
  });

  it('deve extrair crosshair incluindo o code', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/lists/cs2/fallen/');
    assert.equal(cfg.crosshair.style, '4');
    assert.equal(cfg.crosshair.size, '2');
    assert.equal(cfg.crosshair.gap, '-2');
    assert.equal(cfg.crosshair.code, 'CSGO-AbcDe-FghIj-KlmNO-PqrSt-UvwXy');
  });

  it('deve extrair configurações de vídeo', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/lists/cs2/fallen/');
    assert.equal(cfg.video.resolucao, '1280x960');
    assert.equal(cfg.video.aspecto, '4:3');
    assert.equal(cfg.video.scaling, 'Stretched');
  });

  it('deve extrair viewmodel', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/lists/cs2/fallen/');
    assert.equal(cfg.viewmodel.fov, '68');
  });
});

describe('formatarParaWhatsApp()', () => {
  it('deve incluir nome e URL na saída', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/lists/cs2/fallen/');
    const texto = formatarParaWhatsApp(cfg);
    assert.ok(texto.includes('FalleN'));
    assert.ok(texto.includes('prosettings.net'));
  });

  it('deve incluir o crosshair code quando disponível', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://prosettings.net/lists/cs2/fallen/');
    const texto = formatarParaWhatsApp(cfg);
    assert.ok(texto.includes('CSGO-AbcDe-FghIj-KlmNO-PqrSt-UvwXy'));
  });

  it('deve omitir a linha de code quando for "—"', () => {
    const cfg = parsearPagina(HTML_FIXTURE, 'fallen', 'https://x.com/');
    cfg.crosshair.code = '—';
    const texto = formatarParaWhatsApp(cfg);
    assert.ok(!texto.includes('Code:'));
  });
});

describe('buscarConfigPro() — cache e validações', () => {
  it('deve retornar erro para slug vazio', async () => {
    const r = await buscarConfigPro('');
    assert.equal(r.erro, true);
    assert.ok(r.texto.includes('inválido'));
  });

  it('deve retornar erro para slug muito curto', async () => {
    const r = await buscarConfigPro('a');
    assert.equal(r.erro, true);
  });

  it('deve usar dados mockados e salvar no cache', async () => {
    // Mock do axios para retornar o HTML fixture
    const mockGet = async (url) => {
      if (url.includes('mockplayer')) return { data: HTML_FIXTURE };
      throw new Error('URL inesperada');
    };

    const r = await buscarConfigPro('mockplayer', { axiosGet: mockGet });
    assert.equal(r.erro, false);
    assert.ok(r.texto.includes('FalleN'));

    // Verifica que o cache foi salvo no banco
    const row = await db.get("SELECT valor FROM config WHERE chave = 'prosettings_cache_mockplayer'");
    assert.ok(row, 'Cache deve ter sido salvo no SQLite');
    const payload = JSON.parse(row.valor);
    assert.equal(payload.dados.nome, 'FalleN');
  });

  it('deve servir da cache sem chamar axios novamente', async () => {
    let chamadas = 0;
    const mockGet = async () => {
      chamadas++;
      return { data: HTML_FIXTURE };
    };

    // Primeira chamada (já em cache do teste anterior)
    await buscarConfigPro('mockplayer', { axiosGet: mockGet });
    assert.equal(chamadas, 0, 'Não deve chamar axios se já tem cache válido');
  });

  it('deve retornar erro amigável em 404', async () => {
    const mockGet = async () => {
      const err = new Error('Not Found');
      err.response = { status: 404 };
      throw err;
    };

    const r = await buscarConfigPro('jogadorinexistente99', { axiosGet: mockGet });
    assert.equal(r.erro, true);
    assert.ok(r.texto.includes('não encontrado'));
  });

  it('deve retornar erro amigável em 403 (Cloudflare)', async () => {
    const mockGet = async () => {
      const err = new Error('Forbidden');
      err.response = { status: 403 };
      throw err;
    };

    const r = await buscarConfigPro('bloqueado99', { axiosGet: mockGet });
    assert.equal(r.erro, true);
    assert.ok(r.texto.includes('Cloudflare') || r.texto.includes('bloqueou'));
  });

  it('deve retornar erro quando recebe HTML de challenge do Cloudflare', async () => {
    const mockGet = async () => ({ data: HTML_CLOUDFLARE });

    const r = await buscarConfigPro('cfplayer99', { axiosGet: mockGet });
    assert.equal(r.erro, true);
    assert.ok(r.texto.includes('verificação') || r.texto.includes('Cloudflare'));
  });
});
