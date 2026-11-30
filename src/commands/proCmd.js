'use strict';

/**
 * proCmd.js
 *
 * Comando !config <jogador>
 * Exibe as configurações de periféricos e crosshair de jogadores profissionais
 * de CS2 consultando o prosettings.net via proSettingsService.
 *
 * Alias: !config | !settings | !cfg
 * Cooldown: 5 minutos por grupo (evita spam de requisições externas)
 */

const proSettingsService = require('../services/proSettingsService');

// ─── Anti-spam (cooldown por grupo) ───────────────────────────────────────────
const travasDeSpam = new Map();
const TEMPO_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutos

function emCooldown(groupId) {
  const chave = `config_${groupId}`;
  const agora = Date.now();

  if (travasDeSpam.has(chave)) {
    const ultimoUso = travasDeSpam.get(chave);
    if (agora - ultimoUso < TEMPO_COOLDOWN_MS) {
      const restante = Math.ceil((TEMPO_COOLDOWN_MS - (agora - ultimoUso)) / 60_000);
      return restante; // retorna minutos restantes
    }
  }

  travasDeSpam.set(chave, agora);
  return 0; // liberado
}

// ─── Comando principal ─────────────────────────────────────────────────────────

/**
 * @param {{ msg, chat, parametro: string, groupId: string }} context
 */
async function config({ msg, chat, parametro, groupId }) {
  // 1. Validação do parâmetro
  if (!parametro || parametro.trim().length === 0) {
    await msg.reply(
      '⚠️ Informe o nome do jogador.\n' +
      'Ex: *!config fallen* ou *!config s1mple*\n\n' +
      '🔗 Lista completa: https://prosettings.net/lists/cs2/'
    );
    return;
  }

  // 2. Cooldown
  const minRestantes = emCooldown(groupId);
  if (minRestantes > 0) {
    await msg.reply(
      `⏳ Aguarde *${minRestantes} min* para usar *!config* novamente.`
    );
    return;
  }

  // 3. Aviso de carregamento (a requisição pode levar alguns segundos)
  await chat.sendMessage(
    `🔍 Buscando configs de *${parametro.trim()}* no prosettings.net...`
  );

  // 4. Busca
  const { texto } = await proSettingsService.buscarConfigPro(parametro);

  await chat.sendMessage(texto);
}

// ─── Exports ───────────────────────────────────────────────────────────────────
module.exports = { config };
