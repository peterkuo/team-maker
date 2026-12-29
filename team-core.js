'use strict';

(function (root) {
  const MAX_MEMBERS = 1000;
  const MAX_CONFLICT_RULES = 100;
  const SOLVER_RESTARTS = 80;

  function createCryptoPrng(cryptoApi) {
    const api = cryptoApi || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!api || typeof api.getRandomValues !== 'function') {
      const err = new Error('Web Crypto API unavailable');
      err.code = 'ERR_NO_WEB_CRYPTO';
      throw err;
    }
    const buf = new Uint32Array(256);
    let idx = buf.length;
    return function nextU32() {
      if (idx >= buf.length) {
        api.getRandomValues(buf);
        idx = 0;
      }
      return buf[idx++] >>> 0;
    };
  }

  function randomBelowInt(limit, nextU32) {
    if (!Number.isInteger(limit) || limit <= 0 || limit > 0x100000000) {
      throw new RangeError('limit must be an integer in 1..2^32');
    }
    if (limit === 1) return 0;
    const TWO32 = 0x100000000;
    const maxValid = TWO32 - (TWO32 % limit);
    while (true) {
      const r = nextU32() >>> 0;
      if (r < maxValid) return r % limit;
    }
  }

  function shuffleInPlace(arr, nextU32) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randomBelowInt(i + 1, nextU32);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function stripSeedMarks(raw) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) return { name: '', isSeed: false };
    const isSeed = /^(?:[*＊★☆]+\s*)+|(?:\s*[*＊★☆]+)+$/u.test(trimmed);
    const name = trimmed.replace(/^(?:[*＊★☆]+\s*)+|(?:\s*[*＊★☆]+)+$/gu, '').trim();
    return { name, isSeed };
  }

  // Parses roster lines. Leading and/or trailing * / ＊ / ★ marks a seeded captain/strong member.
  function parseRoster(rawText) {
    const lines = String(rawText ?? '').split(/\r?\n/);
    const members = [];
    for (let i = 0; i < lines.length; i++) {
      const { name, isSeed } = stripSeedMarks(lines[i]);
      if (!name) continue;
      members.push({
        id: members.length,
        name,
        normName: name.toLowerCase(),
        isSeed
      });
    }
    return members;
  }

  // Parses separate-pair rules (each line lists 2+ names that should avoid being in the same group)
  function parseConflictRules(rawRulesText, members) {
    const text = String(rawRulesText ?? '').trim();
    if (!text) return { ok: true, pairs: [], ruleGroups: [] };

    const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (lines.length > MAX_CONFLICT_RULES) {
      return { ok: false, code: 'ERR_TOO_MANY_RULES', max: MAX_CONFLICT_RULES };
    }

    const nameToIds = new Map();
    for (const m of members) {
      if (!nameToIds.has(m.normName)) nameToIds.set(m.normName, []);
      nameToIds.get(m.normName).push(m.id);
    }

    const pairKeySet = new Set();
    const pairs = [];
    const ruleGroups = [];

    for (const line of lines) {
      const tokens = line.split(/[,，、;；/|\t]+/).map(s => stripSeedMarks(s).name).filter(Boolean);
      const matchedIds = [];
      for (const tok of tokens) {
        const ids = nameToIds.get(tok.toLowerCase());
        if (ids && ids.length > 0) {
          for (const id of ids) {
            if (!matchedIds.includes(id)) matchedIds.push(id);
          }
        }
      }
      if (matchedIds.length >= 2) {
        ruleGroups.push({ raw: line, ids: matchedIds });
        for (let i = 0; i < matchedIds.length; i++) {
          for (let j = i + 1; j < matchedIds.length; j++) {
            const a = Math.min(matchedIds[i], matchedIds[j]);
            const b = Math.max(matchedIds[i], matchedIds[j]);
            const key = a + ':' + b;
            if (!pairKeySet.has(key)) {
              pairKeySet.add(key);
              pairs.push([a, b]);
            }
          }
        }
      }
    }

    return { ok: true, pairs, ruleGroups };
  }

  function validateTeamSpec(params) {
    const members = parseRoster(params?.rosterText ?? '');
    if (members.length < 2) {
      return { ok: false, field: 'roster', code: 'ERR_MIN_TWO_MEMBERS', memberCount: members.length };
    }
    if (members.length > MAX_MEMBERS) {
      return { ok: false, field: 'roster', code: 'ERR_TOO_MANY_MEMBERS', max: MAX_MEMBERS };
    }

    const mode = params?.mode === 'bySize' ? 'bySize' : 'byTeams';
    const rawNum = String(params?.targetNumber ?? '').trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    if (!/^\d+$/.test(rawNum)) {
      return { ok: false, field: 'number', code: 'ERR_NUMBER_INVALID' };
    }
    const num = Number(rawNum);

    let teamCount = 2;
    if (mode === 'byTeams') {
      if (num < 2 || num > members.length) {
        return { ok: false, field: 'number', code: 'ERR_TEAM_COUNT_RANGE', maxTeams: members.length };
      }
      teamCount = num;
    } else {
      if (num < 1 || num > members.length) {
        return { ok: false, field: 'number', code: 'ERR_TEAM_SIZE_RANGE', maxSize: members.length };
      }
      teamCount = Math.max(1, Math.ceil(members.length / num));
    }

    const conflictsRes = parseConflictRules(params?.conflictText ?? '', members);
    if (!conflictsRes.ok) {
      return { ok: false, field: 'conflict', code: conflictsRes.code, max: conflictsRes.max };
    }

    // Compute balanced slot capacities across teamCount groups (difference <= 1 when balanceRemainder !== false)
    const balanceRemainder = params?.balanceRemainder !== false;
    const capacities = new Array(teamCount).fill(0);
    if (mode === 'bySize' && !balanceRemainder) {
      let rem = members.length;
      for (let t = 0; t < teamCount; t++) {
        const take = Math.min(num, rem);
        capacities[t] = take;
        rem -= take;
      }
    } else {
      const base = Math.floor(members.length / teamCount);
      const extra = members.length % teamCount;
      for (let t = 0; t < teamCount; t++) {
        capacities[t] = base + (t < extra ? 1 : 0);
      }
    }

    return {
      ok: true,
      spec: {
        members,
        mode,
        targetNumber: num,
        teamCount,
        capacities,
        balanceRemainder,
        conflictPairs: conflictsRes.pairs
      }
    };
  }

  function countViolations(assignmentByMemberId, conflictPairs) {
    let count = 0;
    for (let i = 0; i < conflictPairs.length; i++) {
      const [a, b] = conflictPairs[i];
      if (assignmentByMemberId[a] === assignmentByMemberId[b]) count++;
    }
    return count;
  }

  function buildCandidateTeams(spec, nextU32) {
    const { members, teamCount, capacities } = spec;
    // Shuffle which team indices receive the +1 extra slot (when balanced) so Team 1 isn't always larger
    const caps = capacities.slice();
    if (spec.mode === 'byTeams' || spec.balanceRemainder) {
      shuffleInPlace(caps, nextU32);
    }

    const teams = Array.from({ length: teamCount }, () => []);
    const seeds = shuffleInPlace(members.filter(m => m.isSeed), nextU32);
    const regulars = shuffleInPlace(members.filter(m => !m.isSeed), nextU32);

    // Randomize team filling order for seeds so seed distribution is unbiased across teams
    const teamOrder = shuffleInPlace(Array.from({ length: teamCount }, (_, i) => i), nextU32);
    let cursor = 0;
    for (const s of seeds) {
      let guard = 0;
      while (teams[teamOrder[cursor % teamCount]].length >= caps[teamOrder[cursor % teamCount]] && guard < teamCount) {
        cursor++;
        guard++;
      }
      teams[teamOrder[cursor % teamCount]].push(s);
      cursor++;
    }

    // Fill remaining slots with shuffled regular members
    let regIdx = 0;
    for (let t = 0; t < teamCount; t++) {
      while (teams[t].length < caps[t] && regIdx < regulars.length) {
        teams[t].push(regulars[regIdx++]);
      }
      // Shuffle internal member numbering while keeping seeds visible
      shuffleInPlace(teams[t], nextU32);
    }

    const assign = new Int32Array(members.length);
    for (let t = 0; t < teamCount; t++) {
      for (const m of teams[t]) assign[m.id] = t;
    }
    return { teams, assign };
  }

  function generateTeams(spec, nextU32) {
    const { conflictPairs, members } = spec;
    if (!conflictPairs || conflictPairs.length === 0) {
      const { teams } = buildCandidateTeams(spec, nextU32);
      return { teams, unresolvedConflicts: 0 };
    }

    let best = null;
    let bestViolations = Infinity;

    const attempts = Math.min(SOLVER_RESTARTS, 40 + conflictPairs.length * 4);
    for (let attempt = 0; attempt < attempts; attempt++) {
      const cand = buildCandidateTeams(spec, nextU32);
      let v = countViolations(cand.assign, conflictPairs);
      if (v === 0) {
        return { teams: cand.teams, unresolvedConflicts: 0 };
      }

      // Bidirectional randomized local swap preserving seed balance (seed<->seed or regular<->regular across teams)
      for (let pass = 0; pass < 3 && v > 0; pass++) {
        const pairOrder = shuffleInPlace(conflictPairs.slice(), nextU32);
        for (const [idA, idB] of pairOrder) {
          const teamIdx = cand.assign[idA];
          if (teamIdx !== cand.assign[idB]) continue;
          const endpoints = randomBelowInt(2, nextU32) === 0 ? [idA, idB] : [idB, idA];
          const otherTeams = [];
          for (let t = 0; t < cand.teams.length; t++) {
            if (t !== teamIdx) otherTeams.push(t);
          }
          shuffleInPlace(otherTeams, nextU32);

          let resolvedPair = false;
          for (const moveId of endpoints) {
            const mover = members[moveId];
            const idxInSrc = cand.teams[teamIdx].findIndex(x => x.id === moveId);
            if (idxInSrc === -1) continue;

            for (const otherT of otherTeams) {
              const targetGroup = cand.teams[otherT];
              const groupLen = targetGroup.length;
              if (groupLen === 0) continue;
              const startK = randomBelowInt(groupLen, nextU32);
              for (let offset = 0; offset < groupLen; offset++) {
                const k = (startK + offset) % groupLen;
                const targetM = targetGroup[k];
                if (targetM.isSeed !== mover.isSeed) continue;

                cand.assign[moveId] = otherT;
                cand.assign[targetM.id] = teamIdx;
                const nextV = countViolations(cand.assign, conflictPairs);
                if (nextV < v) {
                  cand.teams[teamIdx][idxInSrc] = targetM;
                  targetGroup[k] = mover;
                  v = nextV;
                  resolvedPair = true;
                  break;
                } else {
                  cand.assign[moveId] = teamIdx;
                  cand.assign[targetM.id] = otherT;
                }
              }
              if (resolvedPair) break;
            }
            if (resolvedPair) break;
          }
        }
      }

      if (v === 0) {
        return { teams: cand.teams, unresolvedConflicts: 0 };
      }
      if (v < bestViolations) {
        bestViolations = v;
        best = cand.teams;
      }
    }

    return { teams: best, unresolvedConflicts: bestViolations };
  }

  function csvSafeCell(val) {
    const s = String(val ?? '');
    const guarded = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    if (/[",\r\n]/.test(guarded)) {
      return '"' + guarded.replace(/"/g, '""') + '"';
    }
    return guarded;
  }

  function formatTeamsPlainText(teams, formatTeamTitle, numbered = true) {
    if (!teams || !teams.length) return '';
    return teams.map((members, idx) => {
      const title = formatTeamTitle(idx + 1, members.length);
      const rows = members.map((m, i) => {
        const star = m.isSeed ? ' ★' : '';
        return numbered ? `${i + 1}. ${m.name}${star}` : `- ${m.name}${star}`;
      });
      return `${title}\n${rows.join('\n')}`;
    }).join('\n\n');
  }

  function formatTeamsCsv(teams, headers = { team: 'Team', order: 'Order', name: 'Name', seed: 'Seed' }) {
    const lines = [
      [headers.team, headers.order, headers.name, headers.seed].map(csvSafeCell).join(',')
    ];
    for (let t = 0; t < (teams?.length || 0); t++) {
      const group = teams[t];
      for (let i = 0; i < group.length; i++) {
        const m = group[i];
        lines.push([
          String(t + 1),
          String(i + 1),
          csvSafeCell(m.name),
          m.isSeed ? '★' : ''
        ].join(','));
      }
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  const api = {
    MAX_MEMBERS,
    MAX_CONFLICT_RULES,
    createCryptoPrng,
    randomBelowInt,
    shuffleInPlace,
    stripSeedMarks,
    parseRoster,
    parseConflictRules,
    validateTeamSpec,
    generateTeams,
    csvSafeCell,
    formatTeamsPlainText,
    formatTeamsCsv
  };

  root.TeamCore = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
