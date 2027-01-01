// Member roles in words: what each one is called on a page, what it lets its
// holder do, and which committee it belongs to. The role names themselves,
// and which roles bring others with them, are nbn-api's VALID_ROLES and
// ROLE_IMPLIES (routers/constants.py); keep this in step when one is added.
(function () {
  const TEAMS = 'ATL BKN BOS CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' ');

  // One card per committee on /members, in this order. A head comes first in
  // its committee's `roles`.
  const GROUPS = [
    { id: 'admin', title: 'Admins', roles: ['admin'],
      desc: 'Everything, plus member accounts and roles.' },
    { id: 'bod', title: 'Board of Directors', roles: ['bod'],
      desc: 'Edits tenures and sees awards early. Also has Rosters and Curator.' },
    { id: 'rosters', title: 'Rosters', roles: ['rosters'],
      desc: 'Edits rosters, contracts and draft picks.' },
    { id: 'fac', title: 'PDC · Free agency', roles: ['fac_head', 'fac'],
      desc: 'Reviews free-agent offers and votes on the ballot. The head finalizes.' },
    { id: 'poext', title: 'PDC · Options & extensions', roles: ['poext_head', 'poext'],
      desc: 'Reviews player options and extensions. The head finalizes.' },
    { id: 'agent', title: 'PDC · Agents', roles: ['agent'],
      desc: 'Claims players and negotiates their offers down to a final set (§ 4.7).' },
    { id: 'trc', title: 'Trade Review Committee', roles: ['trc_head', 'trc'],
      desc: 'Votes on trade requests. The head rejects or finalizes; any member can finalize one the head approved.' },
    { id: 'streamer', title: 'Streamers', roles: ['streamer'],
      desc: 'Claims games to stream and answers stream requests.' },
    { id: 'updates', title: 'Updates', roles: ['updates'],
      desc: 'Ticks off ratings changes once they are in the 2K roster file.' },
    { id: 'stats', title: 'Stats', roles: ['stats'],
      desc: 'Triggers a stats build and logs NBNFL games.' },
    { id: 'recruiter', title: 'Recruiting', roles: ['recruiter'],
      desc: 'Reads applications from the join form and tracks who has been contacted.' },
    { id: 'curator', title: 'Curators', roles: ['curator'],
      desc: 'Edits player bios and reviews news articles.' },
    { id: 'bookie', title: 'Bookies', roles: ['bookie'],
      desc: 'Opens, locks and settles bets and futures markets.' },
  ];

  const LABEL = {
    admin: 'Admin', bod: 'Board', rosters: 'Rosters', curator: 'Curator',
    stats: 'Stats', bookie: 'Bookie', updates: 'Updates', streamer: 'Streamer',
    fac: 'PDC FA', fac_head: 'PDC FA head', agent: 'Agent',
    poext: 'PDC Ext', poext_head: 'PDC Ext head', trc: 'TRC', trc_head: 'TRC head', recruiter: 'Recruiter',
  };

  const IMPLIES = {
    bod: ['rosters', 'curator'],
    fac_head: ['fac', 'agent'],
    poext_head: ['poext', 'agent'],
    trc_head: ['trc'],
  };

  const NAMED = GROUPS.flatMap(g => g.roles);
  const isTeam = r => TEAMS.includes(String(r).toUpperCase()) && r === String(r).toLowerCase();
  const isHead = r => r === 'admin' || r.endsWith('_head');
  const groupOf = r => GROUPS.find(g => g.roles.includes(r)) || null;

  function label(r) { return LABEL[r] || (isTeam(r) ? r.toUpperCase() : r); }

  function describe(r) {
    if (isTeam(r)) return `${r.toUpperCase()} front office: their trading block, and proposing or consenting to their trades`;
    const g = groupOf(r);
    if (!g) return r;
    const implied = IMPLIES[r] ? ` Includes ${IMPLIES[r].map(label).join(' and ')}.` : '';
    return `${g.title}${isHead(r) && r !== 'admin' ? ' (head)' : ''}: ${g.desc}${implied}`;
  }

  // Named roles in committee order, then team roles alphabetically.
  function sort(roles) {
    const rank = r => { const i = NAMED.indexOf(r); return i >= 0 ? i : NAMED.length; };
    return [...roles].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }

  // Roles someone has without holding them: a head's own committee, the
  // board's rosters and curator. role -> the held role that brings it.
  function impliedBy(roles) {
    const out = {};
    for (const r of roles) for (const i of IMPLIES[r] || []) if (!roles.includes(i) && !out[i]) out[i] = r;
    return out;
  }

  window.MemberRoles = { TEAMS, GROUPS, NAMED, IMPLIES, label, describe, sort, impliedBy, isTeam, isHead, groupOf };
})();
