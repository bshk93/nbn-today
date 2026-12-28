// coaching-config.js — the 2K coach-profile vocabulary, in one place.
//
// A team's own role fills this in on their team page (Coaching tab, teams/team.js)
// and a streamer enters it into the game from /committees/stream. Both
// consumers read this file rather than hardcoding fields, because the field/option
// list is coupled to whatever 2K build the league is on and *will* change between
// seasons — editing the arrays below is meant to be the entire migration.
//
// Transcribed from the league's legacy coach-settings sheet (one tab per team,
// a shared tab of valid option values). Two things that sheet had are
// deliberately not modeled here: jersey selection (the sheet's own option list
// for it was incomplete) and the "Team Scoreboard" grade table (a computed
// display, not an input).
//
// The server (nbn-api's routers/coaching_settings.py) stores whatever shape a
// team submits and validates none of it — this file is the only schema that
// exists, and it lives in the browser on purpose. Point-buy/minutes totals are
// enforced here, client-side, the same way the § 4.4 PDC ballot widget enforces
// its 1,000-ball total (committees/pdc/index.html's myBallot).
//
// Any group, field or pool can carry a `note`: help text shown as an ⓘ
// tooltip next to its label, in both the edit form and the read view.
//
// Loaded by teams/team.js the same dynamic-inject-and-await-a-promise way as
// contract.js/cap-health.js (team pages are bodyless shells), and by
// committees/stream/index.html via a plain <script> tag.

(function (global) {
  'use strict';

  const NO_PREFERENCE = 'No Preference';

  const SYSTEM_NAMES = [
    'Default', 'Balanced', 'Grit and Grind', 'Pace & Space', 'Perimeter Centric',
    'Post Centric', 'Triangle', 'Seven Seconds or Less', 'Defense',
  ];

  const NBA_TEAM_NAMES = [
    'Atlanta Hawks', 'Boston Celtics', 'Brooklyn Nets', 'Charlotte Hornets',
    'Chicago Bulls', 'Cleveland Cavaliers', 'Dallas Mavericks', 'Denver Nuggets',
    'Detroit Pistons', 'Golden State Warriors', 'Houston Rockets', 'Indiana Pacers',
    'Los Angeles Clippers', 'Los Angeles Lakers', 'Memphis Grizzlies', 'Miami Heat',
    'Milwaukee Bucks', 'Minnesota Timberwolves', 'New Orleans Pelicans',
    'New York Knicks', 'Oklahoma City Thunder', 'Orlando Magic', 'Philadelphia 76ers',
    'Phoenix Suns', 'Portland Trail Blazers', 'Sacramento Kings', 'San Antonio Spurs',
    'Toronto Raptors', 'Utah Jazz', 'Washington Wizards',
  ];

  const STYLE_OPTIONS = [
    'Athleticism', 'High IQ', 'Intangibles', 'Marketability', 'Shooting Post',
    'Shooting Mid', 'Shooting Three', 'Shot Creation', 'Size', 'Skills',
    'Toughness', 'Transition', 'Two-Way',
  ];

  const FIVE_POINT_SCALES = {
    offense_vs_defense: ['Heavily Offense', 'Leans Offense', 'Balanced', 'Leans Defense', 'Heavily Defense'],
    guards_vs_forwards: ['Heavily to Forwards', 'Slightly to Forwards', 'Balanced', 'Slightly to Guards', 'Heavily to Guards'],
    inside_vs_outside: ['Everything Inside', 'More Inside', 'Balanced', 'More Outside', 'Everything Outside'],
  };

  // Plain select/slider fields, grouped for rendering. Adding, removing, or
  // relabeling a field or option next season = edit these arrays only; no
  // render code anywhere references a field by name.
  const FIELD_GROUPS = [
    {
      key: 'points_of_emphasis', label: 'Points of Emphasis', fields: [
        { key: 'offensive_focus', label: 'Offensive Focus', type: 'select', options: [
          NO_PREFERENCE, 'Neutral Offensive Focus', 'Play Through Star', 'Get To The Basket',
          'Get Shooters Open', 'Feed the Post', 'Pick & Roll Offense',
        ]},
        { key: 'offensive_tempo', label: 'Offensive Tempo', type: 'select', options: [
          NO_PREFERENCE, 'Average Tempo', 'Shoot At Will', 'Patient Offense',
        ]},
        { key: 'offensive_rebounding', label: 'Offensive Rebounding', type: 'select', options: [
          NO_PREFERENCE, 'Some Crash, Others Get Back', 'Limit Transition', 'Crash Offensive Glass',
        ]},
        { key: 'defensive_focus', label: 'Defensive Focus', type: 'select', options: [
          NO_PREFERENCE, 'Neutral Defensive Focus', 'Limit Perimeter Shots', 'Protect the Paint',
        ]},
        { key: 'defensive_aggression', label: 'Defensive Aggression', type: 'select', options: [
          NO_PREFERENCE, 'Neutral Defensive Aggression', 'Aggressive Defense', 'Conservative Defense',
        ]},
        { key: 'defensive_rebounding', label: 'Defensive Rebounding', type: 'select', options: [
          NO_PREFERENCE, 'Some Crash, Others Run', 'Run in Transition', 'Crash Defensive Glass',
        ]},
      ],
    },
    {
      key: 'coach_style', label: 'Coach Style', fields: [
        { key: 'active_system', label: 'Active System', type: 'select', options: SYSTEM_NAMES },
        { key: 'preferred_system', label: 'Preferred System', type: 'select', options: SYSTEM_NAMES },
        { key: 'playbook', label: 'Playbook', type: 'select', options: ['Default', ...NBA_TEAM_NAMES] },
      ],
    },
    {
      // `optional`: a blank field means "keep the playbook's default", so it
      // is stored as '' rather than forced to a number.
      key: 'coaching_options', label: 'Coaching Options', optional: true,
      note: 'Each Playbook comes with default coaching option values.\n'
        + 'If you want to change any of the values, enter them here.\n'
        + 'If you want to keep the default, leave the value blank.',
      fields: [
        { key: 'help_defense', label: 'Help Defense', type: 'slider', min: 0, max: 100 },
        { key: 'run_plays_frequency', label: 'Run Plays Frequency', type: 'slider', min: 0, max: 100 },
        { key: 'zone_usage_frequency', label: 'Zone Usage Frequency', type: 'slider', min: 0, max: 100 },
        { key: 'bench_depth', label: 'Bench Depth', type: 'slider', min: 5, max: 15,
          note: 'How many players deep you want your rotations' },
        { key: 'bench_utilization', label: 'Bench Utilization', type: 'slider', min: 0, max: 100 },
        { key: 'lineup_performance_factor', label: 'Lineup Performance Factor', type: 'slider', min: 0, max: 100,
          note: 'Takes into account how the current lineup is performing when determining substitutions' },
      ],
    },
    {
      key: 'coach_tendencies', label: 'Coach Settings', fields: [
        { key: 'style_1', label: 'Style 1', type: 'select', options: STYLE_OPTIONS },
        { key: 'style_2', label: 'Style 2', type: 'select', options: STYLE_OPTIONS },
        { key: 'style_3', label: 'Style 3', type: 'select', options: STYLE_OPTIONS },
        { key: 'offense_vs_defense', label: 'Offense vs Defense', type: 'select', options: FIVE_POINT_SCALES.offense_vs_defense },
        { key: 'guards_vs_forwards', label: 'Guards vs Forwards', type: 'select', options: FIVE_POINT_SCALES.guards_vs_forwards },
        { key: 'inside_vs_outside', label: 'Inside vs Outside', type: 'select', options: FIVE_POINT_SCALES.inside_vs_outside },
      ],
    },
  ];

  // Budget-constrained pools — rendered with the pdc.html ballot widget's
  // range+number-pair-with-running-total shape (myBallot), parameterized by
  // `budget`/`fields` instead of that widget's hardcoded BALLOT_TOTAL/opts.
  //
  // `oneFieldMax` lets exactly one field in the pool go past its own `max`, up
  // to this value. System Proficiencies: every system has a floor of 50, there
  // are 100 points on top of the floors (8 x 50 + 100 = 500), one system may
  // go to 90 and the rest top out at 80.
  const systemNote = (summary, positives, negatives) =>
    `${summary}\n\nPositives: ${positives}\nNegatives: ${negatives}`;

  const POINT_BUY_POOLS = [
    {
      key: 'system_proficiencies', label: 'System Proficiencies', budget: 500, oneFieldMax: 90,
      note: 'Each System has a floor of 50 points.\n'
        + 'You have 100 additional points to assign as you please.\n'
        + 'You can raise one system to a max of 90.\n'
        + 'The max for everything else is 80.',
      fields: [
        { key: 'balanced', label: 'Balanced', min: 50, max: 80, note: systemNote(
          'Focuses on the overall game and even shot distribution',
          'Limits turnovers',
          'Solid all around but doesn\'t excel at one thing') },
        { key: 'grit_and_grind', label: 'Grit and Grind', min: 50, max: 80, note: systemNote(
          'Emphasis on slowing the game down, playing tough and punishing inside play',
          'Tempo limits opponents, physical style wears down offenses',
          'Decreases comeback chances from a large deficit') },
        { key: 'pace_and_space', label: 'Pace & Space', min: 50, max: 80, note: systemNote(
          'Uses continuous ball and player movement to extend the defense, allowing spacing for 3-pointers and drives',
          'Increased 3-point opportunities, spreads the opposing defense',
          'Sacrifices strength and size, not ideal for isolation players') },
        { key: 'perimeter_centric', label: 'Perimeter Centric', min: 50, max: 80, note: systemNote(
          'Emphasizes a spaced floor with four perimeter shooters and lots of pick and roll',
          'Creates mismatches in favor of stretch bigs',
          'Poor defense against bigs, poor rebounding') },
        { key: 'post_centric', label: 'Post Centric', min: 50, max: 80, note: systemNote(
          'Emphasizes players with size and strength, who prefer to pound the ball inside',
          'Creates mismatches with poor inside defenders, creates open outside shots, more free throws',
          'Limited 3-point attempts, slower tempo') },
        { key: 'triangle', label: 'Triangle', min: 50, max: 80, note: systemNote(
          'Ensures a balanced, freelance approach that utilizes the talents of superstar scorers',
          'Enhanced rebounding, spacing for post and high-post opportunities, facilitates ball movement and isolation scoring',
          'Does not create many 3-point opportunities, requires players with high basketball IQ, does not create early scoring opportunities') },
        { key: 'seven_seconds_or_less', label: 'Seven Seconds or Less', min: 50, max: 80, note: systemNote(
          'Forces tempo with quick shots from the key or three',
          'Many early scoring chances, emphasis on more points per possession',
          'Can translate into poor defensive focus, often outrebounded') },
        { key: 'defense', label: 'Defense', min: 50, max: 80, note: systemNote(
          'Emphasizes making each possession tough, creating fast-break chances with pressure defense',
          'Improved defensive rebounding, great defense',
          'Lack of offensive consistency, increased foul chances') },
      ],
    },
    {
      key: 'off_def_ratings', label: 'Offense / Defense Ratings', budget: 160,
      fields: [
        { key: 'offense', label: 'Offense', min: 0, max: 100 },
        { key: 'defense', label: 'Defense', min: 0, max: 100 },
      ],
    },
  ];

  // Player-minutes depth chart — kept separate from the groups/pools above
  // because it's joined against the team's actual roster at render time, not a
  // static option list. A slot's minutes count toward MINUTES_BUDGET; a slot
  // marked `res: true` (Reserve/inactive, the sheet's "RES") counts as 0
  // regardless of whatever number sits in its minutes field.
  const MINUTES_SLOTS = ['PG', 'SG', 'SF', 'PF', 'C', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15'];
  const MINUTES_BUDGET = 240; // 5 starters x 48 minutes

  function poolTotal(pool, poolValues) {
    poolValues = poolValues || {};
    return pool.fields.reduce((n, f) => n + (Number(poolValues[f.key]) || 0), 0);
  }

  function poolRemaining(pool, poolValues) {
    return pool.budget - poolTotal(pool, poolValues);
  }

  // The fields sitting above their own `max` (only possible with oneFieldMax).
  function poolRaisedFields(pool, poolValues) {
    poolValues = poolValues || {};
    return pool.fields.filter(f => (Number(poolValues[f.key]) || 0) > f.max);
  }

  // The highest value a field may take right now: oneFieldMax if no other
  // field in the pool is already using that one slot, else its own max.
  function fieldMax(pool, field, poolValues) {
    if (!pool.oneFieldMax) return field.max;
    const others = poolRaisedFields(pool, poolValues).filter(f => f.key !== field.key);
    return others.length ? field.max : pool.oneFieldMax;
  }

  // Everything wrong with one pool, as display strings. Empty = usable as-is.
  function poolIssues(pool, poolValues) {
    poolValues = poolValues || {};
    const issues = [];
    if (poolRemaining(pool, poolValues) !== 0) {
      issues.push(`${pool.label}: ${poolTotal(pool, poolValues)}/${pool.budget}`);
    }
    pool.fields.forEach(f => {
      const v = Number(poolValues[f.key]) || 0;
      const hardMax = pool.oneFieldMax || f.max;
      if (v < f.min) issues.push(`${pool.label}: ${f.label} below ${f.min}`);
      if (v > hardMax) issues.push(`${pool.label}: ${f.label} above ${hardMax}`);
    });
    const raised = poolRaisedFields(pool, poolValues);
    if (raised.length > 1) {
      issues.push(`${pool.label}: only one can go above ${raised[0].max} (${raised.map(f => f.label).join(', ')})`);
    }
    return issues;
  }

  function minutesTotal(minutes) {
    minutes = minutes || {};
    return MINUTES_SLOTS.reduce((n, slot) => {
      const row = minutes[slot];
      if (!row || row.res) return n;
      return n + (Number(row.minutes) || 0);
    }, 0);
  }

  function minutesRemaining(minutes) {
    return MINUTES_BUDGET - minutesTotal(minutes);
  }

  const isBlank = v => v === undefined || v === null || v === '';

  // What an untouched field starts at: blank for selects and for an optional
  // group's sliders (blank = playbook default), the floor for other sliders.
  function emptyFieldValue(group, field) {
    return field.type === 'slider' && !group.optional ? (field.min || 0) : '';
  }

  function emptyValues() {
    const values = {};
    FIELD_GROUPS.forEach(g => g.fields.forEach(f => { values[f.key] = emptyFieldValue(g, f); }));
    POINT_BUY_POOLS.forEach(pool => {
      const poolValues = {};
      pool.fields.forEach(f => { poolValues[f.key] = f.min || 0; });
      values[pool.key] = poolValues;
    });
    return values;
  }

  function emptyMinutes() {
    const minutes = {};
    MINUTES_SLOTS.forEach(slot => { minutes[slot] = { slug: '', minutes: 0, res: false }; });
    return minutes;
  }

  // A record (or a live in-progress {values, minutes} pair) is never blocked
  // from saving over an unbalanced point-buy pool or minutes grid — a team
  // should never lose partial work because one slider is off. Instead this is
  // the one place "unbalanced" is decided, so the edit form's warning, the
  // read view's warning, and the streamer dashboard's badge can never
  // disagree about which saved settings are actually usable as-is.
  function validityIssues(record) {
    const minutes = (record && record.minutes) || {};
    const issues = valuesIssues((record && record.values) || {});
    if (minutesRemaining(minutes) !== 0) {
      issues.push(`Player Minutes: ${minutesTotal(minutes)}/${MINUTES_BUDGET}`);
    }
    return issues;
  }

  // The part of validityIssues that the Coaching tab's edit form controls:
  // every field and pool, but not the minutes grid (edited elsewhere).
  function valuesIssues(values) {
    const issues = [];
    FIELD_GROUPS.forEach(g => g.fields.forEach(f => {
      const raw = values[f.key];
      if (f.type !== 'slider' || isBlank(raw)) return;
      if (Number(raw) < f.min || Number(raw) > f.max) issues.push(`${f.label}: ${raw} (allowed ${f.min}–${f.max})`);
    }));
    POINT_BUY_POOLS.forEach(pool => issues.push(...poolIssues(pool, values[pool.key])));
    return issues;
  }

  // ── Read-only rendering, shared by the team page's Coaching tab and the
  // streamer dashboard on /committees/stream so the vocabulary and its display
  // logic stay in this one file rather than duplicated between team.js and
  // committees/stream/index.html. `opts.resolveName(slug)` is optional —
  // without it, the minutes table falls back to showing the raw slug.
  // `opts.resolveOvr(slug)`, also optional, adds the player's current OVR.
  function fieldValueLabel(field, raw, group) {
    if (isBlank(raw)) return group && group.optional ? 'Playbook default' : '—';
    return String(raw);
  }

  // ── Notes: an ⓘ next to a label that shows the schema's `note` text. Hover
  // on a pointer device, tap to toggle on touch. One popup at a time, attached
  // to <body> so the multi-column card grid can't clip it.
  let tipEl = null, tipAnchor = null;
  function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; tipAnchor = null; } }
  function showTip(anchor, text) {
    hideTip();
    const tip = document.createElement('div');
    tip.setAttribute('role', 'tooltip');
    tip.style.cssText = 'position:absolute;z-index:1000;max-width:300px;padding:0.5rem 0.65rem;'
      + 'background:var(--bg-card,var(--bg-card));border:1px solid var(--border,var(--border));border-radius:var(--radius-sm);'
      + 'box-shadow:var(--shadow-overlay);color:var(--text-secondary,var(--text-secondary));'
      + 'font-size:var(--text-xs);font-weight:400;line-height:1.4;white-space:pre-line;pointer-events:none';
    tip.textContent = text;
    document.body.appendChild(tip);
    const r = anchor.getBoundingClientRect();
    let left = r.left + r.width / 2 - tip.offsetWidth / 2;
    left = Math.max(6, Math.min(left, window.innerWidth - tip.offsetWidth - 6));
    let top = r.top - tip.offsetHeight - 8;
    if (top < 4) top = r.bottom + 8;
    tip.style.left = `${left + window.scrollX}px`;
    tip.style.top = `${top + window.scrollY}px`;
    tipEl = tip;
    tipAnchor = anchor;
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', e => { if (tipEl && !e.target.closest('.cs-note')) hideTip(); });
    window.addEventListener('scroll', hideTip, { passive: true });
  }

  function noteIcon(text) {
    const icon = document.createElement('span');
    icon.className = 'cs-note';
    icon.textContent = 'ⓘ';
    icon.tabIndex = 0;
    icon.setAttribute('aria-label', text);
    icon.style.cssText = 'margin-left:0.35rem;color:var(--text-muted,var(--text-muted));cursor:help;font-weight:400;font-size:0.85em';
    if (window.matchMedia('(hover: none)').matches) {
      icon.addEventListener('click', e => {
        e.stopPropagation();
        if (tipAnchor === icon) hideTip(); else showTip(icon, text);
      });
    } else {
      icon.addEventListener('mouseenter', () => showTip(icon, text));
      icon.addEventListener('mouseleave', hideTip);
      icon.addEventListener('focus', () => showTip(icon, text));
      icon.addEventListener('blur', hideTip);
    }
    return icon;
  }

  // A label element with the item's note attached, if it has one.
  function labelWithNote(text, note, cssText) {
    const l = document.createElement('span');
    l.style.cssText = cssText || '';
    l.textContent = text;
    if (note) l.appendChild(noteIcon(note));
    return l;
  }

  // `was`, when given, marks the row as changed since the settings were last
  // entered into 2K and shows the old value under the new one.
  // Alternate rows are shaded so a label can be followed across to its
  // value. Rows sit after the card's title, so the shaded ones are the 2nd,
  // 4th, … rows. A changed row keeps its own highlight.
  if (typeof document !== 'undefined' && !document.getElementById('cs-row-style')) {
    const st = document.createElement('style');
    st.id = 'cs-row-style';
    st.textContent = '.cs-row:nth-child(odd){background:var(--bg-subtle,var(--bg-subtle))}';
    document.head.appendChild(st);
  }

  function row(label, value, note, was) {
    const r = document.createElement('div');
    r.className = 'cs-row';
    r.style.cssText = 'display:flex;justify-content:space-between;gap:1rem;padding:0.3rem 0.4rem;margin:0 -0.4rem;font-size:var(--text-sm);border-bottom:1px solid var(--border-subtle,var(--border))';
    const l = labelWithNote(label, note, 'color:var(--text-muted,var(--text-muted))');
    const v = document.createElement('span');
    v.style.cssText = 'color:var(--text-primary,var(--text-primary));font-weight:600;text-align:right';
    v.textContent = value;
    if (was !== undefined) {
      r.classList.add('cs-changed');
      r.style.cssText += ';background:var(--gold-bg);box-shadow:inset 3px 0 0 var(--gold);padding-left:0.5rem;padding-right:0.4rem;margin:0 -0.4rem';
      l.style.color = 'var(--text-primary)';
      const old = document.createElement('div');
      old.style.cssText = 'font-size:var(--text-xs);font-weight:400;color:var(--text-muted,var(--text-muted))';
      old.textContent = `was ${was}`;
      v.appendChild(old);
    }
    r.appendChild(l);
    r.appendChild(v);
    return r;
  }

  function groupCard(title, note) {
    const card = document.createElement('div');
    card.style.cssText = 'background:var(--bg-card,var(--bg-card));border:1px solid var(--border,var(--border));border-radius:var(--radius);padding:0.9rem 1rem;margin-bottom:0.9rem';
    const h = document.createElement('div');
    h.style.cssText = 'font-weight:700;font-size:var(--text-base);margin-bottom:0.4rem';
    h.textContent = title;
    if (note) h.appendChild(noteIcon(note));
    card.appendChild(h);
    return card;
  }

  function renderReadOnly(container, record, opts) {
    opts = opts || {};
    // `opts.detail(key)`: a node to sit under a setting's row (the Coaching
    // tab's last-change line), or null.
    const withDetail = (r, key) => {
      // The label stays whole; only a long value may wrap.
      r.firstChild.style.flex = '0 0 auto';
      r.lastChild.style.flex = '1 1 0';
      const n = opts.detail && opts.detail(key);
      if (n) {
        // Its own full-width line under the label and value.
        r.style.flexWrap = 'wrap';
        r.style.rowGap = '0';
        n.style.flex = '1 0 100%';
        r.appendChild(n);
      }
      return r;
    };
    container.innerHTML = '';

    const status = document.createElement('div');
    status.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted,var(--text-muted));margin-bottom:1rem';
    if (!record) {
      status.textContent = 'No coaching settings saved yet.';
      container.appendChild(status);
      return;
    }
    const savedLine = record.updated_at
      ? `Saved ${new Date(record.updated_at).toLocaleString()} by ${record.updated_by || 'unknown'}`
      : 'Not yet saved';
    const enteredLine = record.entered_at
      ? `Entered into the game ${new Date(record.entered_at).toLocaleString()} by ${record.entered_by}`
      : 'Not yet entered into the game';
    status.textContent = `${savedLine} · ${enteredLine}${record.pending ? ' · PENDING ENTRY' : ''}`;
    // `opts.hideStatus`: a past version (the Coaching tab's History) has its
    // own who/when, and this line describes the record as it stands now.
    if (!opts.hideStatus) container.appendChild(status);

    // `opts.showChanges`: highlight what differs from what a streamer last
    // entered into 2K (`entered_values`/`entered_minutes`, kept by the API),
    // so pending settings show only the edits to make. Nothing to compare
    // before a team's first entry.
    // `opts.base` ({values, minutes}) compares against any version instead:
    // History highlights what a version changed from the one before it.
    const base = opts.base
      ? { values: opts.base.values || {}, minutes: opts.base.minutes || {} }
      : opts.showChanges && record.pending && record.entered_values
        ? { values: record.entered_values || {}, minutes: record.entered_minutes || {} }
        : null;
    let changeCount = 0;
    const was = (now, then) => {
      if (!base || now === then) return undefined;
      changeCount++;
      return then;
    };
    let changesLine = null;
    if (opts.showChanges && record.pending) {
      changesLine = document.createElement('div');
      changesLine.style.cssText = 'font-size:var(--text-sm);font-weight:700;margin:-0.5rem 0 1rem';
      container.appendChild(changesLine);
    }

    // Minutes are only flagged here when this view shows them.
    const issues = opts.skipMinutesCard ? valuesIssues(record.values || {}) : validityIssues(record);
    if (issues.length) {
      const warn = document.createElement('div');
      warn.style.cssText = 'font-size:var(--text-xs);font-weight:700;color:var(--gold,var(--gold));margin:' + (opts.hideStatus ? '0' : '-0.5rem') + ' 0 1rem';
      warn.dataset.icon = 'warning';
      warn.textContent = 'Not balanced — ' + issues.join(' · ');
      container.appendChild(warn);
    }

    // Cards go in their own flow container, separate from the status/warning
    // lines above, so a page styling it as a multi-column layout (see
    // teams/team.js's `.cs-cards-grid`) doesn't pull those header lines into
    // the columns along with the cards.
    const cardsWrap = document.createElement('div');
    cardsWrap.className = 'cs-cards-grid';
    container.appendChild(cardsWrap);

    const values = record.values || {};
    FIELD_GROUPS.forEach(group => {
      const card = groupCard(group.label, group.note);
      group.fields.forEach(f => {
        const now = fieldValueLabel(f, values[f.key], group);
        const then = base && fieldValueLabel(f, base.values[f.key], group);
        card.appendChild(withDetail(row(f.label, now, f.note, was(now, then)), f.key));
      });
      cardsWrap.appendChild(card);
    });

    POINT_BUY_POOLS.forEach(pool => {
      const poolValues = values[pool.key] || {};
      const card = groupCard(pool.label, pool.note);
      const basePool = (base && base.values[pool.key]) || {};
      pool.fields.forEach(f => {
        const now = fieldValueLabel(f, poolValues[f.key]);
        const then = base && fieldValueLabel(f, basePool[f.key]);
        card.appendChild(withDetail(row(f.label, now, f.note, was(now, then)), `${pool.key}.${f.key}`));
      });
      card.appendChild(row('Total', `${poolTotal(pool, poolValues)} / ${pool.budget}`));
      cardsWrap.appendChild(card);
    });

    // `opts.skipMinutesCard` lets a caller that already renders minutes
    // itself, merged into a player-indexed table elsewhere on the page (the
    // team page's Roster Settings), skip the duplicate slot-indexed card
    // here. Default false — the streamer dashboard on /stream has no such
    // table and still needs this card as its only view of minutes.
    if (!opts.skipMinutesCard) {
      const minutes = record.minutes || {};
      const mCard = groupCard('Player Minutes');
      const filled = m => m && (m.slug || m.minutes);
      const nameOf = slug => slug ? ((opts.resolveName && opts.resolveName(slug)) || slug) : '—';
      const minLabel = m => (m && m.res) ? 'RES' : String((m && m.minutes) || 0);
      MINUTES_SLOTS.forEach(slot => {
        const m = minutes[slot];
        const old = base && base.minutes[slot];
        if (!filled(m) && !filled(old)) return;
        const slug = (filled(m) && m.slug) || '';
        const ovr = slug && opts.resolveOvr ? opts.resolveOvr(slug) : '';
        const now = minLabel(filled(m) ? m : null);
        // A different player in the slot is the change to make, whatever
        // his minutes; otherwise only the minutes/RES changed.
        const oldSlug = (filled(old) && old.slug) || '';
        const oldMin = minLabel(filled(old) ? old : null);
        const then = base && (`${oldSlug}|${oldMin}` === `${slug}|${now}` ? now
          : oldSlug !== slug ? `${nameOf(oldSlug)} ${oldMin}` : oldMin);
        const label = `${slot} — ${nameOf(slug)}${ovr ? ` · ${ovr} OVR` : ''}`;
        mCard.appendChild(row(label, now, undefined, was(now, then)));
      });
      mCard.appendChild(row('Total', `${minutesTotal(minutes)} / ${MINUTES_BUDGET}`));
      cardsWrap.appendChild(mCard);
    }

    if (changesLine) {
      if (!base) {
        changesLine.style.color = 'var(--text-muted)';
        changesLine.textContent = 'First entry — nothing earlier to compare, so enter everything.';
      } else if (changeCount) {
        changesLine.style.color = 'var(--gold)';
        changesLine.textContent = `${changeCount} change${changeCount === 1 ? '' : 's'} since last entered — highlighted below.`;
      } else {
        changesLine.style.color = 'var(--text-muted)';
        changesLine.textContent = 'Saved again, but nothing differs from what was last entered.';
      }
    }
  }

  // What changed between two versions ({values, minutes}), for the Coaching
  // tab's History: one entry per field and per player, {label, was, now}, in
  // the order the profile reads. Minutes are compared by player rather than
  // by slot, since moving one player shifts every slot under him: "Poole:
  // SG 30 → 6th 28" is the change, not five slots that each look different.
  // `prev` null (a team's first version) is no changes.
  const slotLabel = slot => /^\d+$/.test(slot) ? `${slot}th` : slot;
  function playerSpots(minutes) {
    const out = {};
    MINUTES_SLOTS.forEach(slot => {
      const m = (minutes || {})[slot];
      if (m && m.slug) out[m.slug] = `${slotLabel(slot)} · ${m.res ? 'RES' : `${Number(m.minutes) || 0} min`}`;
    });
    return out;
  }
  function diffVersions(prev, next, opts) {
    opts = opts || {};
    if (!prev) return [];
    const out = [];
    const pv = prev.values || {}, nv = (next && next.values) || {};
    FIELD_GROUPS.forEach(group => group.fields.forEach(f => {
      const was = fieldValueLabel(f, pv[f.key], group), now = fieldValueLabel(f, nv[f.key], group);
      if (was !== now) out.push({ key: f.key, label: f.label, was, now });
    }));
    POINT_BUY_POOLS.forEach(pool => pool.fields.forEach(f => {
      const was = fieldValueLabel(f, (pv[pool.key] || {})[f.key]), now = fieldValueLabel(f, (nv[pool.key] || {})[f.key]);
      if (was !== now) out.push({ key: `${pool.key}.${f.key}`, label: `${pool.label}: ${f.label}`, was, now });
    }));
    const a = playerSpots(prev.minutes), b = playerSpots(next && next.minutes);
    const order = [];
    MINUTES_SLOTS.forEach(slot => {
      [(next && next.minutes || {})[slot], (prev.minutes || {})[slot]].forEach(m => {
        if (m && m.slug && !order.includes(m.slug)) order.push(m.slug);
      });
    });
    const name = slug => (opts.resolveName && opts.resolveName(slug)) || slug;
    order.forEach(slug => {
      if (a[slug] !== b[slug]) out.push({ key: slug, label: name(slug), was: a[slug] || 'not listed', now: b[slug] || 'not listed', player: true });
    });
    return out;
  }

  // The last change to each setting, and whether it is in 2K: `{last,
  // waiting}`, both keyed like diffVersions' `key` (field or `pool.field`),
  // with the whole rotation as one key, `rotation`. `last[key]` is {was, now, at, by}; `waiting[key]`
  // is what 2K has instead. The rotation and the profile save to one record,
  // so its `updated_by` can't say who changed which setting: `events`
  // (GET /api/coaching-history/{team}, newest first, or null when it couldn't
  // be read) can, back to 2026-11-24. A key with no `last` hasn't changed
  // since. `firstEntry`: nothing has been entered yet, so all of it waits.
  function settingChanges(record, events) {
    const keyOf = d => (d.player ? 'rotation' : d.key);
    const out = { last: {}, waiting: {}, firstEntry: false };
    if (!record) return out;
    if (record.pending) {
      if (!record.entered_values) out.firstEntry = true;
      else diffVersions({ values: record.entered_values, minutes: record.entered_minutes }, record)
        .forEach(d => { out.waiting[keyOf(d)] = d.player ? {} : { in2k: d.was }; });
    }
    if (!events) return out;
    const savedBy = { [record.updated_at]: record.updated_by };
    events.forEach(e => { if (e.kind === 'saved') savedBy[e.at] = e.by; });
    let newer = { values: record.values, minutes: record.minutes, at: record.updated_at, by: record.updated_by };
    events.forEach(e => {
      if (e.kind !== 'saved' && e.kind !== 'entered') return;
      if (e.kind === 'saved' && e.at === record.updated_at) return;
      diffVersions(e, newer).forEach(d => {
        const key = keyOf(d);
        if (key in out.last) return;
        out.last[key] = { at: newer.at, by: newer.by, ...(d.player ? {} : { was: d.was, now: d.now }) };
      });
      // An entry's `by` is the streamer, who didn't choose the settings:
      // credit the save he entered.
      newer = e.kind === 'saved' ? e : { ...e, at: e.version || e.at, by: savedBy[e.version] || null };
    });
    return out;
  }

  global.CoachingSettings = {
    FIELD_GROUPS, POINT_BUY_POOLS, MINUTES_SLOTS, MINUTES_BUDGET,
    poolTotal, poolRemaining, poolIssues, fieldMax, valuesIssues, minutesTotal, minutesRemaining, validityIssues,
    emptyValues, emptyFieldValue, emptyMinutes, renderReadOnly, labelWithNote, noteIcon, diffVersions, settingChanges,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.CoachingSettings;
  }
})(typeof window !== 'undefined' ? window : globalThis);
