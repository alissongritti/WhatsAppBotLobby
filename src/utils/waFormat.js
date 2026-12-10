/**
 * Sanitiza nicks e nomes de times para exibição segura em mensagens do WhatsApp,
 * evitando que caracteres de formatação (*, _, ~, `) dentro de um nick quebrem
 * o *negrito* ou _itálico_ do layout do bot.
 */
function removerWrappersFormato(texto, incluirUnderline = true) {
  let s = String(texto ?? "").trim();
  if (!s) return "";

  const inlineChars = ["\\*", "~", "`"];
  const outerRe = incluirUnderline
    ? /^([*_~`])([\s\S]+?)\1$/
    : /^([*~`])([\s\S]+?)\1$/;

  let prev = null;
  while (s !== prev) {
    prev = s;

    // 1. Remove trechos em negrito/tachado/código (ex.: "*Fulano*", "*Meztre* 🏹", "*Fulano* *Silva*")
    for (const ch of inlineChars) {
      const re = new RegExp(
        `(^|\\s)${ch}([^\\s${ch}](?:[^${ch}]*?[^\\s${ch}])?)${ch}(?=\\s|$|[.,!?;:)\\]])`,
        "g",
      );
      s = s.replace(re, (match, pre, inner) =>
        /[\p{L}\p{N}]/u.test(inner) ? `${pre}${inner}` : match,
      );
    }

    // 2. Remove wrappers restantes que envolvam o texto inteiro (ex.: "_Fulano_", "**Fulano**")
    s = s.trim();
    if (outerRe.test(s)) {
      const inner = s.slice(1, -1).trim();
      if (/[\p{L}\p{N}]/u.test(inner)) {
        s = inner;
      }
    }
  }

  return s.replace(/\s+/g, " ").trim();
}

function limparNickWa(texto) {
  let s = removerWrappersFormato(texto, true);
  if (!s) return "";

  // Neutraliza marcadores restantes dentro do texto:
  // - '*' -> '∗' (asterisco matemático, visualmente igual mas não abre/fecha negrito no WA)
  // - '_', '~', '`' -> seguidos de Word Joiner (\u2060) para não abrir itálico/tachado/código
  s = s
    .replace(/\*/g, "∗")
    .replace(/([_~`])/g, "$1\u2060")
    .replace(/\s+/g, " ")
    .trim();

  return s;
}

/**
 * Envolve um texto/nick em negrito do WhatsApp de forma segura.
 */
function boldWa(texto) {
  const limpo = limparNickWa(texto);
  return limpo ? `*${limpo}*` : "";
}

/**
 * Limpa marcadores de negrito ao salvar um novo !nick ou !complete no banco.
 */
function sanitizarNickCadastro(texto) {
  const s = removerWrappersFormato(texto, false);
  return s.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

module.exports = {
  limparNickWa,
  boldWa,
  sanitizarNickCadastro,
};
