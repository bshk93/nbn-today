// The homepage's "Tonight" graphic: a poster (the night's game count and its
// featured matchup, face to face) over a swipeable rail of every game, plus
// last night's stars.
//
// The poster has five designs (POSTERS), and `look` in the answer says which
// one tonight wears: all five in every five game nights, shuffled (nbn-api's
// tonight.look_for). An answer with no look gets the
// stickers.
//
// It draws GET /api/tonight and decides nothing: which game is featured, each
// side's star (the hot hand: best Game Score over his last 5 for this team),
// the storylines and the team colours all come from nbn-api's
// routers/tonight.py, which also renders the same answer as the 11am Discord
// card. So the page and the card can't disagree. The one addition here is
// milestone lines (`addStory`), because milestones.js is their one home.
//
// Styles: css/tonight-hero.css. It is the homepage's one broadcast graphic, so
// unlike the rest of the site it moves (see docs/design-system.md § The
// Tonight graphic); every animation is off under prefers-reduced-motion.
//
// On a holiday the answer carries a greeting and its art (nbn-api's
// routers/holidays.py): the greeting leads the poster, the count drops under
// it, and the small pictures drift behind the matchup. The art is
// icons/holidays/*.svg, drawn by build/make_holiday_art.js.
//
//   TonightHero.mount(el, data, { lastNight, previewHref, label, holiday })
//   TonightHero.setFinal(el, away, home, awayPts, homePts, href, box)
//     (box: the /api/boxscores game, for the featured game's star lines)
//   TonightHero.addStory(el, slug, text)
(function (global) {
  const esc = NBN.esc;
  const reduced = () => !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function dateLine(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    // "WED 11/11/26" (the element is upper-cased by CSS).
    return `${DAYS[dt.getUTCDay()]} ${m}/${d}/${String(y).slice(2)}`;
  }
  function lastName(name) {
    const parts = String(name || '').split(' ');
    while (parts.length > 2 && /^(Jr\.|Sr\.|II|III|IV)$/.test(parts[parts.length - 1])) parts.pop();
    return parts.length > 1 ? parts.slice(1).join(' ') : parts[0] || '';
  }
  const initials = name => String(name || '?').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const logo = t => `/logos/sm/logo-${esc(String(t).toLowerCase())}.webp`;

  // The team's secondary mark, faded behind its star. The filter is the team
  // page's #tn-wm: white, weighted by the mark's own light and dark, so every
  // mark shows on every band colour.
  const WM_FILTER = '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><filter id="th-wm" color-interpolation-filters="sRGB">'
    + '<feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -0.138 -0.465 -0.047 1 0"/></filter></svg>';
  const mark = t => `<img class="th-mark" src="/logos/secondary/logo-${esc(String(t).toLowerCase())}.webp" alt="" onerror="this.remove()">`;

  // The full-size logo, for the posters. They're always on the teams' own dark
  // colours, so Utah's is the white one whatever the theme.
  const bigLogo = (t, cls) => `<img class="${cls}" src="/logos/logo-${t === 'UTA' ? 'uta-dark' : esc(String(t).toLowerCase())}.png" alt="">`;

  // A star's cut-out, standing on the band with nothing round it (th-cut), or
  // on the poster as a sticker (`query`), white edge and all. Until
  // it loads, or when he has none, it's a disc in the team's colour: the plain
  // headshot, which the API serves in a cut-out's place (always 160px wide,
  // which no cut-out is), or the initials.
  function face(star, team, cls, query = '') {
    if (!star) {
      return `<span class="${cls} th-face--logo" data-team="${esc(team)}"><img src="${logo(team)}" alt=""></span>`;
    }
    return `<span class="${cls}" data-team="${esc(team)}"><span class="th-init">${esc(initials(star.name))}</span>`
      + `<img src="/api/players/${encodeURIComponent(star.slug)}/cutout${query}" data-headshot="${esc(star.headshot)}" alt="" loading="lazy"`
      + ` onload="this.parentNode.classList.toggle('th-cut',this.naturalWidth!==160)"`
      + ` onerror="if(this.dataset.headshot){this.src=this.dataset.headshot;delete this.dataset.headshot}else this.remove()"></span>`;
  }

  function starLine(star) {
    if (!star) return '';
    if (star.last5) {
      const l = star.last5;
      // Each figure is one unbreakable piece, so a narrow line wraps between them.
      return [[l.pts, 'PPG'], [l.reb, 'RPG'], [l.ast, 'APG']]
        .map(([v, k]) => `<span><b>${v.toFixed(1)}</b> ${k}</span>`).join(' ');
    }
    return star.ovr ? `<span><b>${esc(star.ovr)}</b> OVR</span>` : '';
  }
  const starSub = star => (!star ? '' : star.last5 ? `Last ${star.last5.gp}` : 'Top rated');

  function posterSide(g, side) {
    const team = g[side], star = g.stars && g.stars[side];
    return `<div class="th-side th-side--${side}">`
      + face(star, team, 'th-face', '?sticker=1')
      + `<a class="th-name${star && lastName(star.name).length > 11 ? ' th-name--long' : ''}" href="${star ? `/players/?p=${encodeURIComponent(star.slug)}` : `/teams/${esc(team.toLowerCase())}/`}">`
      + `${esc(star ? lastName(star.name) : team)}</a>`
      + `<div class="th-line">${starLine(star)}</div>`
      + `<div class="th-line-sub">${esc(starSub(star))}</div>`
      + `<a class="th-team" href="/teams/${esc(team.toLowerCase())}/"><img src="${logo(team)}" alt="">`
      + `${esc(team)} <span>${esc((g.records || {})[side] || '')}</span></a>`
      + '</div>';
  }

  // ── The posters ─────────────────────────────────────────────────────────
  //
  // Each takes what mount() worked out (ctx) and returns the poster's inside,
  // everything above the ticker. `.th-num` is the count (it runs up), and
  // `.th-vs` is where setFinal puts the score, so each has one; where there's
  // no VS to show it starts hidden.
  const FINAL_SLOT = '<div class="th-vs" hidden></div>';
  const teamHref = t => `/teams/${esc(String(t).toLowerCase())}/`;
  const livePill = feat => (feat.stream ? `<span class="th-live" title="${esc(feat.streamer ? `Streamed by ${feat.streamer}` : 'Stream game')}">`
    + `<span class="th-live-dot"></span>Stream${feat.streamer ? `<small>${esc(feat.streamer)}</small>` : ''}</span>` : '');
  const cityOf = (feat, side) => (feat.city && feat.city[side]) || feat[side];
  const recOf = (feat, side) => (feat.records || {})[side] || '';
  const placeOf = (feat, side) => (feat.place || {})[side] || '';

  // One line: the greeting, the count, the date and the stream.
  function headline(ctx) {
    const { feat, hol } = ctx;
    const bits = [hol ? `<b>${esc(hol.greeting.join(' '))}</b>` : '', ctx.label ? esc(ctx.label) : '',
      `<span class="th-num">${ctx.n}</span> ${ctx.unit}${ctx.when ? ` ${ctx.when}` : ''}`,
      esc(dateLine(ctx.date)), ctx.cupNight ? 'NBA Cup' : ''].filter(Boolean);
    return '<div class="th-label th-headline"><span class="th-label-chip">'
      + `<a href="${esc(ctx.href)}">${hol && hol.art ? `<img src="${holidayArt(hol.art)}" alt="">` : ''}`
      + `${bits.map(b => `<span>${b}</span>`).join('')}</a>${livePill(feat)}</span></div>`;
  }

  function stickerPoster(ctx) {
    const { feat, hol } = ctx;
    return WM_FILTER
      + `<span class="th-half th-half--a" data-team="${esc(feat.away)}">${mark(feat.away)}</span><span class="th-half th-half--h" data-team="${esc(feat.home)}">${mark(feat.home)}</span>`
      + '<span class="th-hatch"></span>'
      + holidayBits(hol)
      + '<div class="th-top">'
      + '<div class="th-count">'
      + holidayHead(hol)
      + (ctx.label ? `<span class="th-kicker">${esc(ctx.label)}</span>` : '')
      + `<span class="th-num">${ctx.n}</span><span class="th-unit">${ctx.unit}${ctx.when ? ` <br>${ctx.when}` : ''}</span>`
      + `<span class="th-date">${esc(dateLine(ctx.date))}</span>`
      + (ctx.cupNight ? '<span class="th-chip th-chip--cup th-cup-night">NBA Cup night</span>' : '') + '</div>'
      + '<div class="th-feat">'
      // One dark chip, so the diagonal seam behind it never cuts the words.
      + `<div class="th-label"><span class="th-label-chip">${livePill(feat)}<a href="${esc(ctx.href)}">Game of the night</a></span></div>`
      + posterSide(feat, 'away')
      + `<div class="th-vs"><span>VS</span><small>${esc(feat.away)} @ ${esc(feat.home)}</small></div>`
      + posterSide(feat, 'home')
      + '</div></div>';
  }

  // The floor from above, each end in a team's colour.
  function courtPoster(ctx) {
    const { feat } = ctx;
    const end = side => `<span class="th-end th-end--${side}"><span class="th-arc"></span><span class="th-key" data-team="${esc(feat[side])}"></span>`
      + `<span class="th-base" data-team="${esc(feat[side])}"><b>${esc(cityOf(feat, side))}</b></span></span>`;
    const plate = side => `<a class="th-plate" href="${teamHref(feat[side])}">${esc(feat[side])} ${esc(recOf(feat, side))}`
      + (placeOf(feat, side) ? `<span> · ${esc(placeOf(feat, side))}</span>` : '') + '</a>';
    return '<div class="th-court">' + end('away') + end('home') + '<span class="th-midline"></span>'
      + `<span class="th-circle"><span data-team="${esc(feat.away)}">${bigLogo(feat.away, 'th-big')}</span><span data-team="${esc(feat.home)}">${bigLogo(feat.home, 'th-big')}</span></span>`
      + headline(ctx)
      + `<div class="th-plates">${plate('away')}${FINAL_SLOT}${plate('home')}</div></div>`;
  }

  // The two teams line by line, the better number lit (the API marks it).
  function tapePoster(ctx) {
    const { feat } = ctx;
    const side = k => `<a class="th-corner th-corner--${k}" data-team="${esc(feat[k])}" href="${teamHref(feat[k])}">${mark(feat[k])}`
      + `${bigLogo(feat[k], 'th-big')}<b>${esc(feat[k])}</b><small>${esc(placeOf(feat, k))}</small></a>`;
    const p = feat.line && feat.line.p_home;
    const home = Math.round(p * 100);
    return WM_FILTER + headline(ctx) + '<div class="th-tape">' + side('away') + '<div class="th-tape-mid">'
      + '<table><tbody>' + (feat.tape || []).map((row, i) => `<tr style="--i:${i}">`
        + `<td class="${row.best === 'away' ? 'th-best' : ''}">${esc(row.away)}</td><th scope="row">${esc(row.label)}</th>`
        + `<td class="${row.best === 'home' ? 'th-best' : ''}">${esc(row.home)}</td></tr>`).join('') + '</tbody></table>'
      + (p == null ? '' : '<div class="th-chance">'
        + `<div class="th-chance-bar"><span data-team="${esc(feat.away)}" style="flex:${1 - p}">${100 - home}%</span><span data-team="${esc(feat.home)}" style="flex:${p}">${home}%</span></div>`
        + '<small>Chance to win</small></div>')
      + FINAL_SLOT + '</div>' + side('home') + '</div>';
  }

  // The game as a ticket, the night's other games on its stub.
  function ticketPoster(ctx) {
    const { feat, hol } = ctx;
    const line = feat.line;
    const field = (k, v, cls = '') => `<span class="${cls}"><small>${esc(k)}</small>${esc(v)}</span>`;
    const rest = ctx.games.filter(g => g !== feat);
    const count = `<span class="th-num">${ctx.n}</span> <span class="th-unit">${ctx.unit}${ctx.when ? ` ${ctx.when}` : ''}</span>`;
    return WM_FILTER + holidayBits(hol) + '<div class="th-ticket"><div class="th-ticket-main">'
      + `<span class="th-half th-half--a" data-team="${esc(feat.away)}">${mark(feat.away)}</span><span class="th-half th-half--h" data-team="${esc(feat.home)}">${mark(feat.home)}</span>`
      + `<div class="th-label"><a href="${esc(ctx.href)}">Game of the night</a>${livePill(feat)}</div>`
      + `<div class="th-cities"><a href="${teamHref(feat.away)}">${esc(cityOf(feat, 'away'))}</a><span><i>at</i> <a href="${teamHref(feat.home)}">${esc(cityOf(feat, 'home'))}</a></span></div>`
      + `<div class="th-fields">${field(feat.away, recOf(feat, 'away'))}${field(feat.home, recOf(feat, 'home'))}`
      + (line ? field('Line', line.fav ? `${line.fav} –${line.spread}` : "Pick 'em", 'th-pre') : '')
      + field('Date', dateLine(ctx.date), 'th-pre') + FINAL_SLOT + '</div></div>'
      + `<div class="th-stub${rest.length > 7 ? ' th-stub--full' : ''}">`
      + (hol ? `<span class="th-stub-hol">${esc(hol.greeting.join(' '))}</span>` : '')
      + `<div class="th-stub-count">${ctx.label ? `<small>${esc(ctx.label)}</small>` : ''}${count}</div>`
      + (rest.length ? `<ul>${rest.map(g => `<li>${esc(g.away)} @ ${esc(g.home)}</li>`).join('')}</ul>` : '')
      + '<span class="th-barcode" aria-hidden="true"></span></div></div>';
  }

  // Two enormous logos meeting on the diagonal.
  function clashPoster(ctx) {
    const { feat } = ctx;
    const story = feat.storylines.find(x => !/^Live on/.test(x) && !/over his last/.test(x)) || '';
    const side = k => `<a class="th-clash-team" href="${teamHref(feat[k])}"><b>${esc(feat[k])}</b><span>${esc(recOf(feat, k))}<small>${esc(placeOf(feat, k))}</small></span></a>`;
    return `<span class="th-half th-half--a" data-team="${esc(feat.away)}">${bigLogo(feat.away, 'th-giant')}</span>`
      + `<span class="th-half th-half--h" data-team="${esc(feat.home)}">${bigLogo(feat.home, 'th-giant')}</span>`
      + headline(ctx) + `<div class="th-clash-bar">${side('away')}<span class="th-clash-story">${esc(story)}</span>${FINAL_SLOT}${side('home')}</div>`;
  }

  const POSTERS = { sticker: stickerPoster, court: courtPoster, tape: tapePoster, ticket: ticketPoster, clash: clashPoster };

  function tickerHtml(stories) {
    if (!stories.length) return '';
    // Written twice, so sliding by half loops seamlessly; the copy is hidden
    // from screen readers.
    const run = stories.map(s => `<span class="th-tick">${esc(s)}</span>`).join('');
    return `<div class="th-ticker"><div class="th-ticker-strip" style="--th-dur:${Math.max(18, stories.length * 6)}s">`
      + `<span class="th-ticker-run">${run}</span><span class="th-ticker-run" aria-hidden="true">${run}</span></div></div>`;
  }

  // The poster's ticker: the featured game's storylines, then one from each
  // other game, the stream line left to the pill.
  function posterStories(data, feat) {
    const out = (feat ? feat.storylines : []).filter(s => !/^Live on/.test(s));
    for (const g of data.games) if (g !== feat && g.storylines.length) out.push(`${g.away} @ ${g.home}: ${g.storylines[0]}`);
    return out.slice(0, 10);
  }

  function gameCard(g, i, previewHref, cupNight) {
    const a = g.stars && g.stars.away, h = g.stars && g.stars.home;
    const story = g.storylines.find(s => !/^Live on/.test(s)) || '';
    // An NBA Cup game says so beside the stream chip, not instead of it. On a
    // Cup night every game is one (the NBA schedules nothing else), so the
    // poster says it once instead.
    const chip = (g.cup && !cupNight ? '<span class="th-chip th-chip--cup">Cup</span>' : '')
      + (g.stream ? '<span class="th-chip th-chip--live">Stream</span>'
        : g.featured ? '<span class="th-chip">Game of the night</span>' : '');
    return `<a class="th-card${g.featured ? ' th-card--feat' : ''}" style="--i:${i}" href="${esc(previewHref(g))}"`
      + ` data-away="${esc(g.away)}" data-home="${esc(g.home)}" data-slugs="${esc([a && a.slug, h && h.slug].filter(Boolean).join(' '))}">`
      + `<span class="th-half th-half--a" data-team="${esc(g.away)}"></span><span class="th-half th-half--h" data-team="${esc(g.home)}"></span>`
      + '<span class="th-card-body">'
      + `<span class="th-card-faces">${face(a, g.away, 'th-mini')}<span class="th-at">@</span>${face(h, g.home, 'th-mini')}</span>`
      + `<span class="th-card-row"><span><img src="${logo(g.away)}" alt="">${esc(a ? lastName(a.name) : g.away)}</span>`
      + `<span>${esc(h ? lastName(h.name) : g.home)}<img src="${logo(g.home)}" alt=""></span></span>`
      + `<span class="th-card-row th-card-rec"><span>${esc(g.away)} ${esc(g.records.away)}</span><span>${esc(g.home)} ${esc(g.records.home)}</span></span>`
      + `<span class="th-card-story">${esc(story)}</span>`
      // Tip times mean nothing in NBN (games are played when they're streamed
      // or simmed), so the foot says Preview until the final is in.
      + `<span class="th-card-foot"><span class="th-card-tip">Preview</span>${chip ? `<span class="th-chips">${chip}</span>` : ''}</span>`
      + '</span></a>';
  }

  function lastNightCard(ln) {
    if (!ln || !ln.top || !ln.top.length) return '';
    const [, m, d] = ln.date.split('-').map(Number);
    return '<div class="th-card th-card--last" style="--i:0">'
      + `<span class="th-last-head">Last night's stars · ${MONTHS[m - 1]} ${d}</span>`
      + ln.top.map(x => {
        const extra = [['stl', 'STL'], ['blk', 'BLK']].filter(([k]) => x[k] >= 3).map(([k, l]) => ` · ${x[k]} ${l}`).join('');
        return `<a class="th-last-row" href="/players/?p=${encodeURIComponent(x.slug)}">`
          + face({ slug: x.slug, name: x.name, headshot: `/api/players/${encodeURIComponent(x.slug)}/headshot` }, x.team, 'th-mini th-mini--sm')
          + `<span class="th-last-text"><b>${esc(x.name)}</b>`
          + `<small>${x.pts} PTS · ${x.reb} REB · ${x.ast} AST${extra}</small>`
          + `<small class="th-last-game"><img src="${logo(x.team)}" alt="">${esc(x.team)} ${x.home ? 'vs' : '@'} ${esc(x.opp)} · ${esc(x.wl)} ${esc(x.score)}</small></span></a>`;
      }).join('')
      + '</div>';
  }

  // The holiday's small pictures, behind everything. Fixed places, not random
  // ones, so they stay spread out: [left %, top % when still, size rem,
  // seconds to fall, turn].
  const BITS = [[3, 62, 2.2, 15, -14], [13, 8, 1.6, 19, 12], [23, 78, 2.6, 13, 18], [31, 20, 2, 17, -10],
    [40, 55, 1.6, 21, 14], [48, 6, 2.4, 14, -16], [57, 70, 1.8, 18, 10], [66, 12, 2, 16, -12],
    [75, 60, 2.4, 20, 16], [83, 4, 1.6, 15, -18], [90, 74, 2.6, 18, 12], [96, 28, 2, 14, -10]];
  const holidayArt = name => `/icons/holidays/${encodeURIComponent(name)}.svg`;
  function holidayBits(hol) {
    const bits = (hol && hol.bits) || [];
    if (!bits.length) return '';
    return '<div class="th-bits" aria-hidden="true">' + BITS.map(([x, y, size, dur, turn], i) =>
      // A negative delay starts each one part-way down, where it sits still
      // when motion is off.
      `<span style="--x:${x}%;--y:${y}%;--size:${size}rem;--dur:${dur}s;--from:${(-dur * y / 100).toFixed(1)}s;--turn:${turn}deg">`
      + `<img src="${holidayArt(bits[i % bits.length])}" alt=""></span>`).join('') + '</div>';
  }
  function holidayHead(hol) {
    if (!hol) return '';
    const [first, second] = hol.greeting;
    return '<div class="th-holiday">'
      + (hol.art ? `<img class="th-holiday-art" src="${holidayArt(hol.art)}" alt="">` : '')
      + `<div class="th-greeting">${esc(first)} <b>${esc(second)}</b></div></div>`;
  }

  // The count runs up from zero once, unless motion is off.
  function countUp(node, n) {
    if (reduced() || n <= 1) { node.textContent = n; return; }
    const t0 = performance.now(), dur = 700;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur);
      node.textContent = Math.round(n * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    node.textContent = '0';
    requestAnimationFrame(step);
  }

  // The rail moves only when someone moves it: swipe, Prev/Next or a dot.
  //
  // A dot is a place the rail can actually stop, not a card. Near the end
  // several cards are on screen at once and the rail can't scroll far enough
  // to bring each to the left edge, so one dot per card left dots at the end
  // that went nowhere. Next at the last stop wraps to the first, and Prev at
  // the first to the last.
  function setupRail(root) {
    const rail = root.querySelector('.th-rail');
    const dots = root.querySelector('.th-dots');
    const cards = [...rail.querySelectorAll('.th-card')];
    if (!cards.length) return;
    let stops = [], dotEls = [];

    function measure() {
      const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
      const lefts = cards.map(c => Math.min(c.offsetLeft - cards[0].offsetLeft, max));
      // A card that can't reach the left edge stops where the rail ends, so
      // the last few share one stop; keep each distinct stop once.
      stops = lefts.filter((x, i) => i === 0 || x - lefts[i - 1] > 2);
      if (max - stops[stops.length - 1] > 2) stops.push(max);
      dots.innerHTML = stops.length > 1
        ? stops.map((_, i) => `<button type="button" class="th-dot" aria-label="Go to ${i + 1} of ${stops.length}"></button>`).join('')
        : '';
      dotEls = [...dots.children];
      root.querySelector('.th-controls').hidden = stops.length < 2;
      mark();
    }
    const current = () => {
      const x = rail.scrollLeft;
      let best = 0;
      stops.forEach((s, i) => { if (Math.abs(s - x) < Math.abs(stops[best] - x)) best = i; });
      return best;
    };
    const go = i => rail.scrollTo({ left: stops[(i + stops.length) % stops.length], behavior: reduced() ? 'auto' : 'smooth' });
    function mark() { const i = current(); dotEls.forEach((d, j) => d.setAttribute('aria-current', String(i === j))); }

    rail.addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true });
    dots.addEventListener('click', e => { const i = dotEls.indexOf(e.target.closest('.th-dot')); if (i >= 0) go(i); });
    root.querySelector('.th-prev').addEventListener('click', () => go(current() - 1));
    root.querySelector('.th-next').addEventListener('click', () => go(current() + 1));
    measure();
    // Card widths follow the viewport, and the faces load late.
    if (global.ResizeObserver) new ResizeObserver(() => measure()).observe(rail);
    else global.addEventListener('resize', measure);
  }

  /**
   * Draw `data` (a GET /api/tonight answer with games) into `el`.
   * opts.lastNight  — last night's lines, when `data` is a later slate's
   * opts.holiday    — today's holiday, when `data` is a later slate's
   * opts.label      — the line over the count ("Next up"); default by date
   * opts.previewHref(g) — where a game links (the homepage's previewHref)
   */
  function mount(el, data, opts = {}) {
    const games = data.games || [];
    if (!games.length) return false;
    const previewHref = opts.previewHref || (g => `/preview/?away=${g.away}&home=${g.home}&date=${g.date}`);
    const feat = games.find(g => g.featured) || games[0];
    const n = data.count || games.length;
    const ln = opts.lastNight !== undefined ? opts.lastNight : data.last_night;
    const hol = opts.holiday !== undefined ? opts.holiday : data.holiday;
    const unit = n === 1 ? 'Game' : 'Games';
    const when = opts.label ? '' : 'Tonight';
    const cupNight = games.every(g => g.cup);
    const fs = feat.stars || {};

    const look = POSTERS[data.look] ? data.look : 'sticker';
    const inside = POSTERS[look]({ feat, games, n, unit, when, hol, cupNight, label: opts.label || '', date: data.date, href: previewHref(feat) });

    el.classList.add('th');
    el.innerHTML =
      `<section class="th-poster th-look--${look}${hol ? ' th-poster--holiday' : ''}" aria-label="${esc(`${hol ? `${hol.greeting.join(' ')}. ` : ''}${n} ${unit} ${opts.label || 'tonight'}: ${feat.away} at ${feat.home}`)}">`
      + inside
      + tickerHtml(posterStories(data, feat))
      + '</section>'
      + '<div class="th-rail-wrap">'
      + '<div class="th-rail" tabindex="0" aria-label="Games">'
      + lastNightCard(ln)
      + games.map((g, i) => gameCard(g, i + 1, previewHref, cupNight)).join('')
      + '</div>'
      + '<div class="th-controls">'
      + '<button type="button" class="th-prev ui-btn ui-btn--ghost ui-btn--sm" aria-label="Previous card">Prev</button>'
      + '<div class="th-dots"></div>'
      + '<button type="button" class="th-next ui-btn ui-btn--ghost ui-btn--sm" aria-label="Next card">Next</button>'
      + '</div></div>';
    el._thStories = posterStories(data, feat);
    el._thFeat = feat;
    el._thFeatSlugs = [fs.away && fs.away.slug, fs.home && fs.home.slug].filter(Boolean);
    countUp(el.querySelector('.th-num'), n);
    setupRail(el);
    return true;
  }

  /** A played game's final in place of its tip time, linked to the box score.
   *  When it is the featured game, the poster's VS becomes the score and each
   *  star's last-5 line becomes his line in this game (from `box`, the
   *  /api/boxscores game). A star missing from the box keeps his last 5. */
  function setFinal(el, away, home, ap, hp, href, box) {
    const card = el.querySelector(`.th-card[data-away="${away}"][data-home="${home}"]`);
    if (card) {
      const t = card.querySelector('.th-card-tip');
      t.innerHTML = `<b class="${ap > hp ? 'th-win' : ''}">${esc(ap)}</b>–<b class="${hp > ap ? 'th-win' : ''}">${esc(hp)}</b> Final`;
      if (href) card.href = href;
    }
    const feat = el._thFeat;
    if (!feat || feat.away !== away || feat.home !== home) return;
    const vs = el.querySelector('.th-vs');
    if (vs) {
      const fin = document.createElement(href ? 'a' : 'div');
      fin.className = 'th-vs th-vs--final';
      if (href) fin.href = href;
      fin.innerHTML = `<span class="th-score"><b class="${ap > hp ? 'th-win' : ''}">${esc(ap)}</b><i>–</i>`
        + `<b class="${hp > ap ? 'th-win' : ''}">${esc(hp)}</b></span><span class="th-final">Final</span>`
        + `<small>${esc(away)} @ ${esc(home)}${href ? '<span class="th-box"> · Box score ›</span>' : ''}</small>`;
      vs.replaceWith(fin);
    }
    const label = el.querySelector('.th-label a');
    if (label && href) label.href = href;
    if (!box) return;
    for (const side of ['away', 'home']) {
      const star = feat.stars && feat.stars[side];
      const row = star && (box[`${side}_players`] || []).find(p => p.slug === star.slug);
      const node = el.querySelector(`.th-side--${side}`);
      if (!row || !node) continue;
      node.querySelector('.th-line').innerHTML = [[row.pts, 'PTS'], [row.reb, 'REB'], [row.ast, 'AST']]
        .map(([v, k]) => `<span><b>${esc(v == null ? 0 : v)}</b> ${k}</span>`).join(' ');
      node.querySelector('.th-line-sub').textContent = 'This game';
    }
  }

  /** A storyline found on the page (a milestone) for a star's cards and,
   *  when he's in the featured game, the poster's ticker. */
  function addStory(el, slug, text) {
    el.querySelectorAll('.th-card[data-slugs]').forEach(card => {
      if (!card.dataset.slugs.split(' ').includes(slug)) return;
      card.querySelector('.th-card-story').textContent = text;
    });
    if ((el._thFeatSlugs || []).includes(slug)) {
      const old = el.querySelector('.th-ticker');
      el._thStories = [text, ...el._thStories];
      const html = tickerHtml(el._thStories);
      if (old) old.outerHTML = html;
      else el.querySelector('.th-poster').insertAdjacentHTML('beforeend', html);
    }
  }

  global.TonightHero = { mount, setFinal, addStory, lastName };
})(typeof window !== 'undefined' ? window : globalThis);
