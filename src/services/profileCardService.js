const axios = require("axios");

const AVATAR_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const AVATAR_FAIL_TTL_MS = 10 * 60 * 1000;
const STEAM_TIMEOUT_MS = 2500;
const LOCAL_ASSET_TIMEOUT_MS = 2000;

const avatarCache = new Map();
const mapBgCache = new Map();

function getPanelBaseUrl() {
  return (process.env.CS2_PANEL_URL || "http://127.0.0.1:8888").replace(
    /\/+$/,
    "",
  );
}

function limparCacheAvatares() {
  avatarCache.clear();
  mapBgCache.clear();
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function fetchMapBackgroundDataUri(mapName) {
  const clean = String(mapName || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
  if (!clean) return null;

  if (mapBgCache.has(clean)) {
    return mapBgCache.get(clean);
  }

  try {
    const res = await axios.get(`${getPanelBaseUrl()}/static/maps/${clean}.jpg`, {
      timeout: LOCAL_ASSET_TIMEOUT_MS,
      responseType: "arraybuffer",
    });
    const contentType =
      (res.headers && res.headers["content-type"]) || "image/jpeg";
    if (!String(contentType).startsWith("image/")) {
      mapBgCache.set(clean, null);
      return null;
    }
    const b64 = Buffer.from(res.data).toString("base64");
    const dataUri = `data:${contentType};base64,${b64}`;
    mapBgCache.set(clean, dataUri);
    return dataUri;
  } catch (err) {
    mapBgCache.set(clean, null);
    return null;
  }
}

async function fetchSteamAvatarDataUri(steamid64) {
  if (!steamid64 || !/^7656119\d{10}$/.test(String(steamid64))) return null;

  const now = Date.now();
  const cached = avatarCache.get(steamid64);
  if (cached && now < cached.expiresAt) {
    return cached.dataUri;
  }

  // 1. Tenta primeiro o cache local /api/avatar/<steamid64> do painel (instantâneo)
  try {
    const localRes = await axios.get(
      `${getPanelBaseUrl()}/api/avatar/${encodeURIComponent(steamid64)}`,
      {
        timeout: LOCAL_ASSET_TIMEOUT_MS,
        responseType: "arraybuffer",
      },
    );
    const contentType =
      (localRes.headers && localRes.headers["content-type"]) || "image/jpeg";
    if (
      String(contentType).startsWith("image/") &&
      localRes.data &&
      localRes.data.byteLength > 100
    ) {
      const b64 = Buffer.from(localRes.data).toString("base64");
      const dataUri = `data:${contentType};base64,${b64}`;
      avatarCache.set(steamid64, {
        dataUri,
        expiresAt: now + AVATAR_CACHE_TTL_MS,
      });
      return dataUri;
    }
  } catch (e) {}

  // 2. Fallback: XML público da Steam
  try {
    const xmlRes = await axios.get(
      `https://steamcommunity.com/profiles/${steamid64}/?xml=1`,
      {
        timeout: STEAM_TIMEOUT_MS,
        responseType: "text",
        headers: { "User-Agent": "AliadosCS2Bot/1.0" },
      },
    );

    const xml = String(xmlRes.data || "");
    const match =
      xml.match(/<avatarFull><!\[CDATA\[([^\]]+)\]\]><\/avatarFull>/i) ||
      xml.match(/<avatarFull>([^<]+)<\/avatarFull>/i);

    if (!match || !match[1]) {
      avatarCache.set(steamid64, {
        dataUri: null,
        expiresAt: now + AVATAR_FAIL_TTL_MS,
      });
      return null;
    }

    const avatarUrl = match[1].trim();
    const imgRes = await axios.get(avatarUrl, {
      timeout: STEAM_TIMEOUT_MS,
      responseType: "arraybuffer",
      headers: { "User-Agent": "AliadosCS2Bot/1.0" },
    });

    const contentType =
      (imgRes.headers && imgRes.headers["content-type"]) || "image/jpeg";
    const b64 = Buffer.from(imgRes.data).toString("base64");
    const dataUri = `data:${contentType};base64,${b64}`;

    avatarCache.set(steamid64, {
      dataUri,
      expiresAt: now + AVATAR_CACHE_TTL_MS,
    });
    return dataUri;
  } catch (err) {
    avatarCache.set(steamid64, {
      dataUri: null,
      expiresAt: now + AVATAR_FAIL_TTL_MS,
    });
    return null;
  }
}

function buildEloSparklineSvg(eloHistory, accentColor) {
  const points =
    Array.isArray(eloHistory) && eloHistory.length > 0
      ? eloHistory.slice(-14).map((v) => Number(v))
      : [1100];

  const W = 410;
  const H = 96;
  const padX = 14;
  const padY = 14;

  const minRaw = Math.min(...points);
  const maxRaw = Math.max(...points);
  const span = Math.max(20, maxRaw - minRaw);
  const minVal = minRaw - span * 0.12;
  const maxVal = maxRaw + span * 0.12;

  const coords = points.map((val, i) => {
    const x =
      points.length === 1
        ? W / 2
        : padX + (i / (points.length - 1)) * (W - padX * 2);
    const norm = (val - minVal) / (maxVal - minVal || 1);
    const y = H - padY - norm * (H - padY * 2);
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, val };
  });

  if (coords.length === 1) {
    const c = coords[0];
    return `
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
        <line x1="${padX}" y1="${c.y}" x2="${W - padX}" y2="${c.y}" stroke="${accentColor}" stroke-width="2.5" stroke-dasharray="6 5" opacity="0.65"/>
        <circle cx="${W - padX}" cy="${c.y}" r="5" fill="${accentColor}" stroke="#0b0f17" stroke-width="2"/>
      </svg>
    `;
  }

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x} ${c.y}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${H - 2} L ${coords[0].x} ${H - 2} Z`;
  const last = coords[coords.length - 1];

  return `
    <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="eloFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${accentColor}" stop-opacity="0.38"/>
          <stop offset="100%" stop-color="${accentColor}" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      <line x1="${padX}" y1="${H / 2}" x2="${W - padX}" y2="${H / 2}" stroke="rgba(255,255,255,0.07)" stroke-width="1" stroke-dasharray="4 4"/>
      <path d="${areaPath}" fill="url(#eloFill)"/>
      <path d="${linePath}" fill="none" stroke="${accentColor}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${coords
        .slice(0, -1)
        .map(
          (c) =>
            `<circle cx="${c.x}" cy="${c.y}" r="2.8" fill="#111827" stroke="${accentColor}" stroke-width="1.8"/>`,
        )
        .join("")}
      <circle cx="${last.x}" cy="${last.y}" r="5.5" fill="${accentColor}" stroke="#0b0f17" stroke-width="2.5"/>
    </svg>
  `;
}

function buildLevelRingSvg(level, progress, color) {
  const r = 36;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, Number(progress || 0)));
  const offset = circ * (1 - pct / 100);

  return `
    <svg viewBox="0 0 92 92" width="88" height="88" xmlns="http://www.w3.org/2000/svg">
      <circle cx="46" cy="46" r="${r}" fill="rgba(15,23,42,0.85)" stroke="rgba(255,255,255,0.10)" stroke-width="7"/>
      <circle cx="46" cy="46" r="${r}" fill="none" stroke="${color}" stroke-width="7"
        stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 46 46)"/>
      <text x="46" y="38" text-anchor="middle" fill="rgba(255,255,255,0.55)" font-size="10" font-weight="700" letter-spacing="1.2">LVL</text>
      <text x="46" y="61" text-anchor="middle" fill="${color}" font-size="28" font-weight="900">${escapeHtml(level)}</text>
    </svg>
  `;
}

function buildProfileCardHtml({
  player,
  statsData,
  semanal,
  avatarDataUri,
  siteUrl,
}) {
  const accent = player.level_color || "#eab308";
  const matches = Number(player.matches || 0);
  const rating = Number(player.rating || 0);
  const kd = Number(player.kd || 0);
  const adr = Number(player.adr || 0);
  const hs = Number(player.hs_pct || 0);
  const wr = Number(player.winrate || 0);

  const ratingColor =
    matches === 0
      ? "#94a3b8"
      : rating >= 1.15
        ? "#4ade80"
        : rating >= 0.95
          ? "#facc15"
          : "#f87171";

  const kdColor =
    matches === 0
      ? "#94a3b8"
      : kd >= 1.1
        ? "#4ade80"
        : kd >= 0.9
          ? "#e2e8f0"
          : "#f87171";

  const inicial = escapeHtml((player.name || "?").trim().charAt(0).toUpperCase());

  const avatarHtml = avatarDataUri
    ? `<img class="avatar-img" src="${avatarDataUri}" alt="avatar"/>`
    : `<div class="avatar-fallback" style="background:linear-gradient(135deg,${accent}33,#1e293b);color:${accent};">${inicial}</div>`;

  // Badges (VIP, On Fire, Troféus, Zoeira)
  const badges = [];
  if (player.is_vip) {
    badges.push(`<span class="badge badge-vip">★ VIP</span>`);
  }
  if (player.on_fire) {
    badges.push(
      `<span class="badge badge-fire">ON FIRE • ${player.win_streak}V</span>`,
    );
  }
  if ((player.trophies_count || 0) > 0) {
    badges.push(
      `<span class="badge badge-gold">${player.trophies_count}x CAMPEÃO</span>`,
    );
  }
  const premiosBons = (statsData?.zoeira?.best || []).filter(
    (a) => a?.winner?.steamid64 === player.steamid64,
  );
  for (const a of premiosBons.slice(0, 2)) {
    badges.push(
      `<span class="badge badge-good">${escapeHtml(a.title)}</span>`,
    );
  }
  const premiosRuins = (statsData?.zoeira?.worst || []).filter(
    (a) => a?.winner?.steamid64 === player.steamid64,
  );
  for (const a of premiosRuins.slice(0, 2)) {
    badges.push(
      `<span class="badge badge-bad">${escapeHtml(a.title)}</span>`,
    );
  }

  const proxLvlTxt = player.level_next_elo
    ? `Faltam ${Math.max(0, player.level_next_elo - player.elo)} p/ Lvl ${player.level + 1}`
    : "Nível Máximo";

  const formHtml =
    Array.isArray(player.form) && player.form.length > 0
      ? player.form
          .slice(0, 5)
          .map((r) =>
            r === "W"
              ? `<span class="form-pill form-w">W</span>`
              : `<span class="form-pill form-l">L</span>`,
          )
          .join("")
      : `<span class="muted">Sem jogos</span>`;

  let semanalHtml = `<span class="week-pill week-neutral">Sem jogos 7d</span>`;
  if (semanal && semanal.jogos > 0) {
    const sinal = semanal.eloDelta >= 0 ? "+" : "";
    const cls =
      semanal.eloDelta > 0
        ? "week-pos"
        : semanal.eloDelta < 0
          ? "week-neg"
          : "week-neutral";
    semanalHtml = `<span class="week-pill ${cls}">${sinal}${semanal.eloDelta} ELO (7d • ${semanal.vitorias}V/${semanal.derrotas}D)</span>`;
  }

  let bestMapHtml = `<div class="map-box muted">Sem mapas na temporada</div>`;
  if (Array.isArray(player.maps) && player.maps.length > 0) {
    const best = [...player.maps].sort(
      (a, b) => b.winrate - a.winrate || b.kd - a.kd,
    )[0];
    const mapLabel = escapeHtml(
      String(best.map || "").replace(/^de_/i, "").toUpperCase(),
    );
    bestMapHtml = `
      <div class="map-box">
        <div>
          <div class="map-tag">MELHOR MAPA</div>
          <div class="map-name">${mapLabel}</div>
        </div>
        <div class="map-stats">
          <div class="map-wr">${best.winrate}% WR</div>
          <div class="map-kd">K/D ${best.kd} • ${best.wins}V/${best.matches - best.wins}D</div>
        </div>
      </div>
    `;
  }

  const sparkline = buildEloSparklineSvg(
    player.elo_history && player.elo_history.length > 0
      ? player.elo_history
      : [player.elo || 1100],
    accent,
  );
  const levelRing = buildLevelRingSvg(
    player.level,
    player.level_progress,
    accent,
  );

  const eloMin =
    player.elo_history && player.elo_history.length > 0
      ? Math.min(...player.elo_history)
      : player.elo;
  const eloMax =
    player.elo_history && player.elo_history.length > 0
      ? Math.max(...player.elo_history)
      : player.elo;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 960px;
    height: 560px;
    overflow: hidden;
    font-family: 'Ubuntu', 'Liberation Sans', 'DejaVu Sans', sans-serif;
    background: #090d16;
    color: #f8fafc;
    position: relative;
  }
  .bg-glow {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(circle at 86% 14%, ${accent}33 0%, transparent 45%),
      radial-gradient(circle at 12% 90%, rgba(56,189,248,0.16) 0%, transparent 45%),
      linear-gradient(145deg, #0b1120 0%, #090d16 55%, #0f172a 100%);
  }
  .bg-grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px);
    background-size: 36px 36px;
  }
  .top-stripe {
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 4px;
    background: linear-gradient(90deg, ${accent}, #38bdf8, ${accent});
  }
  .container {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    padding: 26px 30px 18px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  /* HEADER */
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }
  .header-left {
    display: flex;
    align-items: center;
    gap: 20px;
    min-width: 0;
    flex: 1;
  }
  .avatar-wrap {
    position: relative;
    width: 102px;
    height: 102px;
    flex-shrink: 0;
  }
  .avatar-img, .avatar-fallback {
    width: 102px;
    height: 102px;
    border-radius: 18px;
    object-fit: cover;
    border: 3px solid ${accent};
    box-shadow: 0 0 24px ${accent}44;
  }
  .avatar-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 46px;
    font-weight: 900;
  }
  .rank-chip {
    position: absolute;
    bottom: -8px;
    right: -8px;
    background: #0f172a;
    border: 2px solid ${accent};
    color: #fff;
    font-size: 14px;
    font-weight: 900;
    padding: 3px 9px;
    border-radius: 999px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.6);
  }
  .identity {
    min-width: 0;
    flex: 1;
  }
  .brand-tag {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 2px;
    color: ${accent};
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .player-name {
    font-size: 34px;
    font-weight: 900;
    color: #ffffff;
    line-height: 1.1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 500px;
  }
  .badges-row {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 10px;
  }
  .badge {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.4px;
    padding: 4px 10px;
    border-radius: 999px;
    text-transform: uppercase;
  }
  .badge-vip {
    background: linear-gradient(135deg, rgba(250,204,21,0.32), rgba(245,158,11,0.18));
    border: 1px solid rgba(250,204,21,0.85);
    color: #fef08a;
    box-shadow: 0 0 10px rgba(250,204,21,0.22);
  }
  .badge-fire {
    background: rgba(249,115,22,0.22);
    border: 1px solid rgba(249,115,22,0.65);
    color: #fdba74;
  }
  .badge-gold {
    background: rgba(234,179,8,0.20);
    border: 1px solid rgba(234,179,8,0.65);
    color: #fde047;
  }
  .badge-good {
    background: rgba(34,197,94,0.18);
    border: 1px solid rgba(34,197,94,0.55);
    color: #86efac;
  }
  .badge-bad {
    background: rgba(239,68,68,0.18);
    border: 1px solid rgba(239,68,68,0.55);
    color: #fca5a5;
  }
  .header-right {
    display: flex;
    align-items: center;
    gap: 14px;
    background: rgba(15,23,42,0.72);
    border: 1px solid rgba(255,255,255,0.10);
    border-radius: 16px;
    padding: 8px 16px 8px 14px;
    flex-shrink: 0;
  }
  .elo-meta {
    text-align: right;
  }
  .elo-val {
    font-size: 30px;
    font-weight: 900;
    color: #ffffff;
    line-height: 1;
  }
  .elo-unit {
    font-size: 12px;
    font-weight: 800;
    color: ${accent};
    letter-spacing: 1px;
  }
  .elo-next {
    font-size: 11px;
    color: #94a3b8;
    margin-top: 5px;
  }
  /* KPI ROW */
  .kpi-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 14px;
  }
  .kpi-card {
    background: rgba(15,23,42,0.72);
    border: 1px solid rgba(255,255,255,0.09);
    border-radius: 14px;
    padding: 14px 16px;
  }
  .kpi-label {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 1.2px;
    color: #94a3b8;
    text-transform: uppercase;
  }
  .kpi-value {
    font-size: 32px;
    font-weight: 900;
    margin-top: 4px;
    line-height: 1.05;
  }
  .kpi-sub {
    font-size: 12px;
    color: #94a3b8;
    margin-top: 4px;
  }
  /* BOTTOM PANELS */
  .bottom-row {
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    gap: 14px;
  }
  .panel {
    background: rgba(15,23,42,0.72);
    border: 1px solid rgba(255,255,255,0.09);
    border-radius: 14px;
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  .panel-title {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 1.2px;
    color: #94a3b8;
    text-transform: uppercase;
  }
  .week-pill {
    font-size: 11px;
    font-weight: 800;
    padding: 3px 9px;
    border-radius: 999px;
  }
  .week-pos { background: rgba(34,197,94,0.18); color: #4ade80; border: 1px solid rgba(34,197,94,0.45); }
  .week-neg { background: rgba(239,68,68,0.18); color: #f87171; border: 1px solid rgba(239,68,68,0.45); }
  .week-neutral { background: rgba(148,163,184,0.15); color: #cbd5e1; border: 1px solid rgba(148,163,184,0.3); }
  .chart-wrap {
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 2px 0;
  }
  .chart-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 6px;
  }
  .form-row {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .form-label {
    font-size: 11px;
    color: #94a3b8;
    font-weight: 700;
    margin-right: 4px;
  }
  .form-pill {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .form-w { background: rgba(34,197,94,0.25); color: #4ade80; border: 1px solid rgba(34,197,94,0.55); }
  .form-l { background: rgba(239,68,68,0.22); color: #f87171; border: 1px solid rgba(239,68,68,0.55); }
  .range-txt {
    font-size: 11px;
    color: #64748b;
    font-weight: 700;
  }
  /* RIGHT IMPACT PANEL */
  .mini-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin-top: 4px;
  }
  .mini-stat {
    background: rgba(2,6,23,0.45);
    border: 1px solid rgba(255,255,255,0.06);
    border-radius: 10px;
    padding: 8px 10px;
  }
  .mini-label {
    font-size: 10px;
    color: #94a3b8;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.6px;
  }
  .mini-val {
    font-size: 18px;
    font-weight: 900;
    color: #f8fafc;
    margin-top: 2px;
  }
  .map-box {
    margin-top: 10px;
    background: linear-gradient(90deg, ${accent}1c, rgba(2,6,23,0.5));
    border: 1px solid ${accent}44;
    border-radius: 10px;
    padding: 10px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .map-tag {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 1px;
    color: ${accent};
  }
  .map-name {
    font-size: 18px;
    font-weight: 900;
    color: #ffffff;
  }
  .map-stats { text-align: right; }
  .map-wr { font-size: 16px; font-weight: 900; color: #4ade80; }
  .map-kd { font-size: 11px; color: #cbd5e1; }
  .muted { color: #64748b; font-size: 12px; }
  /* FOOTER */
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: #64748b;
    padding-top: 4px;
    border-top: 1px solid rgba(255,255,255,0.06);
  }
  .footer strong { color: #94a3b8; }
</style>
</head>
<body>
  <div class="bg-glow"></div>
  <div class="bg-grid"></div>
  <div class="top-stripe"></div>
  <div class="container">
    <div class="header">
      <div class="header-left">
        <div class="avatar-wrap">
          ${avatarHtml}
          <div class="rank-chip">#${escapeHtml(player.rank)}</div>
        </div>
        <div class="identity">
          <div class="brand-tag">ALIADOS GAMING • SEASON PROFILE</div>
          <div class="player-name">${escapeHtml(player.name)}</div>
          <div class="badges-row">
            ${badges.length > 0 ? badges.join("") : `<span class="badge" style="background:rgba(148,163,184,0.14);color:#cbd5e1;border:1px solid rgba(148,163,184,0.28);">${matches > 0 ? `${matches} PARTIDAS NA TEMPORADA` : "SEM PARTIDAS NA TEMPORADA"}</span>`}
          </div>
        </div>
      </div>
      <div class="header-right">
        <div class="elo-meta">
          <div class="elo-val">${escapeHtml(player.elo)}</div>
          <div class="elo-unit">ELO • ${escapeHtml(player.level_label || `LEVEL ${player.level}`)}</div>
          <div class="elo-next">${escapeHtml(proxLvlTxt)}</div>
        </div>
        ${levelRing}
      </div>
    </div>

    <div class="kpi-row">
      <div class="kpi-card">
        <div class="kpi-label">HLTV Rating</div>
        <div class="kpi-value" style="color:${ratingColor};">${matches > 0 ? rating.toFixed(2) : "—"}</div>
        <div class="kpi-sub">${matches > 0 ? `${player.mvp_count || 0}x MVP na temporada` : "Aguardando jogos"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">K/D Ratio</div>
        <div class="kpi-value" style="color:${kdColor};">${matches > 0 ? kd.toFixed(2) : "—"}</div>
        <div class="kpi-sub">${player.kills || 0}K / ${player.deaths || 0}D / ${player.assists || 0}A</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">ADR / Headshot</div>
        <div class="kpi-value" style="color:#38bdf8;">${matches > 0 ? adr.toFixed(1) : "—"}</div>
        <div class="kpi-sub">${matches > 0 ? `${hs.toFixed(1)}% HS (${player.head_shot_kills || 0} HS)` : "Dano médio/round"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Winrate</div>
        <div class="kpi-value" style="color:${wr >= 50 ? "#4ade80" : matches > 0 ? "#f87171" : "#94a3b8"};">${matches > 0 ? `${wr}%` : "—"}</div>
        <div class="kpi-sub">${player.wins || 0}V / ${player.losses || 0}D (${matches} jogos)</div>
      </div>
    </div>

    <div class="bottom-row">
      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">Evolução de ELO</div>
          ${semanalHtml}
        </div>
        <div class="chart-wrap">${sparkline}</div>
        <div class="chart-foot">
          <div class="form-row">
            <span class="form-label">FORMA:</span>
            ${formHtml}
          </div>
          <div class="range-txt">Min ${eloMin} • Max ${eloMax}</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div class="panel-title">Impacto &amp; Utilitárias</div>
          <span class="range-txt">Entry ${player.entry_pct || 0}%</span>
        </div>
        <div class="mini-grid">
          <div class="mini-stat">
            <div class="mini-label">Multi-kills</div>
            <div class="mini-val">${player.multikills_total || 0}</div>
          </div>
          <div class="mini-stat">
            <div class="mini-label">Clutches</div>
            <div class="mini-val">${player.clutches_won || 0}</div>
          </div>
          <div class="mini-stat">
            <div class="mini-label">Util / Jogo</div>
            <div class="mini-val">${Math.round(player.utility_damage_per_match || 0)}<span style="font-size:11px;color:#94a3b8;font-weight:700;"> dmg</span></div>
          </div>
        </div>
        ${bestMapHtml}
      </div>
    </div>

    <div class="footer">
      <span><strong>${escapeHtml(siteUrl || "aliadosgaming.duckdns.org:8888")}</strong></span>
      <span>MatchZy Stats • FACEIT Level System</span>
    </div>
  </div>
</body>
</html>`;
}

async function renderProfileCardPng({
  player,
  statsData,
  semanal,
  siteUrl,
  browser = null,
}) {
  const avatarDataUri = await fetchSteamAvatarDataUri(player.steamid64);
  const html = buildProfileCardHtml({
    player,
    statsData,
    semanal,
    avatarDataUri,
    siteUrl,
  });

  const res = await renderHtmlToPng({
    html,
    width: 960,
    height: 560,
    filename: `perfil_${player.steamid64 || "aliados"}.png`,
    browser,
  });

  return {
    ...res,
    hasAvatar: Boolean(avatarDataUri),
  };
}

// ─── CARD VISUAL DE DUELO X1 (!x1) ────────────────────────────────────────────

function buildX1CardHtml({
  p1,
  p2,
  h2h,
  avatar1DataUri,
  avatar2DataUri,
  siteUrl,
}) {
  const c1 = "#38bdf8"; // Azul P1
  const c2 = "#f43f5e"; // Vermelho P2

  const metricas = [
    {
      label: "ELO",
      v1: Number(p1.elo || 0),
      v2: Number(p2.elo || 0),
      fmt: (v) => String(Math.round(v)),
    },
    {
      label: "HLTV RATING",
      v1: Number(p1.rating || 0),
      v2: Number(p2.rating || 0),
      fmt: (v) => v.toFixed(2),
    },
    {
      label: "K/D RATIO",
      v1: Number(p1.kd || 0),
      v2: Number(p2.kd || 0),
      fmt: (v) => v.toFixed(2),
    },
    {
      label: "ADR",
      v1: Number(p1.adr || 0),
      v2: Number(p2.adr || 0),
      fmt: (v) => v.toFixed(1),
    },
    {
      label: "HEADSHOT %",
      v1: Number(p1.hs_pct || 0),
      v2: Number(p2.hs_pct || 0),
      fmt: (v) => `${v.toFixed(1)}%`,
    },
    {
      label: "WINRATE",
      v1: Number(p1.winrate || 0),
      v2: Number(p2.winrate || 0),
      fmt: (v) => `${Math.round(v)}%`,
    },
    {
      label: "MVPs",
      v1: Number(p1.mvp_count || 0),
      v2: Number(p2.mvp_count || 0),
      fmt: (v) => String(Math.round(v)),
    },
    {
      label: "DANO UTIL / JOGO",
      v1: Number(p1.utility_damage_per_match || 0),
      v2: Number(p2.utility_damage_per_match || 0),
      fmt: (v) => v.toFixed(1),
    },
    {
      label: "CEGOS / JOGO",
      v1: Number(p1.enemies_flashed_per_match || 0),
      v2: Number(p2.enemies_flashed_per_match || 0),
      fmt: (v) => v.toFixed(1),
    },
  ];

  let pts1 = 0;
  let pts2 = 0;
  const rowsHtml = metricas
    .map((m) => {
      const win1 = m.v1 > m.v2;
      const win2 = m.v2 > m.v1;
      if (win1) pts1++;
      else if (win2) pts2++;

      const maxV = Math.max(m.v1, m.v2, 0.0001);
      const pct1 = m.v1 <= 0 ? 4 : Math.max(10, Math.round((m.v1 / maxV) * 100));
      const pct2 = m.v2 <= 0 ? 4 : Math.max(10, Math.round((m.v2 / maxV) * 100));

      return `
        <div class="stat-row">
          <div class="val-left ${win1 ? "win-p1" : "lose-val"}">
            ${win1 ? '<span class="win-dot dot-p1"></span>' : ""}
            <span>${escapeHtml(m.fmt(m.v1))}</span>
          </div>
          <div class="bar-left-track">
            <div class="bar-left-fill ${win1 ? "bar-p1-win" : "bar-p1-dim"}" style="width:${pct1}%;"></div>
          </div>
          <div class="stat-label">${escapeHtml(m.label)}</div>
          <div class="bar-right-track">
            <div class="bar-right-fill ${win2 ? "bar-p2-win" : "bar-p2-dim"}" style="width:${pct2}%;"></div>
          </div>
          <div class="val-right ${win2 ? "win-p2" : "lose-val"}">
            <span>${escapeHtml(m.fmt(m.v2))}</span>
            ${win2 ? '<span class="win-dot dot-p2"></span>' : ""}
          </div>
        </div>
      `;
    })
    .join("");

  const init1 = escapeHtml((p1.name || "?").trim().charAt(0).toUpperCase());
  const init2 = escapeHtml((p2.name || "?").trim().charAt(0).toUpperCase());

  const av1Html = avatar1DataUri
    ? `<img class="avatar-img av-p1" src="${avatar1DataUri}" alt="p1"/>`
    : `<div class="avatar-fallback av-p1">${init1}</div>`;
  const av2Html = avatar2DataUri
    ? `<img class="avatar-img av-p2" src="${avatar2DataUri}" alt="p2"/>`
    : `<div class="avatar-fallback av-p2">${init2}</div>`;

  const hasDuels = h2h && Number(h2h.duelsTotal || 0) > 0;
  const duelMapsTxt =
    hasDuels && Number(h2h.demosWithDuels || 0) > 0
      ? ` • ${h2h.demosWithDuels} ${h2h.demosWithDuels === 1 ? "mapa" : "mapas"}`
      : "";
  const contraHtml = hasDuels
    ? `<div class="h2h-big"><span style="color:${c1};">${h2h.p1DuelKills}</span> <span class="h2h-x">×</span> <span style="color:${c2};">${h2h.p2DuelKills}</span></div>
         <div class="h2h-sub">${h2h.duelsTotal} kills 1v1 • HS ${h2h.p1DuelHs || 0}×${h2h.p2DuelHs || 0}${duelMapsTxt}</div>`
    : `<div class="h2h-empty">Sem trocações</div>
         <div class="h2h-sub">Ainda sem kills 1v1 nas demos</div>`;

  const juntosHtml =
    h2h && h2h.juntosTotal > 0
      ? `<div class="h2h-big" style="color:${h2h.juntosWinrate >= 50 ? "#4ade80" : "#f87171"};">${h2h.juntosWinrate}% WR</div>
         <div class="h2h-sub">${h2h.juntosWins}V / ${h2h.juntosLosses}D em ${h2h.juntosTotal} jogo(s)</div>`
      : `<div class="h2h-empty">Sem jogos juntos</div>
         <div class="h2h-sub">Ainda não caíram no mesmo time</div>`;

  let verdictTitle = "EMPATE TÉCNICO";
  let verdictSub = `Placar igualado (${pts1} × ${pts2}) — resolve no server!`;
  let verdictAccent = "#facc15";
  if (pts1 > pts2) {
    verdictTitle = `${p1.name} VENCE`;
    verdictSub = `Superior em ${pts1} de ${pts1 + pts2} quesitos`;
    verdictAccent = c1;
  } else if (pts2 > pts1) {
    verdictTitle = `${p2.name} VENCE`;
    verdictSub = `Superior em ${pts2} de ${pts1 + pts2} quesitos`;
    verdictAccent = c2;
  }

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1000px;
    height: 655px;
    overflow: hidden;
    font-family: 'Ubuntu', 'Liberation Sans', 'DejaVu Sans', sans-serif;
    background: #090d16;
    color: #f8fafc;
    position: relative;
  }
  .bg-glow {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(circle at 12% 18%, rgba(56,189,248,0.24) 0%, transparent 45%),
      radial-gradient(circle at 88% 18%, rgba(244,63,94,0.24) 0%, transparent 45%),
      linear-gradient(180deg, #0b1120 0%, #090d16 55%, #0f172a 100%);
  }
  .bg-grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px);
    background-size: 36px 36px;
  }
  .top-stripe {
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 4px;
    background: linear-gradient(90deg, ${c1} 0%, #facc15 50%, ${c2} 100%);
  }
  .container {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    padding: 22px 28px 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  /* HERO FACE-OFF */
  .hero {
    display: grid;
    grid-template-columns: 1fr 164px 1fr;
    align-items: center;
    gap: 14px;
  }
  .fighter {
    display: flex;
    align-items: center;
    gap: 14px;
    background: rgba(15,23,42,0.72);
    border: 1px solid rgba(255,255,255,0.09);
    border-radius: 16px;
    padding: 12px 14px;
    min-width: 0;
  }
  .fighter-p1 { border-left: 4px solid ${c1}; }
  .fighter-p2 { flex-direction: row-reverse; text-align: right; border-right: 4px solid ${c2}; }
  .avatar-wrap {
    position: relative;
    width: 84px;
    height: 84px;
    flex-shrink: 0;
  }
  .avatar-img, .avatar-fallback {
    width: 84px;
    height: 84px;
    border-radius: 14px;
    object-fit: cover;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 38px;
    font-weight: 900;
  }
  .av-p1 { border: 3px solid ${c1}; box-shadow: 0 0 18px rgba(56,189,248,0.35); background: rgba(56,189,248,0.16); color: ${c1}; }
  .av-p2 { border: 3px solid ${c2}; box-shadow: 0 0 18px rgba(244,63,94,0.35); background: rgba(244,63,94,0.16); color: ${c2}; }
  .rank-chip {
    position: absolute;
    bottom: -7px;
    right: -7px;
    background: #0f172a;
    border: 2px solid #94a3b8;
    color: #fff;
    font-size: 11px;
    font-weight: 900;
    padding: 2px 7px;
    border-radius: 999px;
  }
  .fighter-p1 .rank-chip { border-color: ${c1}; }
  .fighter-p2 .rank-chip { right: auto; left: -7px; border-color: ${c2}; }
  .fighter-info { min-width: 0; flex: 1; }
  .fighter-name {
    font-size: 22px;
    font-weight: 900;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .fighter-pills {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
  }
  .fighter-p2 .fighter-pills { justify-content: flex-end; }
  .lvl-pill {
    font-size: 11px;
    font-weight: 900;
    padding: 2px 8px;
    border-radius: 999px;
    color: #0b1120;
  }
  .elo-pill {
    font-size: 12px;
    font-weight: 800;
    color: #e2e8f0;
  }
  .fighter-sub {
    font-size: 11px;
    color: #94a3b8;
    margin-top: 5px;
  }
  /* CENTER VS */
  .vs-center {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .vs-kicker {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 2px;
    color: #facc15;
    text-transform: uppercase;
  }
  .vs-badge {
    margin-top: 4px;
    font-size: 30px;
    font-weight: 900;
    letter-spacing: 2px;
    color: #ffffff;
    text-shadow: 0 0 18px rgba(250,204,21,0.45);
    line-height: 1;
  }
  .score-pill {
    margin-top: 8px;
    background: rgba(15,23,42,0.88);
    border: 1px solid rgba(255,255,255,0.14);
    border-radius: 999px;
    padding: 4px 16px;
    font-size: 18px;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  /* COMPARISON BARS */
  .bars-panel {
    background: rgba(15,23,42,0.72);
    border: 1px solid rgba(255,255,255,0.09);
    border-radius: 16px;
    padding: 13px 18px;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .stat-row {
    display: grid;
    grid-template-columns: 88px 1fr 136px 1fr 88px;
    align-items: center;
    gap: 10px;
  }
  .val-left, .val-right {
    font-size: 16px;
    font-weight: 900;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .val-left { justify-content: flex-end; }
  .val-right { justify-content: flex-start; }
  .win-p1 { color: ${c1}; }
  .win-p2 { color: ${c2}; }
  .lose-val { color: #94a3b8; font-weight: 700; }
  .win-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .dot-p1 { background: ${c1}; box-shadow: 0 0 8px ${c1}; }
  .dot-p2 { background: ${c2}; box-shadow: 0 0 8px ${c2}; }
  .bar-left-track, .bar-right-track {
    height: 12px;
    background: rgba(255,255,255,0.06);
    border-radius: 999px;
    overflow: hidden;
    display: flex;
  }
  .bar-left-track { justify-content: flex-end; }
  .bar-right-track { justify-content: flex-start; }
  .bar-left-fill, .bar-right-fill {
    height: 100%;
    border-radius: 999px;
  }
  .bar-p1-win { background: linear-gradient(90deg, #0284c7, ${c1}); box-shadow: 0 0 10px rgba(56,189,248,0.45); }
  .bar-p1-dim { background: rgba(56,189,248,0.32); }
  .bar-p2-win { background: linear-gradient(90deg, ${c2}, #fb7185); box-shadow: 0 0 10px rgba(244,63,94,0.45); }
  .bar-p2-dim { background: rgba(244,63,94,0.32); }
  .stat-label {
    text-align: center;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.9px;
    color: #cbd5e1;
    background: rgba(2,6,23,0.55);
    border: 1px solid rgba(255,255,255,0.07);
    border-radius: 999px;
    padding: 3px 6px;
  }
  /* BOTTOM H2H & VERDICT */
  .bottom-grid {
    display: grid;
    grid-template-columns: 1fr 1fr 1.25fr;
    gap: 12px;
  }
  .bottom-card {
    background: rgba(15,23,42,0.72);
    border: 1px solid rgba(255,255,255,0.09);
    border-radius: 14px;
    padding: 12px 16px;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .bottom-tag {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 1.2px;
    color: #94a3b8;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .h2h-big {
    font-size: 24px;
    font-weight: 900;
    line-height: 1.1;
  }
  .h2h-x { color: #64748b; font-size: 18px; }
  .h2h-empty {
    font-size: 17px;
    font-weight: 800;
    color: #cbd5e1;
  }
  .h2h-sub {
    font-size: 11px;
    color: #94a3b8;
    margin-top: 3px;
  }
  .verdict-card {
    background: linear-gradient(135deg, ${verdictAccent}22, rgba(15,23,42,0.85));
    border: 1px solid ${verdictAccent}66;
  }
  .verdict-title {
    font-size: 20px;
    font-weight: 900;
    color: ${verdictAccent};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* FOOTER */
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: #64748b;
    padding-top: 4px;
    border-top: 1px solid rgba(255,255,255,0.06);
  }
  .footer strong { color: #94a3b8; }
</style>
</head>
<body>
  <div class="bg-glow"></div>
  <div class="bg-grid"></div>
  <div class="top-stripe"></div>
  <div class="container">
    <div class="hero">
      <div class="fighter fighter-p1">
        <div class="avatar-wrap">
          ${av1Html}
          <div class="rank-chip">#${escapeHtml(p1.rank)}</div>
        </div>
        <div class="fighter-info">
          <div class="fighter-name">${escapeHtml(p1.name)}</div>
          <div class="fighter-pills">
            <span class="lvl-pill" style="background:${escapeHtml(p1.level_color || "#eab308")};">LVL ${escapeHtml(p1.level)}</span>
            <span class="elo-pill">${escapeHtml(p1.elo)} ELO</span>
          </div>
          <div class="fighter-sub">${p1.matches || 0} jogos • ${p1.wins || 0}V / ${p1.losses || 0}D</div>
        </div>
      </div>

      <div class="vs-center">
        <div class="vs-kicker">ALIADOS X1</div>
        <div class="vs-badge">VS</div>
        <div class="score-pill">
          <span style="color:${c1};">${pts1}</span>
          <span style="color:#64748b;font-size:14px;">×</span>
          <span style="color:${c2};">${pts2}</span>
        </div>
      </div>

      <div class="fighter fighter-p2">
        <div class="avatar-wrap">
          ${av2Html}
          <div class="rank-chip">#${escapeHtml(p2.rank)}</div>
        </div>
        <div class="fighter-info">
          <div class="fighter-name">${escapeHtml(p2.name)}</div>
          <div class="fighter-pills">
            <span class="elo-pill">${escapeHtml(p2.elo)} ELO</span>
            <span class="lvl-pill" style="background:${escapeHtml(p2.level_color || "#eab308")};">LVL ${escapeHtml(p2.level)}</span>
          </div>
          <div class="fighter-sub">${p2.matches || 0} jogos • ${p2.wins || 0}V / ${p2.losses || 0}D</div>
        </div>
      </div>
    </div>

    <div class="bars-panel">
      ${rowsHtml}
    </div>

    <div class="bottom-grid">
      <div class="bottom-card">
        <div class="bottom-tag">Trocação Direta (1v1)</div>
        ${contraHtml}
      </div>
      <div class="bottom-card">
        <div class="bottom-tag">Jogando Juntos (Duo)</div>
        ${juntosHtml}
      </div>
      <div class="bottom-card verdict-card">
        <div class="bottom-tag">Veredito dos Quesitos</div>
        <div class="verdict-title">${escapeHtml(verdictTitle)}</div>
        <div class="h2h-sub">${escapeHtml(verdictSub)}</div>
      </div>
    </div>

    <div class="footer">
      <span><strong>${escapeHtml(siteUrl || "aliadosgaming.duckdns.org:8888")}</strong></span>
      <span>ALIADOS GAMING • DUELO X1</span>
    </div>
  </div>
</body>
</html>`;
}

async function renderHtmlToPng({ html, width, height, filename, browser = null }) {
  let targetBrowser = browser;
  let launchedOwnBrowser = false;

  if (
    !targetBrowser ||
    (typeof targetBrowser.isConnected === "function" &&
      !targetBrowser.isConnected())
  ) {
    const puppeteer = require("puppeteer");
    targetBrowser = await puppeteer.launch({
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
      ],
    });
    launchedOwnBrowser = true;
  }

  let page;
  try {
    page = await targetBrowser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1.5 });
    await page.setContent(html, { waitUntil: "domcontentloaded", timeout: 5000 });
    const base64 = await page.screenshot({
      type: "png",
      encoding: "base64",
    });
    return { base64, filename };
  } finally {
    if (page) {
      try {
        await page.close();
      } catch (e) {}
    }
    if (launchedOwnBrowser && targetBrowser) {
      try {
        await targetBrowser.close();
      } catch (e) {}
    }
  }
}

async function renderX1CardPng({ p1, p2, h2h, siteUrl, browser = null }) {
  const [avatar1DataUri, avatar2DataUri] = await Promise.all([
    fetchSteamAvatarDataUri(p1.steamid64),
    fetchSteamAvatarDataUri(p2.steamid64),
  ]);

  const html = buildX1CardHtml({
    p1,
    p2,
    h2h,
    avatar1DataUri,
    avatar2DataUri,
    siteUrl,
  });

  const res = await renderHtmlToPng({
    html,
    width: 1000,
    height: 655,
    filename: `x1_${p1.steamid64 || "p1"}_vs_${p2.steamid64 || "p2"}.png`,
    browser,
  });

  return {
    ...res,
    hasAvatars: [Boolean(avatar1DataUri), Boolean(avatar2DataUri)],
  };
}

// ─── CARD VISUAL DE SCOREBOARD / PÓS-JOGO (!ultimojogo, !partida, Auto) ───────

function formatarDataCard(dateStr) {
  if (!dateStr) return "—";
  const m = String(dateStr).match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/,
  );
  if (!m) return String(dateStr);
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

function buildMatchCardHtml({
  match,
  mvpAvatarDataUri,
  mapBgDataUri,
  siteUrl,
  isAuto = false,
}) {
  const mapClean = String(match.map || "unknown")
    .replace(/^de_/i, "")
    .toUpperCase();
  const dataTxt = formatarDataCard(match.end_time || match.start_time);
  const t1 = match.team1_name || "Time 1";
  const t2 = match.team2_name || "Time 2";
  const s1 = Number(match.team1_score || 0);
  const s2 = Number(match.team2_score || 0);
  const rounds = Number(match.rounds || s1 + s2);
  const w1 = match.winner === t1 || s1 > s2;

  const nomeVenc = w1 ? t1 : t2;
  const scoreVenc = w1 ? s1 : s2;
  const nomePerd = w1 ? t2 : t1;
  const scorePerd = w1 ? s2 : s1;

  const sb = Array.isArray(match.scoreboard) ? match.scoreboard : [];
  const vencedores = sb
    .filter((p) => p.won)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0));
  const perdedores = sb
    .filter((p) => !p.won)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0));

  const mvp = sb.find((p) => p.is_mvp) || match.mvp || vencedores[0] || null;
  const comElo = sb.filter((p) => Number(p.elo_delta || 0) !== 0);
  const maiorAlta = [...comElo].sort((a, b) => b.elo_delta - a.elo_delta)[0];
  const maiorQueda = [...comElo].sort((a, b) => a.elo_delta - b.elo_delta)[0];

  const mvpInitial = escapeHtml(
    ((mvp && mvp.name) || "?").trim().charAt(0).toUpperCase(),
  );
  const mvpAvatarHtml = mvpAvatarDataUri
    ? `<img class="mvp-avatar" src="${mvpAvatarDataUri}" alt="mvp"/>`
    : `<div class="mvp-avatar mvp-fallback">${mvpInitial}</div>`;

  const renderRows = (players) =>
    players
      .slice(0, 6)
      .map((p) => {
        const rtg = Number(p.rating || 0);
        const rtgColor =
          rtg >= 1.15 ? "#4ade80" : rtg >= 0.95 ? "#facc15" : "#f87171";
        const delta = Number(p.elo_delta || 0);
        const eloBadge =
          delta > 0
            ? `<span class="elo-pos">+${delta}</span>`
            : delta < 0
              ? `<span class="elo-neg">${delta}</span>`
              : `<span class="elo-zero">—</span>`;
        return `
          <tr class="${p.is_mvp ? "row-mvp" : ""}">
            <td class="col-name">
              ${p.is_mvp ? '<span class="mvp-tag">MVP</span>' : ""}
              <span class="p-name">${escapeHtml(p.name)}</span>
            </td>
            <td class="col-num">${p.kills}/${p.deaths}/${p.assists}</td>
            <td class="col-num dim">${Math.round(p.adr || 0)}</td>
            <td class="col-num" style="color:${rtgColor};font-weight:900;">${rtg.toFixed(2)}</td>
            <td class="col-elo">${eloBadge}</td>
          </tr>
        `;
      })
      .join("");

  const bgStyle = mapBgDataUri
    ? `background-image: linear-gradient(180deg, rgba(9,13,22,0.58) 0%, rgba(9,13,22,0.92) 48%, #090d16 100%), url('${mapBgDataUri}'); background-size: cover; background-position: center top;`
    : `background: radial-gradient(circle at 50% 10%, rgba(56,189,248,0.22) 0%, transparent 50%), linear-gradient(180deg, #0f172a 0%, #090d16 100%);`;

  const kicker = isAuto
    ? `FIM DE JOGO • PARTIDA #${match.matchid}`
    : `ALIADOS GAMING • PARTIDA #${match.matchid}`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1040px;
    height: 600px;
    overflow: hidden;
    font-family: 'Ubuntu', 'Liberation Sans', 'DejaVu Sans', sans-serif;
    background: #090d16;
    color: #f8fafc;
    position: relative;
  }
  .hero-bg {
    position: absolute;
    inset: 0;
    ${bgStyle}
  }
  .top-stripe {
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 4px;
    background: linear-gradient(90deg, #22c55e 0%, #facc15 50%, #ef4444 100%);
  }
  .container {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    padding: 20px 26px 14px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  /* TOP META */
  .meta-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 1.5px;
    text-transform: uppercase;
    color: #cbd5e1;
  }
  .meta-pill {
    background: rgba(15,23,42,0.78);
    border: 1px solid rgba(255,255,255,0.14);
    padding: 5px 12px;
    border-radius: 999px;
    color: #facc15;
  }
  .meta-right {
    background: rgba(15,23,42,0.72);
    border: 1px solid rgba(255,255,255,0.10);
    padding: 5px 12px;
    border-radius: 999px;
    color: #e2e8f0;
    letter-spacing: 0.6px;
  }
  /* SCORE HERO */
  .score-hero {
    display: grid;
    grid-template-columns: 1fr 220px 1fr;
    align-items: center;
    gap: 16px;
    margin-top: 8px;
  }
  .team-banner {
    background: rgba(15,23,42,0.76);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 14px;
    padding: 12px 18px;
    min-width: 0;
  }
  .team-win {
    border-left: 4px solid #22c55e;
    text-align: left;
  }
  .team-lose {
    border-right: 4px solid #ef4444;
    text-align: right;
  }
  .team-tag {
    font-size: 10px;
    font-weight: 900;
    letter-spacing: 1.6px;
    text-transform: uppercase;
  }
  .tag-win { color: #4ade80; }
  .tag-lose { color: #f87171; }
  .team-title {
    font-size: 24px;
    font-weight: 900;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 2px;
  }
  .score-box {
    background: rgba(9,13,22,0.88);
    border: 1px solid rgba(255,255,255,0.16);
    border-radius: 16px;
    padding: 8px 14px;
    text-align: center;
    box-shadow: 0 8px 24px rgba(0,0,0,0.45);
  }
  .score-nums {
    font-size: 42px;
    font-weight: 900;
    line-height: 1;
    letter-spacing: 2px;
  }
  .score-map {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 2px;
    color: #94a3b8;
    margin-top: 4px;
  }
  /* MVP STRIP */
  .mvp-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    background: linear-gradient(90deg, rgba(234,179,8,0.18), rgba(15,23,42,0.82) 48%, rgba(15,23,42,0.82));
    border: 1px solid rgba(234,179,8,0.42);
    border-radius: 14px;
    padding: 10px 16px;
    margin-top: 10px;
  }
  .mvp-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .mvp-avatar {
    width: 52px;
    height: 52px;
    border-radius: 12px;
    object-fit: cover;
    border: 2px solid #facc15;
    box-shadow: 0 0 14px rgba(250,204,21,0.35);
    flex-shrink: 0;
  }
  .mvp-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(250,204,21,0.2);
    color: #fde047;
    font-size: 24px;
    font-weight: 900;
  }
  .mvp-kicker {
    font-size: 10px;
    font-weight: 900;
    letter-spacing: 1.4px;
    color: #facc15;
    text-transform: uppercase;
  }
  .mvp-name {
    font-size: 20px;
    font-weight: 900;
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 340px;
  }
  .mvp-stats {
    font-size: 12px;
    color: #cbd5e1;
    margin-top: 1px;
  }
  .mvp-chips {
    display: flex;
    gap: 10px;
    flex-shrink: 0;
  }
  .elo-chip {
    background: rgba(2,6,23,0.65);
    border: 1px solid rgba(255,255,255,0.10);
    border-radius: 10px;
    padding: 6px 12px;
    text-align: right;
  }
  .elo-chip-lbl {
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 1px;
    color: #94a3b8;
    text-transform: uppercase;
  }
  .elo-chip-val {
    font-size: 13px;
    font-weight: 900;
    margin-top: 2px;
    white-space: nowrap;
    max-width: 190px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* SCOREBOARD GRID */
  .boards {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-top: 10px;
    flex: 1;
  }
  .board-card {
    background: rgba(15,23,42,0.84);
    border: 1px solid rgba(255,255,255,0.09);
    border-radius: 14px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .board-head {
    padding: 9px 14px;
    font-size: 12px;
    font-weight: 900;
    letter-spacing: 1px;
    text-transform: uppercase;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .head-win {
    background: rgba(34,197,94,0.18);
    border-bottom: 1px solid rgba(34,197,94,0.35);
    color: #86efac;
  }
  .head-lose {
    background: rgba(239,68,68,0.16);
    border-bottom: 1px solid rgba(239,68,68,0.35);
    color: #fca5a5;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th {
    text-align: left;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.8px;
    color: #64748b;
    padding: 8px 10px 6px;
    border-bottom: 1px solid rgba(255,255,255,0.06);
    text-transform: uppercase;
  }
  th.num, td.col-num, td.col-elo { text-align: center; }
  td {
    padding: 10px 10px;
    border-bottom: 1px solid rgba(255,255,255,0.045);
  }
  tr:last-child td { border-bottom: none; }
  tr.row-mvp { background: rgba(250,204,21,0.09); }
  .col-name {
    max-width: 205px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 800;
    color: #f8fafc;
  }
  .mvp-tag {
    display: inline-block;
    background: #facc15;
    color: #090d16;
    font-size: 9px;
    font-weight: 900;
    padding: 1px 5px;
    border-radius: 4px;
    margin-right: 5px;
    vertical-align: middle;
  }
  .p-name { vertical-align: middle; }
  .dim { color: #cbd5e1; }
  .elo-pos {
    display: inline-block;
    background: rgba(34,197,94,0.20);
    color: #4ade80;
    font-size: 11px;
    font-weight: 900;
    padding: 2px 7px;
    border-radius: 999px;
  }
  .elo-neg {
    display: inline-block;
    background: rgba(239,68,68,0.20);
    color: #f87171;
    font-size: 11px;
    font-weight: 900;
    padding: 2px 7px;
    border-radius: 999px;
  }
  .elo-zero { color: #64748b; font-size: 12px; }
  /* FOOTER */
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: #64748b;
    padding-top: 8px;
    margin-top: 8px;
    border-top: 1px solid rgba(255,255,255,0.06);
  }
  .footer strong { color: #94a3b8; }
</style>
</head>
<body>
  <div class="hero-bg"></div>
  <div class="top-stripe"></div>
  <div class="container">
    <div>
      <div class="meta-bar">
        <span class="meta-pill">${escapeHtml(kicker)}</span>
        <span class="meta-right">${escapeHtml(dataTxt)} • ${rounds} ROUNDS</span>
      </div>

      <div class="score-hero">
        <div class="team-banner team-win">
          <div class="team-tag tag-win">VENCEDOR</div>
          <div class="team-title">${escapeHtml(nomeVenc)}</div>
        </div>
        <div class="score-box">
          <div class="score-nums">
            <span style="color:#4ade80;">${scoreVenc}</span>
            <span style="color:#64748b;font-size:28px;">:</span>
            <span style="color:#f87171;">${scorePerd}</span>
          </div>
          <div class="score-map">${escapeHtml(mapClean)}</div>
        </div>
        <div class="team-banner team-lose">
          <div class="team-tag tag-lose">DERROTADO</div>
          <div class="team-title">${escapeHtml(nomePerd)}</div>
        </div>
      </div>

      ${
        mvp
          ? `<div class="mvp-strip">
              <div class="mvp-left">
                ${mvpAvatarHtml}
                <div>
                  <div class="mvp-kicker">MVP DA PARTIDA</div>
                  <div class="mvp-name">${escapeHtml(mvp.name)}</div>
                  <div class="mvp-stats">${mvp.kills}/${mvp.deaths}/${mvp.assists || 0} • ADR ${Math.round(mvp.adr || 0)} • Rating ${Number(mvp.rating || 0).toFixed(2)}</div>
                </div>
              </div>
              <div class="mvp-chips">
                ${
                  maiorAlta && maiorAlta.elo_delta > 0
                    ? `<div class="elo-chip">
                        <div class="elo-chip-lbl">Maior Alta ELO</div>
                        <div class="elo-chip-val" style="color:#4ade80;">${escapeHtml(maiorAlta.name)} (+${maiorAlta.elo_delta})</div>
                      </div>`
                    : ""
                }
                ${
                  maiorQueda && maiorQueda.elo_delta < 0
                    ? `<div class="elo-chip">
                        <div class="elo-chip-lbl">Maior Queda ELO</div>
                        <div class="elo-chip-val" style="color:#f87171;">${escapeHtml(maiorQueda.name)} (${maiorQueda.elo_delta})</div>
                      </div>`
                    : ""
                }
              </div>
            </div>`
          : ""
      }
    </div>

    <div class="boards">
      <div class="board-card">
        <div class="board-head head-win">
          <span>${escapeHtml(nomeVenc)}</span>
          <span>${scoreVenc} ROUNDS</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Jogador</th>
              <th class="num">K/D/A</th>
              <th class="num">ADR</th>
              <th class="num">RTG</th>
              <th class="num">ELO</th>
            </tr>
          </thead>
          <tbody>
            ${renderRows(vencedores)}
          </tbody>
        </table>
      </div>

      <div class="board-card">
        <div class="board-head head-lose">
          <span>${escapeHtml(nomePerd)}</span>
          <span>${scorePerd} ROUNDS</span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Jogador</th>
              <th class="num">K/D/A</th>
              <th class="num">ADR</th>
              <th class="num">RTG</th>
              <th class="num">ELO</th>
            </tr>
          </thead>
          <tbody>
            ${renderRows(perdedores)}
          </tbody>
        </table>
      </div>
    </div>

    <div class="footer">
      <span><strong>${escapeHtml(siteUrl || "aliadosgaming.duckdns.org:8888")}</strong></span>
      <span>Use !partida &lt;ID&gt; para ver outros jogos</span>
    </div>
  </div>
</body>
</html>`;
}

async function renderMatchCardPng({
  match,
  siteUrl,
  isAuto = false,
  browser = null,
}) {
  const sb = Array.isArray(match.scoreboard) ? match.scoreboard : [];
  const mvp = sb.find((p) => p.is_mvp) || match.mvp || null;

  const [mvpAvatarDataUri, mapBgDataUri] = await Promise.all([
    mvp?.steamid64 ? fetchSteamAvatarDataUri(mvp.steamid64) : Promise.resolve(null),
    fetchMapBackgroundDataUri(match.map),
  ]);

  const html = buildMatchCardHtml({
    match,
    mvpAvatarDataUri,
    mapBgDataUri,
    siteUrl,
    isAuto,
  });

  const res = await renderHtmlToPng({
    html,
    width: 1040,
    height: 600,
    filename: `partida_${match.matchid || "latest"}_${match.mapnumber || 0}.png`,
    browser,
  });

  return {
    ...res,
    hasMapBg: Boolean(mapBgDataUri),
    hasMvpAvatar: Boolean(mvpAvatarDataUri),
  };
}

module.exports = {
  limparCacheAvatares,
  fetchSteamAvatarDataUri,
  fetchMapBackgroundDataUri,
  buildProfileCardHtml,
  renderProfileCardPng,
  buildX1CardHtml,
  renderX1CardPng,
  buildMatchCardHtml,
  renderMatchCardPng,
};
