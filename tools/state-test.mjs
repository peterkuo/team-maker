// State-machine & roster conservation invariants for team-maker (Silent-on-Pass)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const TeamCore = createRequire(import.meta.url)('../team-core.js');

function main() {
  const next = TeamCore.createCryptoPrng();

  // 1. Validation state transitions
  assert.equal(TeamCore.validateTeamSpec({ rosterText: 'Solo', mode: 'byTeams', targetNumber: '2' }).code, 'ERR_MIN_TWO_MEMBERS');
  assert.equal(TeamCore.validateTeamSpec({ rosterText: 'A\nB\nC', mode: 'byTeams', targetNumber: '4' }).code, 'ERR_TEAM_COUNT_RANGE');
  assert.equal(TeamCore.validateTeamSpec({ rosterText: 'A\nB\nC', mode: 'byTeams', targetNumber: '1' }).code, 'ERR_TEAM_COUNT_RANGE');
  assert.equal(TeamCore.validateTeamSpec({ rosterText: 'A\nB\nC', mode: 'bySize', targetNumber: '2' }).ok, true);

  // 2. 60-round random roster & seed conservation invariant walk
  for (let r = 0; r < 60; r++) {
    const n = 2 + TeamCore.randomBelowInt(79, next); // 2..80 members
    const lines = [];
    for (let i = 0; i < n; i++) {
      const seed = TeamCore.randomBelowInt(4, next) === 0 ? '*' : '';
      lines.push(`${seed}Person_${i}`);
    }
    const mode = r % 2 === 0 ? 'byTeams' : 'bySize';
    const target = mode === 'byTeams'
      ? 2 + TeamCore.randomBelowInt(Math.max(1, Math.min(12, n) - 1), next)
      : 1 + TeamCore.randomBelowInt(Math.min(10, n), next);

    const v = TeamCore.validateTeamSpec({
      rosterText: lines.join('\n'),
      mode,
      targetNumber: String(target)
    });
    assert.equal(v.ok, true);
    const { teams } = TeamCore.generateTeams(v.spec, next);

    // Every member appears exactly once, sizes differ by <= 1, seeds differ by <= 1
    const flat = teams.flat();
    assert.equal(flat.length, n);
    assert.equal(new Set(flat.map(m => m.id)).size, n);
    const sizes = teams.map(t => t.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
    const seeds = teams.map(t => t.filter(m => m.isSeed).length);
    assert.ok(Math.max(...seeds) - Math.min(...seeds) <= 1);
  }

  console.log('PASS state-test: validation transitions & 60 roster/seed conservation invariants green');
}

main();
