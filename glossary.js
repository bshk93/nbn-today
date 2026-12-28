// glossary.js: plain-word definitions of the cap and contract terms.
//
// One list, read two ways: /glossary/ prints it, and a page calls
//   Glossary.mark(root, selector)
// after it draws labels like "First Apron" or "UFA Hold". Each matching element
// whose text is a term here gets a dotted underline, and hovering, tapping or
// focusing it opens the definition. An element that isn't a term is left alone,
// so a call is safe on a mixed list of labels, and safe to repeat.
//
// Never put a dollar figure in a definition: those change every season and live
// in /cap-settings/. `rule` is the rulebook section the definition sums up, and
// tests/glossary.test.js fails if that section goes away. When a rule changes
// in rulebook/index.html, change its entry here too.
(function (global) {
  const GROUPS = ['The cap', 'Exceptions', 'Free agency', 'Contracts', 'Trades', 'Draft picks'];

  // id: the anchor on /glossary/. aka: other ways the site writes it.
  const TERMS = [
    { id: 'salary-cap', group: 0, term: 'Salary cap', aka: ['Cap'], rule: '1.2',
      def: 'The spending line for the season, the same figure as the NBA’s. It is a soft cap: a team can go over it, but only by using an exception, such as re-signing its own player.' },
    { id: 'team-salary', group: 0, term: 'Team salary', aka: ['Payroll'], rule: '1.3',
      def: 'Everything on a team’s books: player salaries, dead cap and cap holds. Cap holds count against the salary cap, but not against the aprons or a hard cap.' },
    { id: 'cap-room', group: 0, term: 'Cap room', aka: ['Cap space'], rule: '3.1',
      def: 'How far a team’s salary is below the salary cap. It can spend that much on free agents without needing an exception.' },
    { id: 'first-apron', group: 0, term: 'First apron', aka: ['1st apron'], rule: '1.5',
      def: 'A line above the salary cap. A team over it can’t use the bigger mid-level exception, and can take back only slightly more salary than it sends out in a trade.' },
    { id: 'second-apron', group: 0, term: 'Second apron', aka: ['2nd apron'], rule: '1.6',
      def: 'A higher line with stricter limits. On top of the first apron’s, a team over it has no mid-level exception, can’t combine players’ salaries to trade for a pricier one, and has a future first-round pick frozen.' },
    { id: 'hard-cap', group: 0, term: 'Hard cap', aka: [], rule: '1.3',
      def: 'A limit no signing or trade can take a team over. There is one for the whole league, and some moves, such as using certain exceptions, also hard-cap a team at the first or second apron for the rest of the season.' },
    { id: 'dead-cap', group: 0, term: 'Dead cap', aka: ['Dead money'], rule: '5.2',
      def: 'Salary still owed to a player the team has released. It counts against the team until those seasons pass.' },
    { id: 'empty-roster-charge', group: 0, term: 'Empty roster charge', aka: [], rule: '2.1a',
      def: 'A rookie-minimum salary charged for each player a team is short of 12 on its standard roster.' },

    { id: 'exception', group: 1, term: 'Exception', aka: ['Cap exceptions'], rule: '3.2',
      def: 'A way to sign a player while over the salary cap. Each has its own salary and length limits, and can’t be added to cap room to make a bigger offer.' },
    { id: 'mle', group: 1, term: 'Mid-level exception', aka: ['MLE'], rule: '3.2',
      def: 'The main exception for signing free agents. A team gets one of three versions, depending on its salary on July 1: non-taxpayer, taxpayer or room.' },
    { id: 'ntmle', group: 1, term: 'Non-taxpayer MLE', aka: ['NTMLE'], rule: '3.3',
      def: 'The biggest mid-level exception, for up to 4 years. It can be split between players. Using it hard-caps the team at the first apron.' },
    { id: 'tmle', group: 1, term: 'Taxpayer MLE', aka: ['TMLE'], rule: '3.4',
      def: 'A smaller mid-level exception for teams near or over the first apron, for up to 2 years. Using it hard-caps the team at the second apron.' },
    { id: 'room-exception', group: 1, term: 'Room exception', aka: ['Room MLE'], rule: '3.6',
      def: 'The mid-level exception for teams that start the year well under the cap, for up to 3 years. It doesn’t hard-cap the team.' },
    { id: 'bae', group: 1, term: 'Bi-annual exception', aka: ['BAE'], rule: '3.5',
      def: 'A small extra exception, for up to 2 years, that a team below the first apron can’t use two years in a row. Using it hard-caps the team at the first apron.' },
    { id: 'tpe', group: 1, term: 'Trade exception', aka: ['TPE', 'Trade exceptions'], rule: '4.1a',
      def: 'Credit a team over the cap gets for sending out more salary than it takes back in a trade. For a year, it can use that credit to take in a player without sending salary back.' },

    { id: 'ufa', group: 2, term: 'Unrestricted free agent', aka: ['UFA'], rule: '3.1',
      def: 'A player whose contract is up and who can sign with any team. His old team can’t match the offer.' },
    { id: 'rfa', group: 2, term: 'Restricted free agent', aka: ['RFA'], rule: '3.15',
      def: 'A free agent, usually with under 4 years of experience, whose team made him a qualifying offer. Other teams can bid, but his team can match and keep him.' },
    { id: 'qualifying-offer', group: 2, term: 'Qualifying offer', aka: ['QO'], rule: '3.1',
      def: 'A one-year offer a team makes to its own player to keep him a restricted free agent. Without it, he is unrestricted.' },
    { id: 'offer-sheet', group: 2, term: 'Offer sheet', aka: [], rule: '3.15',
      def: 'Another team’s contract offer to a restricted free agent. His own team has 48 hours to match it or lose him.' },
    { id: 'cap-hold', group: 2, term: 'Cap hold', aka: ['Cap holds', 'UFA hold', 'RFA hold'], rule: '3.10',
      def: 'A placeholder charge that keeps a team’s claim on its own free agent until he signs somewhere or is renounced. It uses up cap room, but nobody is being paid it.' },
    { id: 'renounce', group: 2, term: 'Renounce', aka: ['Renounced', 'Renounced (no cap hold)'], rule: '3.10',
      def: 'To give up a free agent’s cap hold, which frees the room but loses the team’s Bird rights to him.' },
    { id: 'bird-rights', group: 2, term: 'Bird rights', aka: ['Full Bird'], rule: '3.8',
      def: 'The right to re-sign your own player while over the cap. With 3 or more seasons on the team (Full Bird), he can be paid up to the maximum, for up to 5 years. Trades don’t reset the count.' },
    { id: 'early-bird', group: 2, term: 'Early Bird', aka: [], rule: '3.8',
      def: 'Bird rights after 2 seasons with a team. He can be paid up to 175% of his old salary, or a bit over the league average if that is more, for 2 to 4 years.' },
    { id: 'non-bird', group: 2, term: 'Non-Bird', aka: [], rule: '3.8',
      def: 'The weakest Bird rights, for a player with a season or less on the team. He can generally be paid up to 120% of his old salary.' },

    { id: 'shorthand', group: 3, term: '“2+1 PO, $43M”', aka: ['Contract'], rule: '6.1',
      def: 'How the site writes a contract: guaranteed years, plus any years that aren’t certain, then the total money. PO is a player option, TO a team option, NG not guaranteed. So this is 2 guaranteed years and a player option, worth $43M in all.' },
    { id: 'player-option', group: 3, term: 'Player option', aka: ['PO', 'Player Opt'], rule: '6.1',
      def: 'A contract year the player can take or turn down. If he turns it down, he becomes a free agent.' },
    { id: 'team-option', group: 3, term: 'Team option', aka: ['TO', 'Team Opt'], rule: '6.1',
      def: 'A contract year the team can take or turn down. If it turns it down, the player becomes a free agent.' },
    { id: 'non-guaranteed', group: 3, term: 'Non-guaranteed', aka: ['NG', 'Non-Gtd'], rule: '6.1',
      def: 'A year the team can get out of by releasing the player before a set date, owing him little or nothing. After that date it owes the full salary.' },
    { id: 'two-way', group: 3, term: 'Two-way contract', aka: ['Two-way', '2W', 'Two-way eligible', 'Two-Way Contracts'], rule: '2.2',
      def: 'A contract with no salary, for a player with 3 or fewer years of experience in every season it covers. Each team can have 3, outside the 15-man roster, and each can play up to 50 games a season.' },
    { id: 'minimum', group: 3, term: 'Minimum contract', aka: ['Minimum'], rule: '3.12',
      def: 'The least a player can be paid. It goes up with experience, and a team can offer it even when it is over the cap.' },
    { id: 'maximum', group: 3, term: 'Maximum contract', aka: ['Maximum'], rule: '3.11',
      def: 'The most a player can be paid in the first year of a deal: 25%, 30% or 35% of the salary cap, depending on his experience.' },
    { id: 'extension', group: 3, term: 'Extension', aka: ['Extensions'], rule: '6.2',
      def: 'New years added to a player’s contract before it runs out, so he never reaches free agency.' },
    { id: 'stretch', group: 3, term: 'Stretch', aka: ['Stretch provision'], rule: '5.1',
      def: 'Spreading what a released player is owed over more seasons: twice the years he had left, plus one. The yearly hit is smaller but lasts longer.' },

    { id: 'salary-matching', group: 4, term: 'Salary matching', aka: [], rule: '4.2',
      def: 'The rule that a team over the cap must send out enough salary for what it takes back. How much is enough depends on the amount sent and whether the team is over an apron.' },
    { id: 'sign-and-trade', group: 4, term: 'Sign-and-trade', aka: ['S&T'], rule: '3.14',
      def: 'A team signs its own free agent and trades him straight away. The team getting him is hard-capped at the first apron.' },
    { id: 'byc', group: 4, term: 'Base year compensation', aka: ['BYC'], rule: '4.2',
      def: 'In some sign-and-trades where the player gets a big raise, his old team can count only part of his new salary as outgoing.' },

    { id: 'draft-rights', group: 5, term: 'Draft rights', aka: [], rule: '7.1',
      def: 'A team’s claim to a player it drafted but hasn’t signed. A first-round pick’s rights count against the cap; he doesn’t take a roster spot.' },
    { id: 'stash', group: 5, term: 'Stash', aka: ['Stashed'], rule: '7.4',
      def: 'To keep a drafted player’s rights without signing him, because he is playing overseas or isn’t in 2K.' },
    { id: 'protected-pick', group: 5, term: 'Protected pick', aka: ['Protection'], rule: '7.2',
      def: 'A traded pick the old owner keeps if it lands high enough. “Top-10 protected” means it only changes hands if it falls 11th or later.' },
    { id: 'pick-swap', group: 5, term: 'Pick swap', aka: ['Swap'], rule: '7.2',
      def: 'The right to trade places in the draft: one team ends up with the better of the two picks, the other with the worse.' },
    { id: 'stepien', group: 5, term: 'Stepien Rule', aka: [], rule: '7.2',
      def: 'A team can’t trade away its first-round picks in back-to-back years. The site marks a pick as locked when trading it would break this.' },
    { id: 'frozen-pick', group: 5, term: 'Frozen pick', aka: [], rule: '7.3',
      def: 'A first-round pick seven seasons out that a team over the second apron can’t trade. If the team is that high again in at least two of the next four years, the pick drops to the end of the round.' },
  ].map(t => ({ ...t, group: GROUPS[t.group] }));

  const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const byLabel = new Map();
  TERMS.forEach(t => [t.term, ...t.aka].forEach(l => byLabel.set(norm(l), t)));

  /** The term a label names, or null. "Hard Cap (First Apron)" reads as "Hard Cap". */
  function find(label) {
    const l = norm(label).replace(/:$/, '');
    return byLabel.get(l) || byLabel.get(l.replace(/ \([^)]*\)$/, '')) || null;
  }

  let pop = null, anchor = null, pinned = false, timer = null;
  function hide() {
    clearTimeout(timer);
    if (pop) pop.remove();
    if (anchor) anchor.setAttribute('aria-expanded', 'false');
    pop = anchor = null; pinned = false;
  }
  function show(el, t) {
    clearTimeout(timer);
    if (anchor === el) return;
    hide();
    pop = document.createElement('div');
    pop.className = 'ui-term-pop';
    const name = document.createElement('strong');
    name.textContent = t.term;
    const def = document.createElement('p');
    def.textContent = t.def;
    const links = document.createElement('div');
    links.className = 'ui-term-links';
    links.innerHTML = `<a href="/rulebook/#s${t.rule.replace('.', '-')}">Rulebook § ${t.rule}</a><a href="/glossary/#${t.id}">All terms</a>`;
    pop.append(name, def, links);
    pop.addEventListener('mouseenter', () => clearTimeout(timer));
    pop.addEventListener('mouseleave', leave);
    // Straight after its term in the page, so Tab goes from the term to the links.
    el.after(pop);
    const r = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - pop.offsetWidth - 8));
    const below = r.bottom + 6;
    const top = below + pop.offsetHeight > innerHeight - 8 && r.top - pop.offsetHeight - 6 > 0
      ? r.top - pop.offsetHeight - 6 : below;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    anchor = el;
    el.setAttribute('aria-expanded', 'true');
  }
  function leave() {
    clearTimeout(timer);
    if (!pinned) timer = setTimeout(hide, 180);
  }

  function mark(root, selector) {
    if (!root) return;
    root.querySelectorAll(selector).forEach(el => {
      if (el.querySelector('.ui-term')) return;
      // The label is the element's first piece of text; anything after it stays put.
      const node = [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      const t = node && find(node.textContent);
      if (!t) return;
      const [, pre, text, post] = node.textContent.match(/^(\s*)([\s\S]*?)(:?\s*)$/);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ui-term';
      b.textContent = text;
      b.setAttribute('aria-expanded', 'false');
      b.addEventListener('pointerenter', e => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(timer);
        timer = setTimeout(() => show(b, t), 120);
      });
      b.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') leave(); });
      b.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (anchor === b && pinned) { hide(); return; }
        show(b, t);
        pinned = true;
      });
      node.replaceWith(pre, b, post);
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', e => { if (pop && !pop.contains(e.target)) hide(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !pop) return;
      const back = pop.contains(document.activeElement) ? anchor : null;
      hide();
      if (back) back.focus();
    });
    // The popup is fixed to the screen, so it closes rather than drift from its term.
    addEventListener('scroll', () => { if (pop) hide(); }, { passive: true, capture: true });
    addEventListener('resize', hide);
  }

  global.Glossary = Object.freeze({ TERMS, GROUPS, find, mark });
  if (typeof module !== 'undefined') module.exports = global.Glossary;
})(typeof window !== 'undefined' ? window : globalThis);
