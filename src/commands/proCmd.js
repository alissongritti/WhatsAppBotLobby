'use strict';

/**
 * proCmd.js
 *
 * Comando !config <jogador> [atualizar]
 * Exibe as configurações de periféricos e crosshair de jogadores profissionais
 * de CS2 consultando o banco local (cache de 30 dias) e o prosettings.net.
 *
 * Alias: !config | !settings | !cfg
 * Apenas Owner / SuperAdmin podem forçar atualização manual (!config <jogador> atualizar).
 */

const proSettingsService = require('../services/proSettingsService');

// ─── Anti-spam (cooldown leve por grupo para consultas normais) ────────────────
const travasDeSpam = new Map();
const TEMPO_COOLDOWN_MS = 15 * 1000; // 15 segundos entre consultas no mesmo grupo

function emCooldown(groupId) {
  const chave = `config_${groupId}`;
  const agora = Date.now();

  if (travasDeSpam.has(chave)) {
    const ultimoUso = travasDeSpam.get(chave);
    if (agora - ultimoUso < TEMPO_COOLDOWN_MS) {
      return Math.ceil((TEMPO_COOLDOWN_MS - (agora - ultimoUso)) / 1000);
    }
  }

  travasDeSpam.set(chave, agora);
  return 0;
}

function ehOwnerOuSuperAdmin(senderId, isSuperAdmin) {
  if (isSuperAdmin) return true;
  const adminEnv = process.env.ADMIN_WA_ID;
  if (!adminEnv) return false;
  const adminId = adminEnv.includes('@') ? adminEnv : `${adminEnv}@c.us`;
  return senderId === adminId || senderId === adminEnv;
}

// ─── Comando principal ─────────────────────────────────────────────────────────

/**
 * @param {{ msg, chat, parametro: string, groupId: string, senderId: string, isSuperAdmin: boolean }} context
 */
async function config({ msg, chat, parametro, groupId, senderId, isSuperAdmin }) {
  const entrada = (parametro || '').trim();

  // 1. Validação do parâmetro
  if (!entrada) {
    await msg.reply(
      '⚠️ Informe o nome do jogador.\n' +
      'Ex: *!config fallen* ou *!config s1mple*\n\n' +
      '🔗 Lista completa: https://prosettings.net/lists/cs2/'
    );
    return;
  }

  // 2. Verifica se pediu atualização forçada (!config <jogador> atualizar)
  const partes = entrada.split(/\s+/);
  const ultimaPalavra = partes[partes.length - 1].toLowerCase();
  const querAtualizar =
    partes.length >= 2 && ['atualizar', 'update', 'refresh'].includes(ultimaPalavra);

  const nomeJogador = querAtualizar
    ? partes.slice(0, -1).join(' ')
    : entrada;

  if (querAtualizar && !ehOwnerOuSuperAdmin(senderId, isSuperAdmin)) {
    await msg.reply(
      `🔒 Apenas administradores podem forçar a atualização.\n` +
      `Use *!config ${nomeJogador}* para consultar os dados salvos.`
    );
    return;
  }

  // 3. Cooldown para consultas normais (evita flood no grupo)
  if (!querAtualizar) {
    const segRestantes = emCooldown(groupId);
    if (segRestantes > 0) {
      await msg.reply(
        `⏳ Aguarde *${segRestantes}s* para usar *!config* novamente.`
      );
      return;
    }
  }

  // 4. Busca (prioriza banco; só vai na web se não existir, venceu 30d ou admin forçou)
  const { texto } = await proSettingsService.buscarConfigPro(nomeJogador, {
    forcarAtualizacao: querAtualizar,
  });

  await chat.sendMessage(texto);
}

// ─── Exports ───────────────────────────────────────────────────────────────────
module.exports = { config };
