import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const TeamCore = createRequire(import.meta.url)('../team-core.js');

test('parseRoster extracts seeded captains (*, ★, prefix, suffix, or both) and matches conflict rules', () => {
  const members = TeamCore.parseRoster('*Alice\n\nBob ★\nCharlie\n☆ Diana\nEve *\n*陳志明*\n**林雅婷★');
  assert.equal(members.length, 7);
  assert.deepEqual(members.map(m => [m.name, m.isSeed]), [
    ['Alice', true],
    ['Bob', true],
    ['Charlie', false],
    ['Diana', true],
    ['Eve', true],
    ['陳志明', true],
    ['林雅婷', true]
  ]);
  const rules = TeamCore.parseConflictRules('陳志明, *林雅婷*', members);
  assert.equal(rules.ok, true);
  assert.deepEqual(rules.pairs, [[5, 6]]);
});

test('bidirectional local swap solves asymmetric single-seed vs multiple-regular conflicts 100% of the time', () => {
  const roster = ['*Cap', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9'].join('\n');
  const conflicts = ['Cap, R1', 'Cap, R2', 'Cap, R3', 'Cap, R4', 'Cap, R5'].join('\n');
  const v = TeamCore.validateTeamSpec({
    rosterText: roster,
    mode: 'byTeams',
    targetNumber: '2',
    conflictText: conflicts
  });
  assert.equal(v.ok, true);
  const next = TeamCore.createCryptoPrng();
  for (let i = 0; i < 100; i++) {
    const res = TeamCore.generateTeams(v.spec, next);
    assert.equal(res.unresolvedConflicts, 0, `Run ${i} failed to separate *Cap from R1..R5`);
  }
});

test('balanced team split guarantees team sizes differ by at most 1 and distributes seeded captains evenly', () => {
  const roster = ['*Cap1', '*Cap2', '*Cap3', '*Cap4', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'].join('\n');
  const v = TeamCore.validateTeamSpec({ rosterText: roster, mode: 'byTeams', targetNumber: '3' });
  assert.equal(v.ok, true);
  const next = TeamCore.createCryptoPrng();

  for (let round = 0; round < 30; round++) {
    const { teams } = TeamCore.generateTeams(v.spec, next);
    assert.equal(teams.length, 3);
    const sizes = teams.map(t => t.length);
    assert.equal(Math.max(...sizes) - Math.min(...sizes) <= 1, true);
    assert.equal(sizes.reduce((a, b) => a + b, 0), 11);

    const seedCounts = teams.map(t => t.filter(m => m.isSeed).length);
    assert.equal(Math.max(...seedCounts) - Math.min(...seedCounts) <= 1, true, 'Seeds must be balanced across teams');
  }
});

test('bySize mode balances remainders cleanly so 10 people by size 3 forms 4 teams of 3,3,2,2 instead of stranded 1', () => {
  const roster = Array.from({ length: 10 }, (_, i) => 'Member' + (i + 1)).join('\n');
  const v = TeamCore.validateTeamSpec({ rosterText: roster, mode: 'bySize', targetNumber: '3', balanceRemainder: true });
  assert.equal(v.ok, true);
  assert.equal(v.spec.teamCount, 4);
  const { teams } = TeamCore.generateTeams(v.spec, TeamCore.createCryptoPrng());
  const sortedSizes = teams.map(t => t.length).sort((a, b) => b - a);
  assert.deepEqual(sortedSizes, [3, 3, 2, 2]);
});

test('conflict solver separates incompatible pairs when feasible and degrades gracefully without hanging when impossible', () => {
  const roster = 'A\nB\nC\nD\nE\nF';
  const feasible = TeamCore.validateTeamSpec({
    rosterText: roster,
    mode: 'byTeams',
    targetNumber: '2',
    conflictText: 'A, B\nC, D'
  });
  assert.equal(feasible.ok, true);
  const res1 = TeamCore.generateTeams(feasible.spec, TeamCore.createCryptoPrng());
  assert.equal(res1.unresolvedConflicts, 0);
  for (const group of res1.teams) {
    const names = group.map(m => m.name);
    assert.equal(names.includes('A') && names.includes('B'), false);
    assert.equal(names.includes('C') && names.includes('D'), false);
  }

  // Pigeonhole impossible: A, B, C mutually incompatible into 2 teams -> minimum 1 violation, must finish fast
  const impossible = TeamCore.validateTeamSpec({
    rosterText: roster,
    mode: 'byTeams',
    targetNumber: '2',
    conflictText: 'A, B, C'
  });
  assert.equal(impossible.ok, true);
  const res2 = TeamCore.generateTeams(impossible.spec, TeamCore.createCryptoPrng());
  assert.equal(res2.unresolvedConflicts >= 1, true);
  assert.equal(res2.teams.flat().length, 6);
});

test('CSV export includes UTF-8 BOM, CRLF, and spreadsheet formula injection guard (R190)', () => {
  const teams = [[{ name: '=EVIL()', isSeed: true }, { name: 'Bob', isSeed: false }]];
  const csv = TeamCore.formatTeamsCsv(teams);
  assert.ok(csv.startsWith('\uFEFFTeam,Order,Name,Seed\r\n'));
  assert.ok(csv.includes("1,1,'=EVIL(),★\r\n"));
});
