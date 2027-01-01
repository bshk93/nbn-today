// cards.js — NBN trading cards: which cards exist, what a pack holds, and what
// a card looks like.
//
// One card per player, per team, per finished season, if he played MIN_GAMES
// for that team. The team he played most for has his main card; any other is
// stamped "Traded". A player who only reaches MIN_GAMES across several teams
// gets one card, with the team he played most for.
//
// The page rolls its own packs for now, to settle the look and feel. Once
// packs are claimed for real the server must do the rolling: a pull decided in
// the browser can be picked by whoever owns the browser.
//
// The pure half (checklist, rollPack) is pinned by tests/cards.test.js.
(function (global) {
  const MIN_GAMES = 20;
  const PACK_SIZE = 8;
  // Chance that a pack's last card is one of these. Never both in one pack.
  const ODDS = { gold: 1 / 40, silver: 1 / 4 };
  // Copies of each card that will ever exist, numbered. Base is unlimited.
  const RUN = { silver: 500, gold: 10 };

  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

  /** Seasons with a champion on record, oldest first. */
  function finishedSeasons(standings) {
    return [...new Set(standings.filter(r => r.PLAYOFF_RESULT === 'Champion').map(r => r.SEASON))].sort();
  }

  /** One season's cards, numbered from 1 by team, then by points. */
  function checklist(rows, season) {
    const byPlayer = new Map();
    for (const r of rows) {
      if (r.SEASON !== season || !r.SLUG || !/^[A-Z]{3}$/.test(r.TEAM) || num(r.G) <= 0) continue;
      if (!byPlayer.has(r.SLUG)) byPlayer.set(r.SLUG, []);
      byPlayer.get(r.SLUG).push(r);
    }
    const cards = [];
    for (const stints of byPlayer.values()) {
      stints.sort((a, b) => num(b.G) - num(a.G) || num(b.MIN) - num(a.MIN));
      const total = stints.reduce((s, r) => s + num(r.G), 0);
      stints.forEach((r, i) => {
        if (num(r.G) >= MIN_GAMES || (i === 0 && total >= MIN_GAMES)) {
          cards.push({ slug: r.SLUG, player: r.PLAYER, season, team: r.TEAM, traded: i > 0, stats: r });
        }
      });
    }
    cards.sort((a, b) => a.team.localeCompare(b.team) || num(b.stats.PTS) - num(a.stats.PTS) || a.slug.localeCompare(b.slug));
    cards.forEach((c, i) => { c.no = i + 1; c.of = cards.length; });
    return cards;
  }

  function number(card, tier, rand = Math.random) {
    card.tier = tier;
    card.serial = 1 + Math.floor(rand() * RUN[tier]);
  }

  /** The card on the front of a season's packs: its MVP. Null if none is on
   *  record. `awards` is player_awards.csv. */
  function coverCard(cards, awards, season) {
    const mvp = awards.find(a => a.SEASON === season && a.AWARD === 'Most Valuable Player');
    return (mvp && cards.find(c => c.slug === mvp.SLUG && !c.traded)) || null;
  }

  /** PACK_SIZE different cards; any Silver or Gold is last. */
  function rollPack(cards, rand = Math.random) {
    const pool = cards.slice();
    const pack = [];
    while (pack.length < PACK_SIZE && pool.length) {
      pack.push({ ...pool.splice(Math.floor(rand() * pool.length), 1)[0], tier: 'base' });
    }
    const roll = rand();
    const hit = pack[pack.length - 1];
    if (hit && roll < ODDS.gold) number(hit, 'gold', rand);
    else if (hit && roll < ODDS.gold + ODDS.silver) number(hit, 'silver', rand);
    return pack;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  const TIER = { base: 'Base', silver: 'Silver', gold: 'Gold' };
  const logo = t => `/logos/logo-${t === 'UTA' ? 'uta-dark' : t.toLowerCase()}.png`;
  const fullSeason = s => `20${s}`;

  function nameParts(card) {
    const i = card.player.indexOf(',');
    if (i === -1) return ['', global.nbnPlayerName(card.player)];
    return [global.nbnPlayerName(card.player.slice(i + 1)), global.nbnPlayerName(card.player.slice(0, i))];
  }

  function label(card) {
    const serial = card.serial ? ` ${card.serial} of ${RUN[card.tier]}` : '';
    return `${nameParts(card).join(' ').trim()}, ${card.team} ${card.season}, ${TIER[card.tier]}${serial}${card.traded ? ', Traded' : ''}`;
  }

  function front(card) {
    const [first, last] = nameParts(card);
    // Long surnames shrink to stay on one line.
    const fit = Math.min(1, 9 / Math.max(last.length, 1)).toFixed(3);
    return `<span class="tc-face tc-front">
      <span class="tc-art">
        <img class="tc-mark" src="${logo(card.team)}" alt="" onerror="this.remove()">
        <img class="tc-photo" src="/api/players/${encodeURIComponent(card.slug)}/cutout?clear=1" alt="" onerror="this.remove()">
      </span>
      <span class="tc-season">${global.NBN.esc(fullSeason(card.season))}</span>
      ${card.traded ? '<span class="tc-traded">Traded</span>' : ''}
      ${card.serial ? `<span class="tc-serial">${card.serial}/${RUN[card.tier]}</span>` : ''}
      <span class="tc-plate">
        <span class="tc-first">${global.NBN.esc(first)}</span>
        <span class="tc-last" style="--fit:${fit}">${global.NBN.esc(last)}</span>
        <span class="tc-team">${global.NBN.esc(global.NBN.TEAMS[card.team] || card.team)}</span>
      </span>
      ${card.tier === 'base' ? '' : '<span class="tc-foil"></span>'}
    </span>`;
  }

  function back(card) {
    const s = card.stats, g = num(s.G) || 1;
    const avg = k => (num(s[k]) / g).toFixed(1);
    const pct = (m, a) => (num(s[a]) ? (100 * num(s[m]) / num(s[a])).toFixed(1) : '–');
    const row = (k, v) => `<span class="tc-stat"><span>${k}</span><b>${global.NBN.esc(v)}</b></span>`;
    return `<span class="tc-face tc-back">
      <span class="tc-back-head"><span>No. ${card.no}</span><img src="${logo(card.team)}" alt=""></span>
      <span class="tc-back-name">${global.NBN.esc(nameParts(card).join(' ').trim())}</span>
      <span class="tc-back-sub">${global.NBN.esc(card.team)} · ${global.NBN.esc(fullSeason(card.season))} · ${num(s.G)} games</span>
      <span class="tc-stats">
        ${row('PTS', avg('PTS'))}${row('REB', avg('REB'))}${row('AST', avg('AST'))}
        ${row('STL', avg('STL'))}${row('BLK', avg('BLK'))}${row('3PM', avg('3PM'))}
        ${row('FG%', pct('FGM', 'FGA'))}${row('3P%', pct('3PM', '3PA'))}${row('FT%', pct('FTM', 'FTA'))}
      </span>
      <span class="tc-high">Season high: ${num(s.HIGH_P)} points</span>
      <span class="tc-back-foot"><span>${TIER[card.tier]}${card.serial ? ` ${card.serial}/${RUN[card.tier]}` : ''}</span><span>${card.no} of ${card.of}</span></span>
    </span>`;
  }

  const cover = () => '<span class="tc-face tc-cover"><img src="/cards/mark.webp" alt=""></span>';

  /** A card as a button. `reverse` is what its other side shows: the stats
   *  (`back`), or the plain cover it wears in an unopened stack (`cover`). */
  function html(card, { reverse = 'back' } = {}) {
    const hidden = reverse === 'cover';
    return `<button type="button" class="tc tc--${card.tier}${hidden ? ' is-flipped' : ''}" data-team="${global.NBN.esc(card.team)}" aria-label="${hidden ? 'Turn over the next card' : global.NBN.esc(label(card))}">
      <span class="tc-inner">${front(card)}${hidden ? cover() : back(card)}</span>
    </button>`;
  }

  /** A sealed pack. The strip along the top is its own element, to tear off. */
  function packHtml(season, cover) {
    return `<button type="button" class="pack" data-team="${cover ? global.NBN.esc(cover.team) : ''}" aria-label="Open a ${global.NBN.esc(fullSeason(season))} pack">
      <span class="pack-body">
        ${cover ? `<img class="pack-mark" src="${logo(cover.team)}" alt="">
        <img class="pack-photo" src="/api/players/${encodeURIComponent(cover.slug)}/cutout?clear=1" alt="" onerror="this.remove()">` : ''}
        <span class="pack-brand"><img src="/cards/mark.webp" alt=""><span>NBN<small>Trading Cards</small></span></span>
        <span class="pack-plate">
          <span class="pack-season">${global.NBN.esc(fullSeason(season))}</span>
          ${cover ? `<span class="pack-cover">${global.NBN.esc(nameParts(cover).join(' ').trim())}, MVP</span>` : ''}
          <span class="pack-odds">${PACK_SIZE} cards. Look for Silver /${RUN.silver} and Gold /${RUN.gold}</span>
        </span>
        <span class="pack-gloss"></span><span class="pack-crimp"></span>
      </span>
      <span class="pack-strip"><span class="pack-gloss"></span><span class="pack-crimp"></span></span>
    </button>`;
  }

  global.NbnCards = Object.freeze({ MIN_GAMES, PACK_SIZE, ODDS, RUN, finishedSeasons, checklist, coverCard, rollPack, number, html, packHtml, label });
})(typeof window !== 'undefined' ? window : globalThis);
