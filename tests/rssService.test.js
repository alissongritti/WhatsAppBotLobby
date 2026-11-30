const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const sqlite3 = require("sqlite3");
const { open } = require("sqlite");

const workspaceRoot = path.resolve(__dirname, "..");

let db;
let rssService;
let originalApiKey;

describe("rssService - Retry, Fallback, Cache e Grupos", () => {
  before(async () => {
    originalApiKey = process.env.GEMINI_API_KEY;
    db = await open({
      filename: ":memory:",
      driver: sqlite3.Database,
    });

    await db.exec(`
      CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      CREATE TABLE grupos (id_grupo TEXT PRIMARY KEY, link_discord TEXT, autorizado INTEGER DEFAULT 0);
      CREATE TABLE grupos_autorizados (id_grupo TEXT PRIMARY KEY, criado_em DATETIME DEFAULT (datetime('now', 'localtime')));
    `);

    const dbModulePath = require.resolve(path.join(workspaceRoot, "src/database.js"));
    require.cache[dbModulePath] = {
      id: dbModulePath,
      filename: dbModulePath,
      loaded: true,
      exports: {
        iniciarBanco: async () => db,
        getDb: () => db,
      },
    };

    rssService = require(path.join(workspaceRoot, "src/services/rssService.js"));
  });

  after(async () => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
    if (db) await db.close();
  });

  it("extrairTextoLimpo preserva quebras de linha e aceita content:encoded", () => {
    const texto = rssService.extrairTextoLimpo({
      "content:encoded":
        "<p>Gameplay</p><ul><li>Adjusted Mirage bench</li><li>Fixed smoke bug</li></ul>",
    });

    assert.match(texto, /Gameplay/);
    assert.match(texto, /• Adjusted Mirage bench/);
    assert.match(texto, /• Fixed smoke bug/);
  });

  it("resumirComIA faz retry e fallback para próximo modelo quando o principal falha", async () => {
    process.env.GEMINI_API_KEY = "fake-key";
    const modelosChamados = [];

    const criarClienteGemini = () => ({
      getGenerativeModel: ({ model }) => ({
        generateContent: async () => {
          modelosChamados.push(model);
          if (model === "gemini-2.5-flash") {
            const err = new Error("503 Service Unavailable");
            err.status = 503;
            throw err;
          }
          return {
            response: Promise.resolve({
              text: () => "🔔 *CS2 UPDATE* 🔔\n📋 *Patch traduzido*\n• Ajuste na Mirage",
            }),
          };
        },
      }),
    });

    const resultado = await rssService.resumirComIA(
      "Release Notes",
      "• Adjusted Mirage",
      "30/11/2026",
      "https://store.steampowered.com/news/1",
      { criarClienteGemini, sleep: async () => {} },
    );

    assert.equal(resultado.sucessoIA, true);
    assert.match(resultado.texto, /Patch traduzido/);
    assert.deepEqual(modelosChamados, [
      "gemini-2.5-flash",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ]);
  });

  it("não envenena cache quando IA falha e regenera resumo quando IA volta", async () => {
    process.env.GEMINI_API_KEY = "fake-key";
    const item = {
      guid: "patch-123",
      title: "Counter-Strike 2 Update",
      content: "<p>Fixed grenade collision on Inferno.</p>",
      pubDate: "2026-11-30T15:00:00Z",
      link: "https://store.steampowered.com/news/123",
    };

    const parseURL = async () => ({ items: [item] });
    const clienteFalhando = () => ({
      getGenerativeModel: () => ({
        generateContent: async () => {
          const err = new Error("429 Too Many Requests");
          err.status = 429;
          throw err;
        },
      }),
    });

    // 1. Primeira detecção com IA indisponível -> retorna fallback legível com trecho original
    const primeiroAviso = await rssService.verificarNovaAtualizacao({
      parseURL,
      criarClienteGemini: clienteFalhando,
      sleep: async () => {},
    });
    assert.match(primeiroAviso, /Counter-Strike 2 Update/);
    assert.match(primeiroAviso, /Fixed grenade collision on Inferno/);
    assert.match(primeiroAviso, /Resumo automático indisponível/);

    // 2. Próximo ciclo com IA recuperada -> não reenvia no cron (retorna null), mas cura o cache
    const clienteFuncionando = () => ({
      getGenerativeModel: () => ({
        generateContent: async () => ({
          response: Promise.resolve({
            text: () => "🔔 *CS2 UPDATE* 🔔\n📋 *Correção na Inferno*\n🔫 Corrigida colisão de granadas.",
          }),
        }),
      }),
    });

    const segundoCicloCron = await rssService.verificarNovaAtualizacao({
      parseURL,
      criarClienteGemini: clienteFuncionando,
      sleep: async () => {},
    });
    assert.equal(segundoCicloCron, null);

    // 3. !novidades agora retorna o resumo curado em português
    const novidades = await rssService.getUltimoResumo({
      parseURL,
      criarClienteGemini: clienteFuncionando,
      sleep: async () => {},
    });
    assert.match(novidades, /Correção na Inferno/);
  });

  it("getGruposAutorizados inclui grupos da tabela grupos_autorizados", async () => {
    await db.run(
      "INSERT INTO grupos_autorizados (id_grupo) VALUES ('grupo1@g.us')",
    );
    await db.run(
      "INSERT INTO grupos (id_grupo, autorizado) VALUES ('grupo2@g.us', 1)",
    );
    await db.run(
      "INSERT INTO grupos (id_grupo, autorizado) VALUES ('grupo3@g.us', 0)",
    );

    const grupos = await rssService.getGruposAutorizados();
    const ids = grupos.map((g) => g.id_grupo).sort();
    assert.deepEqual(ids, ["grupo1@g.us", "grupo2@g.us"]);
  });
});
