// cards.js — NBN trading cards: what a card and a pack look like.
//
// Which cards exist, the daily pack and every pull are the server's
// (nbn-api/routers/cards.py). This turns what it sends into cards to draw: a
// card travels as "MIL:antetokounmpo-giannis", and its name and stats come
// from player_seasons.csv.
//
// A moment is a card for one big game, built around a still from its VOD. It
// travels as its id in the season's `moments` list, and lies on its side.
//
// The pure half (deck, honors, pulled, best, moments) is pinned by
// tests/cards.test.js.
(function (global) {
  // Printed on the pack and the cards. nbn-api's tests/test_cards.py checks
  // them against the server's.
  const PACK_SIZE = 8;
  const PACK_PRICE = 500;
  const BUY_LIMIT = 2;
  const RUN = { silver: 99, gold: 10 };
  const MOMENT_RUN = 10;

  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

  /** One season's cards in the server's order, by their key. `list` is
   *  [[team, slug, traded, main], …]: `traded` is a team he didn't end the
   *  season with, `main` the one card of his that carries his awards (both
   *  can be true). `rows` is player_seasons.csv. The list is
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
    return new Map(list.map(([team, slug, traded, main = !traded], i) => {
      const key = `${team}:${slug}`;
      return [key, { key, slug, player: names.get(slug) || slug, season, team, traded, main, stats: byKey.get(key) || {}, no: i + 1, of: list.length,
        rookie: drafted.get(slug) === fullSeason(season).slice(0, 4), honors: won(team, slug, main) }];
    }));
  }

  // The awards a card prints, biggest first.
  const HONORS = {
    'Most Valuable Player': 'MVP', 'Defensive Player of the Year': 'DPOY', 'Rookie of the Year': 'ROTY',
    'Sixth Man of the Year': '6MOY', 'Most Improved Player': 'MIP', 'All-NBN First Team': 'All-NBN 1st',
    'All-NBN Second Team': 'All-NBN 2nd', 'All-NBN Third Team': 'All-NBN 3rd', 'All-Star': 'All-Star',
    'All-Defense': 'All-Defense', 'All-Rookie': 'All-Rookie',
  };

  // The ones with a seal on the front. The rest are only on the back.
  const SEALS = ['MVP', 'DPOY', 'ROTY', '6MOY', 'MIP'];

  /** Who won what in a season: (team, slug, main) → the lines on that card.
   *  A title goes on the champion's card. Everything else goes on his main
   *  card. */
  function honors(awards, brackets, season) {
    const final = brackets.find(b => b.SEASON === season && b.ROUND === '4');
    const won = new Map();
    for (const a of awards) {
      if (a.SEASON.slice(0, 5) !== season) continue;   // a title is filed under "24-25 Playoffs"
      won.set(a.SLUG, (won.get(a.SLUG) || new Set()).add(a.AWARD));
    }
    return (team, slug, main) => {
      const his = won.get(slug) || new Set();
      return [
        ...(final && final.WINNER === team && his.has('Champion') ? ['Champion'] : []),
        ...(main ? Object.keys(HONORS).filter(a => his.has(a)).map(a => HONORS[a]) : []),
      ];
    };
  }

  /** A season's moments as cards, by id. `list` is the server's `moments`;
   *  the player's name comes from his card in `set`, the season's deck. */
  function moments(list, set, season) {
    const names = new Map([...set.values()].map(c => [c.slug, c.player]));
    return new Map((list || []).map((m, i) => [m.id, {
      ...m, key: m.id, moment: true, season, player: names.get(m.slug) || m.player || m.slug,
      line: m.line || {}, honors: [], no: i + 1, of: list.length,
    }]));
  }

  /** The cards of an opened pack, ready to draw. `set` is a deck, with its
   *  season's moments on `set.moments`. */
  function pulled(set, cards) {
    return cards.map(c => ({ ...(c.tier === 'moment' ? set.moments.get(c.card) : set.get(c.card)), tier: c.tier, serial: c.serial, isNew: !!c.new }));
  }

  /** The card on the front of a season's packs: its MVP. Null if none is on
   *  record. `cards` is a deck; `awards` is player_awards.csv. */
  function coverCard(cards, awards, season) {
    const mvp = awards.find(a => a.SEASON === season && a.AWARD === 'Most Valuable Player');
    return (mvp && [...cards.values()].find(c => c.slug === mvp.SLUG && c.main)) || null;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  const TIER = { base: 'Base', silver: 'Silver', gold: 'Gold', moment: 'Moment' };
  const runOf = tier => (tier === 'moment' ? MOMENT_RUN : RUN[tier]);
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
    const serial = card.serial ? ` ${card.serial} of ${runOf(card.tier)}` : '';
    if (card.moment) {
      return `${momentName(card)}: ${[fullName(card), card.title, card.opp ? `${card.team} vs ${card.opp}` : card.team, card.when || card.date].filter(Boolean).join(', ')}${serial}${card.isNew ? ', new' : ''}`;
    }
    return `${fullName(card)}, ${card.team} ${card.season}, ${TIER[card.tier]}${serial}${card.traded ? ', Traded' : ''}${card.rookie ? ', rookie card' : ''}${card.honors.map(h => `, ${h}`).join('')}${card.isNew ? ', new' : ''}`;
  }

  function front(card) {
    const [first, last] = nameParts(card);
    const seals = card.honors.filter(h => SEALS.includes(h));
    // Long surnames shrink to stay on one line, and clear of the serial number.
    const fit = Math.min(1, (card.serial ? 8.5 : 9) / Math.max(last.length, 1)).toFixed(3);
    return `<span class="tc-face tc-front">
      <span class="tc-art">
        ${card.tier === 'base' ? '' : '<span class="tc-foil"></span>'}
        <img class="tc-photo" src="/api/players/${encodeURIComponent(card.slug)}/cutout?clear=1" alt="" loading="lazy" onerror="this.remove()">
      </span>
      <span class="tc-season"><img src="/cards/mark.webp" alt="">${global.NBN.esc(fullSeason(card.season))}${card.honors.includes('All-Star') ? '<span class="tc-star"></span>' : ''}</span>
      ${card.traded ? '<span class="tc-traded">Traded</span>' : ''}
      ${seals.length ? `<span class="tc-seals">${seals.map(h => `<span><b>${h}</b></span>`).join('')}</span>` : ''}
      ${card.rookie ? '<span class="tc-rc">RC</span>' : ''}
      <span class="tc-plate">
        <span class="tc-first">${global.NBN.esc(first)}</span>
        <span class="tc-last" style="--fit:${fit}">${global.NBN.esc(last)}</span>
        <span class="tc-team">${global.NBN.esc(global.NBN.TEAMS[card.team] || card.team)}</span>
        ${card.serial ? `<span class="tc-serial">${card.serial}/${RUN[card.tier]}</span>` : ''}
      </span>
      ${card.honors.includes('Champion') ? `<span class="tc-champ">${badge(card.team)}</span>` : badge(card.team)}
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
    const [face, other] = card.moment ? [momentFront, momentBack] : [front, back];
    return `<button type="button" class="tc tc--${card.tier}${card.doh ? ' tc--doh' : ''}${hidden ? ' is-flipped' : ''}${card.isNew ? ' is-new' : ''}${card.selling ? ' is-selling' : ''}" data-team="${global.NBN.esc(card.team)}" aria-label="${hidden ? 'Turn over the next card' : global.NBN.esc(label(card))}">
      <span class="tc-inner">${face(card)}${hidden ? cover() : other(card)}</span>
    </button>`;
  }

  // ── Moments ───────────────────────────────────────────────────────────────

  // A moment's `align: "right"` puts the numbers on the right, for a still
  // with the player on the left.
  // The stats a moment can print, in order. Its `big` one (points unless it
  // says) is the headline; the next three with a number go under it, or the
  // ones in its `rest`. Both can name a shooting line: FG, 3P or FT.
  //
  // A moment with `doh` is a D'oh-ment, for a terrible game: a brown edge and an
  // emblem. One for a whole series has the games won as its `score` and its
  // dates in `when`.
  const LINE = ['PTS', 'REB', 'AST', 'STL', 'BLK', '3PM'];
  const SHOTS = { FG: ['FGM', 'FGA'], '3P': ['3PM', '3PA'], FT: ['FTM', 'FTA'] };
  const stat = (l, k) => (SHOTS[k] ? SHOTS[k].map(x => num(l[x])).join('-') : num(l[k]));
  const momentName = card => (card.doh ? "D'oh-ment" : 'Moment');
  const shortDate = d => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

  function momentFront(card) {
    const [first, last] = nameParts(card), l = card.line, big = card.big || 'PTS';
    const rest = card.rest || LINE.filter(k => k !== big && num(l[k]) > 0).slice(0, 3);
    const score = card.score || [];
    const fit = Math.min(1, 8 / Math.max(last.length, 1)).toFixed(3);
    return `<span class="tc-face tc-front tc-mo${card.align === 'right' ? ' tc-mo--right' : ''}">
      <span class="tc-mo-art">
        ${card.image ? `<img class="tc-mo-still" src="/cards/moments/${encodeURIComponent(card.image)}" alt="" loading="lazy">`
          : `<img class="tc-mo-cut" src="/api/players/${encodeURIComponent(card.slug)}/cutout?clear=1" alt="" loading="lazy" onerror="this.remove()">`}
        <span class="tc-mo-shade"></span>
        <span class="tc-mo-holo"></span>
      </span>
      <span class="tc-mo-brand"><img src="/cards/mark.webp" alt=""><span>${momentName(card)}s<small>${global.NBN.esc(fullSeason(card.season))}</small></span></span>
      ${card.serial ? `<span class="tc-mo-serial">${card.serial}/${MOMENT_RUN}</span>` : ''}
      <span class="tc-mo-stat">
        <span class="tc-mo-big"><b>${global.NBN.esc(stat(l, big))}</b><i>${global.NBN.esc(big)}</i></span>
        ${rest.length ? `<span class="tc-mo-rest">${rest.map(k => `<span><b>${global.NBN.esc(stat(l, k))}</b> ${global.NBN.esc(k)}</span>`).join('')}</span>` : ''}
        <span class="tc-mo-first">${global.NBN.esc(first)}</span>
        <span class="tc-mo-last" style="--fit:${fit}">${global.NBN.esc(last)}</span>
      </span>
      ${card.doh ? '<img class="tc-mo-doh" src="/cards/doh.svg" alt="">' : ''}
      <span class="tc-mo-board">
        ${badge(card.team)}<span class="tc-mo-score"><b>${global.NBN.esc(card.team)} ${global.NBN.esc(score[0] ?? '')}</b><span>–</span><b>${global.NBN.esc(score[1] ?? '')} ${global.NBN.esc(card.opp || '')}</b></span>${card.opp ? badge(card.opp) : ''}
        <span class="tc-mo-when"><span>${global.NBN.esc(card.game || '')}</span><span>${global.NBN.esc(card.when || shortDate(card.date))}</span></span>
      </span>
    </span>`;
  }

  function momentBack(card) {
    const l = card.line, score = card.score || [];
    const row = (k, v) => `<span class="tc-stat"><span>${k}</span><b>${global.NBN.esc(v)}</b></span>`;
    const shot = (m, a) => (num(l[a]) ? `${num(l[m])}-${num(l[a])}` : '–');
    return `<span class="tc-face tc-back tc-mo-back">
      <span class="tc-back-head">
        <span><span class="tc-back-name">${global.NBN.esc(card.title || fullName(card))}</span>
        <span class="tc-back-sub">${global.NBN.esc([fullName(card), score.length ? `${card.team} ${score[0]}, ${card.opp} ${score[1]}` : '', card.when || shortDate(card.date)].filter(Boolean).join(' · '))}</span></span>
        ${badge(card.team)}
      </span>
      <span class="tc-mo-body">
        <span class="tc-stats">${LINE.map(k => row(k, num(l[k]))).join('')}${row('FG', shot('FGM', 'FGA'))}${row('3P', shot('3PM', '3PA'))}${row('FT', shot('FTM', 'FTA'))}</span>
        ${card.blurb ? `<span class="tc-mo-blurb">${global.NBN.esc(card.blurb)}</span>` : ''}
      </span>
      <span class="tc-back-foot"><span>${momentName(card)}${card.serial ? ` ${card.serial}/${MOMENT_RUN}` : ''}</span><span>${global.NBN.esc(card.game || '')}</span><span>${card.no} of ${card.of}</span></span>
    </span>`;
  }

  /** A moment not owned yet: the still blacked out, with its headline. */
  function momentMissingHtml(card) {
    const l = card.line, big = card.big || 'PTS';
    return `<span class="tc tc--moment${card.doh ? ' tc--doh' : ''} tc--missing" data-team="${global.NBN.esc(card.team)}"><span class="tc-face tc-missing tc-mo">
      <span class="tc-mo-art">${card.image ? `<img class="tc-mo-still" src="/cards/moments/${encodeURIComponent(card.image)}" alt="" loading="lazy">` : ''}</span>
      <span class="tc-mo-stat"><span class="tc-mo-big"><b>${global.NBN.esc(stat(l, big))}</b><i>${global.NBN.esc(big)}</i></span>
        <span class="tc-mo-last">${global.NBN.esc(fullName(card))}</span></span>
    </span></span>`;
  }

  // The holo follows the pointer across a moment.
  if (typeof document !== 'undefined') {
    document.addEventListener('pointermove', e => {
      const face = e.target.closest && e.target.closest('.tc--moment .tc-mo');
      if (!face) return;
      const r = face.getBoundingClientRect();
      face.style.setProperty('--mx', ((e.clientX - r.left) / r.width).toFixed(3));
      face.style.setProperty('--my', ((e.clientY - r.top) / r.height).toFixed(3));
    }, { passive: true });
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
    return `<a class="tc ${owned ? `tc--${owned.tier}${owned.selling ? ' is-selling' : ''}` : 'tc--missing'}" data-team="${global.NBN.esc(card.team)}" href="${global.NBN.esc(href)}" aria-label="${global.NBN.esc(owned ? `${label(owned)}${owned.selling ? ', for sale' : ''}` : `${fullName(card)}, ${card.team}, not collected`)}"><span class="tc-inner">${owned ? (card.moment ? momentFront : front)(owned) : missing(card)}</span></a>`;
  }

  global.NbnCards = Object.freeze({ PACK_SIZE, RUN, TIER, MOMENT_RUN, deck, moments, momentMissingHtml, pulled, coverCard, html, packHtml, best, emptyHtml, slotHtml, label, fullName, nameParts });
})(typeof window !== 'undefined' ? window : globalThis);
