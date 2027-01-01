// cards.js — NBN trading cards: what a card and a pack look like.
//
// Which cards exist, the daily pack and every pull are the server's
// (nbn-api/routers/cards.py). This turns what it sends into cards to draw: a
// card travels as "MIL:antetokounmpo-giannis", and its name and stats come
// from player_seasons.csv.
//
// The pure half (deck, honors, pulled, best) is pinned by tests/cards.test.js.
(function (global) {
  // Printed on the pack and the cards. nbn-api's tests/test_cards.py checks
  // them against the server's.
  const PACK_SIZE = 8;
  const RUN = { silver: 99, gold: 10 };

  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

  /** One season's cards in the server's order, by their key. `list` is
   *  [[team, slug, traded], …]; `rows` is player_seasons.csv. The list is
   *  frozen and the stats aren't, so a row can be missing: that card keeps its
   *  place and shows no stats. `awards` and `brackets` are player_awards.csv
   *  and playoff-brackets.csv, for the lines printed on a card. */
  function deck(list, rows, season, awards = [], brackets = []) {
    const byKey = new Map(), names = new Map(), drafted = new Map(), won = honors(awards, brackets, season);
    for (const r of rows) {
      names.set(r.SLUG, r.PLAYER);
      drafted.set(r.SLUG, r.NBN_DFT_YR);
      if (r.SEASON === season) byKey.set(`${r.TEAM}:${r.SLUG}`, r);
    }
    return new Map(list.map(([team, slug, traded], i) => {
      const key = `${team}:${slug}`;
      return [key, { key, slug, player: names.get(slug) || slug, season, team, traded, stats: byKey.get(key) || {}, no: i + 1, of: list.length,
        rookie: drafted.get(slug) === fullSeason(season).slice(0, 4), honors: won(team, slug, traded) }];
    }));
  }

  // The awards a card prints, biggest first.
  const HONORS = {
    'Most Valuable Player': 'MVP', 'Defensive Player of the Year': 'DPOY', 'Rookie of the Year': 'ROTY',
    'Sixth Man of the Year': '6MOY', 'Most Improved Player': 'MIP', 'All-NBN First Team': 'All-NBN 1st',
    'All-NBN Second Team': 'All-NBN 2nd', 'All-NBN Third Team': 'All-NBN 3rd', 'All-Star': 'All-Star',
    'All-Defense': 'All-Defense', 'All-Rookie': 'All-Rookie',
  };

  /** Who won what in a season: (team, slug, traded) → the lines on that card.
   *  A title goes on the champion's card. Everything else goes on his main
   *  card, not a Traded one. */
  function honors(awards, brackets, season) {
    const final = brackets.find(b => b.SEASON === season && b.ROUND === '4');
    const won = new Map();
    for (const a of awards) {
      if (a.SEASON.slice(0, 5) !== season) continue;   // a title is filed under "24-25 Playoffs"
      won.set(a.SLUG, (won.get(a.SLUG) || new Set()).add(a.AWARD));
    }
    return (team, slug, traded) => {
      const his = won.get(slug) || new Set();
      return [
        ...(final && final.WINNER === team && his.has('Champion') ? ['Champion'] : []),
        ...(traded ? [] : Object.keys(HONORS).filter(a => his.has(a)).map(a => HONORS[a])),
      ];
    };
  }

  /** The cards of an opened pack, ready to draw. */
  function pulled(set, cards) {
    return cards.map(c => ({ ...set.get(c.card), tier: c.tier, serial: c.serial, isNew: !!c.new }));
  }

  /** The card on the front of a season's packs: its MVP. Null if none is on
   *  record. `cards` is a deck; `awards` is player_awards.csv. */
  function coverCard(cards, awards, season) {
    const mvp = awards.find(a => a.SEASON === season && a.AWARD === 'Most Valuable Player');
    return (mvp && [...cards.values()].find(c => c.slug === mvp.SLUG && !c.traded)) || null;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  const TIER = { base: 'Base', silver: 'Silver', gold: 'Gold' };
  const logo = t => `/logos/logo-${t === 'UTA' ? 'uta-dark' : t.toLowerCase()}.png`;
  const badge = t => `<span class="tc-badge"><img src="/logos/sm/logo-${t.toLowerCase()}.webp" alt=""></span>`;
  const fullSeason = s => `20${s}`;

  function nameParts(card) {
    const i = card.player.indexOf(',');
    if (i === -1) return ['', global.nbnPlayerName(card.player)];
    return [global.nbnPlayerName(card.player.slice(i + 1)), global.nbnPlayerName(card.player.slice(0, i))];
  }

  const fullName = card => nameParts(card).join(' ').trim();

  function label(card) {
    const serial = card.serial ? ` ${card.serial} of ${RUN[card.tier]}` : '';
    return `${fullName(card)}, ${card.team} ${card.season}, ${TIER[card.tier]}${serial}${card.traded ? ', Traded' : ''}${card.rookie ? ', rookie card' : ''}${card.honors.map(h => `, ${h}`).join('')}${card.isNew ? ', new' : ''}`;
  }

  function front(card) {
    const [first, last] = nameParts(card);
    // Long surnames shrink to stay on one line.
    const fit = Math.min(1, 9 / Math.max(last.length, 1)).toFixed(3);
    return `<span class="tc-face tc-front">
      <span class="tc-art">
        ${card.tier === 'base' ? '' : '<span class="tc-foil"></span>'}
        <img class="tc-photo" src="/api/players/${encodeURIComponent(card.slug)}/cutout?clear=1" alt="" loading="lazy" onerror="this.remove()">
      </span>
      <span class="tc-season"><img src="/cards/mark.webp" alt="">${global.NBN.esc(fullSeason(card.season))}</span>
      ${card.traded ? '<span class="tc-traded">Traded</span>' : ''}
      ${card.rookie ? '<span class="tc-rc">RC</span>' : ''}
      <span class="tc-plate">
        <span class="tc-first">${global.NBN.esc(first)}</span>
        <span class="tc-last" style="--fit:${fit}">${global.NBN.esc(last)}</span>
        <span class="tc-team">${global.NBN.esc(global.NBN.TEAMS[card.team] || card.team)}</span>
        ${card.serial ? `<span class="tc-serial">${card.serial}/${RUN[card.tier]}</span>` : ''}
      </span>
      ${badge(card.team)}
    </span>`;
  }

  function back(card) {
    const s = card.stats, g = num(s.G) || 1;
    const avg = k => (num(s[k]) / g).toFixed(1);
    const pct = (m, a) => (num(s[a]) ? (100 * num(s[m]) / num(s[a])).toFixed(1) : '–');
    const row = (k, v) => `<span class="tc-stat"><span>${k}</span><b>${global.NBN.esc(v)}</b></span>`;
    return `<span class="tc-face tc-back">
      <span class="tc-back-head">
        <span><span class="tc-back-name">${global.NBN.esc(fullName(card))}</span>
        <span class="tc-back-sub">${global.NBN.esc(fullSeason(card.season))} · ${num(s.G)} games</span></span>
        ${badge(card.team)}
      </span>
      <span class="tc-stats">
        ${row('PTS', avg('PTS'))}${row('REB', avg('REB'))}${row('AST', avg('AST'))}
        ${row('STL', avg('STL'))}${row('BLK', avg('BLK'))}${row('3PM', avg('3PM'))}
        ${row('FG%', pct('FGM', 'FGA'))}${row('3P%', pct('3PM', '3PA'))}${row('FT%', pct('FTM', 'FTA'))}
      </span>
      <span class="tc-high">Season high: ${num(s.HIGH_P)} points</span>
      ${card.honors.length ? `<span class="tc-honors">${card.honors.map(h => `<span>${global.NBN.esc(h)}</span>`).join('')}</span>` : ''}
      <span class="tc-back-foot"><span>${TIER[card.tier]}${card.serial ? ` ${card.serial}/${RUN[card.tier]}` : ''}</span><span>${card.no} of ${card.of}</span></span>
    </span>`;
  }

  const cover = () => '<span class="tc-face tc-cover"><img src="/cards/mark.webp" alt=""></span>';

  /** A card as a button. `reverse` is what its other side shows: the stats
   *  (`back`), or the plain cover it wears in an unopened stack (`cover`). */
  function html(card, { reverse = 'back' } = {}) {
    const hidden = reverse === 'cover';
    return `<button type="button" class="tc tc--${card.tier}${hidden ? ' is-flipped' : ''}${card.isNew ? ' is-new' : ''}" data-team="${global.NBN.esc(card.team)}" aria-label="${hidden ? 'Turn over the next card' : global.NBN.esc(label(card))}">
      <span class="tc-inner">${front(card)}${hidden ? cover() : back(card)}</span>
    </button>`;
  }

  /** A sealed pack. The strip along the top is its own element, to tear off. */
  // `sure` is the tier a gift pack guarantees, if it does.
  function packHtml(season, cover, sure) {
    return `<button type="button" class="pack" data-team="${cover ? global.NBN.esc(cover.team) : ''}" aria-label="Open a ${global.NBN.esc(fullSeason(season))} pack">
      <span class="pack-body">
        ${cover ? `<img class="pack-mark" src="${logo(cover.team)}" alt="">
        <img class="pack-photo" src="/api/players/${encodeURIComponent(cover.slug)}/cutout?clear=1" alt="" onerror="this.remove()">` : ''}
        <span class="pack-brand"><img src="/cards/mark.webp" alt=""><span>NBN<small>Trading Cards</small></span></span>
        <span class="pack-plate">
          <span class="pack-season">${global.NBN.esc(fullSeason(season))}</span>
          ${sure ? `<span class="pack-cover">Guaranteed ${TIER[sure]}</span>`
            : cover ? `<span class="pack-cover">${global.NBN.esc(fullName(cover))}, MVP</span>` : ''}
          <span class="pack-odds">${PACK_SIZE} cards. ${sure ? `One is a ${TIER[sure]} /${RUN[sure]}` : `Look for Silver /${RUN.silver} and Gold /${RUN.gold}`}</span>
        </span>
        <span class="pack-gloss"></span><span class="pack-crimp"></span>
      </span>
      <span class="pack-strip"><span class="pack-gloss"></span><span class="pack-crimp"></span></span>
    </button>`;
  }

  /** The best copy of a card a member has: Gold, then Silver (lowest number
   *  first), then Base. Null if none. `hits` are his binder's numbered cards
   *  from the card's season; `n` is how many Base copies he has. */
  function best(card, hits, n) {
    const mine = hits.filter(h => h.card === card.key);
    const hit = ['gold', 'silver'].map(t => mine.filter(h => h.tier === t).sort((a, b) => a.serial - b.serial)[0]).find(Boolean);
    return hit ? { ...card, tier: hit.tier, serial: hit.serial } : n ? { ...card, tier: 'base' } : null;
  }

  /** The place of a card not owned yet: his photo blacked out. */
  function missing(card) {
    return `<span class="tc-face tc-missing">
      <span class="tc-art"><img class="tc-photo" src="/api/players/${encodeURIComponent(card.slug)}/cutout?clear=1" alt="" loading="lazy" onerror="this.remove()"></span>
      ${card.traded ? '<span class="tc-traded">Traded</span>' : ''}
      <span class="tc-plate"><span class="tc-first">${global.NBN.esc(card.team)} No. ${card.no}</span><span class="tc-name">${global.NBN.esc(fullName(card))}</span></span>
    </span>`;
  }

  /** A card not owned yet, where a card would be. */
  function emptyHtml(card) {
    return `<span class="tc tc--missing">${missing(card)}</span>`;
  }

  /** A place on the season wall: the card's front or its silhouette, as a
   *  link. No back, so a whole season stays light to draw. */
  function slotHtml(card, owned, href) {
    return `<a class="tc ${owned ? `tc--${owned.tier}` : 'tc--missing'}" data-team="${global.NBN.esc(card.team)}" href="${global.NBN.esc(href)}" aria-label="${global.NBN.esc(owned ? label(owned) : `${fullName(card)}, ${card.team}, not collected`)}"><span class="tc-inner">${owned ? front(owned) : missing(card)}</span></a>`;
  }

  global.NbnCards = Object.freeze({ PACK_SIZE, RUN, deck, pulled, coverCard, html, packHtml, best, emptyHtml, slotHtml, label, fullName });
})(typeof window !== 'undefined' ? window : globalThis);
