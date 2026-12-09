// NBN Twitter: one post as HTML, shared by the homepage card (index.html) and
// /twitter/ (the timeline and each account's profile). Every name, handle and
// "Replying to" links to that account's profile. Styles: css/tweets.css.
(function () {
  const esc = NBN.esc;
  const shortDate = d => {
    const [y, m, day] = d.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, day))
      .toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  };
  const count = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'
    : n >= 1e4 ? Math.round(n / 1e3) + 'K'
    : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n);
  const profileUrl = h => `/twitter/?u=${encodeURIComponent(h)}`;

  // A member's saved identity shows the picture they gave it, a player's own
  // account his face, a fan account its team's logo, anyone else an initial.
  const avatar = (t, cls = 'dash-tw-av') => t.avatar
    ? `<img class="${cls}" src="${esc(t.avatar)}" alt="" loading="lazy">`
    : t.slug
    ? `<img class="${cls}" src="/api/players/${encodeURIComponent(t.slug)}/headshot" alt="" loading="lazy">`
    : t.team
      ? `<img class="${cls} dash-tw-av--logo" src="/logos/sm/logo-${esc(t.team.toLowerCase())}.webp" alt="">`
      : `<span class="${cls} dash-tw-av--init">${esc(t.name.replace(/[^A-Za-z0-9]/g, '').charAt(0).toUpperCase())}</span>`;

  const who = (t, date) => `<div class="dash-tw-who"><a class="dash-tw-who-a" href="${profileUrl(t.handle)}">`
    + `<b>${esc(t.name)}</b> <span>@${esc(t.handle)}</span></a><span> · ${esc(shortDate(date))}</span></div>`;

  // opts.actions: Reply / Quote buttons (signed in, with a compose box to
  // fill). opts.extra(t): more HTML for the foot, e.g. the homepage's Delete.
  function row(t, opts = {}) {
    const game = t.teams && t.teams.length === 2
      ? `<a href="/boxscores/?date=${encodeURIComponent(t.date)}&game=${esc(t.teams[0])}-${esc(t.teams[1])}">${esc(t.teams[0])} @ ${esc(t.teams[1])}</a>`
      : '';
    const q = t.quoted;
    return `<div class="dash-tw"><a class="dash-tw-av-a" href="${profileUrl(t.handle)}">${avatar(t)}</a><div style="min-width:0">`
      + who(t, t.date)
      + (t.reply_to ? `<div class="dash-tw-re">Replying to ${t.reply_to_handle
          ? `<a href="${profileUrl(t.reply_to_handle)}">@${esc(t.reply_to_handle)}</a>` : '<b>a deleted post</b>'}</div>` : '')
      + `<div class="dash-tw-text">${esc(t.text)}</div>`
      + (t.quote_of ? (q
        ? `<div class="dash-tw-q">${who(q, q.date)}<div class="dash-tw-text">${esc(q.text)}</div></div>`
        : `<div class="dash-tw-q dash-tw-q--gone">This post is unavailable.</div>`) : '')
      + (t.note ? `<div class="dash-tw-note"><b>Readers added context</b>${esc(t.note)}</div>` : '')
      + (t.image_url ? `<a class="dash-tw-img" href="${esc(t.image_url)}" target="_blank" rel="noopener">`
        + `<img src="${esc(t.image_url)}" alt="" loading="lazy"></a>` : '')
      + `<div class="dash-tw-foot">`
      + (t.likes || t.retweets ? `<span>${count(t.retweets || 0)} RTs</span><span>${count(t.likes || 0)} likes</span>` : '')
      + game
      + (opts.actions ? `<button class="dash-tw-act" data-re="${t.id}" data-h="${esc(t.handle)}">Reply</button>`
        + `<button class="dash-tw-act" data-qt="${t.id}" data-h="${esc(t.handle)}">Quote</button>` : '')
      + (opts.extra ? opts.extra(t) : '') + `</div></div></div>`;
  }

  // No cached headshot is a 404; fall back to the initial.
  function fixImgs(box) {
    box.querySelectorAll('img.dash-tw-av:not([data-tw])').forEach(img => {
      img.dataset.tw = '1';
      img.onerror = () => {
        const name = img.closest('.dash-tw').querySelector('.dash-tw-who b').textContent;
        img.outerHTML = `<span class="dash-tw-av dash-tw-av--init">${esc(name.charAt(0).toUpperCase())}</span>`;
      };
    });
  }

  // The cast's bios, for their profiles. Members and fan accounts have none.
  const BIOS = {
    NBNStatMuse: 'Numbers. No opinions.',
    NBNInsider: 'Transactions as they happen. If it’s here, it’s in the ledger.',
    GaryOnTheBeat: 'Covering this league since before the three-pointer was a good idea. It still isn’t.',
    TripPenimore: 'Host, Trip Takes. Wings win titles. Some teams are BUILT THE RIGHT WAY.',
    GMWatchNBN: 'Holding NBN front offices accountable for every decision they’ve ever made.',
    PurpleReceipts: 'Lakers. I remember everything you said, and I keep the receipts.',
    NBNLadder: 'The award races, every night, like a pennant race.',
    NBNMilestones: 'Keeper of the NBN record books.',
    NBNTicker: 'NBN franchise share prices. Not investment advice.',
    PickemSharp: 'Pick’em grinder. Chalk, fades, value.',
    NBNDraftScout: 'Every NBN draft pick, judged against where he went.',
  };

  window.NBNTweet = { row, fixImgs, avatar, count, shortDate, profileUrl, BIOS };
})();
