import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, swissStandings, nextSwissRound } from '../lib/swiss-core.mjs';
import { validateEvent } from '../lib/ranking.mjs';
import { recommendedCut, swissComplete, CUT_RULES } from '../lib/top-cut.mjs';
import { resolveFinalTies } from '../lib/final-ties.mjs';
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);
const fixture = () => ({
  id: 'metrics',
  name: 'Métricas',
  location: 'Loja',
  game: 'magic',
  format: 'Standard',
  date: '2026-12-10',
  time: '14:00',
  status: 'live',
  capacity: 8,
  rounds: 3,
  roundMinutes: 50,
  rulesReference: 'Regulamento individual de teste',
  players: Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'Pessoa ' + i })),
  matches: [
    {
      round: 1,
      table: 1,
      a: 'p0',
      b: 'p1',
      result: 'a',
      gamesA: 2,
      gamesB: 1,
      gameDraws: 0,
    },
    {
      round: 1,
      table: 2,
      a: 'p2',
      b: 'p3',
      result: 'draw',
      gamesA: 0,
      gamesB: 0,
      gameDraws: 3,
    },
    {
      round: 1,
      table: 3,
      a: 'p4',
      b: 'p5',
      result: 'b',
      gamesA: 0,
      gamesB: 2,
      gameDraws: 0,
    },
    {
      round: 1,
      table: 4,
      a: 'p6',
      b: 'p7',
      result: 'a',
      gamesA: 2,
      gamesB: 0,
      gameDraws: 1,
    },
  ],
});
test('Oito jogos; Magic calcula OMW/GWP/OGW e valida placares, tempos e regulamento', () => {
  assert.equal(Object.keys(GAMES).length, 8);
  assert.equal(Object.keys(CUT_RULES).length, 8);
  for (const game of Object.keys(GAMES)) assert.ok(CUT_RULES[game]);
  const e = fixture();
  validateEvent(e);
  const rows = swissStandings(e),
    a = rows.find((p) => p.id === 'p0'),
    b = rows.find((p) => p.id === 'p1');
  approx(a.omw, 0.33);
  approx(a.gw, 2 / 3);
  approx(a.ogw, 1 / 3);
  approx(b.gw, 1 / 3);
  for (const patch of [
    { rulesReference: '' },
    { roundMinutes: 30 },
    { players: e.players.slice(0, 4) },
  ])
    assert.throws(() => validateEvent({ ...e, ...patch }));
  const bad = structuredClone(e);
  bad.matches[0].gamesA = 0;
  assert.throws(() => validateEvent(bad));
  assert.equal(recommendedCut('magic', 8), null);
  assert.deepEqual(recommendedCut('magic', 32), { rounds: 5, size: 8 });
});
test('Riftbound aplica a convenção anunciada e homologa posições sem mudar partidas', () => {
  const e = {
    ...fixture(),
    game: 'riftbound',
    format: 'Standard Constructed',
    percentageModel: 'wins',
  };
  validateEvent(e);
  approx(swissStandings(e).find((p) => p.id === 'p0').omw, 0);
  approx(
    swissStandings({ ...e, percentageModel: 'points33' }).find((p) => p.id === 'p0').omw,
    0.33,
  );
  assert.throws(() => validateEvent({ ...e, percentageModel: undefined }));
  assert.equal(recommendedCut('riftbound', 32), null);
  const tied = {
    ...e,
    rounds: 1,
    players: e.players.slice(0, 4),
    matches: e.matches
      .slice(0, 2)
      .map((m) => ({ ...m, result: 'draw', gamesA: 1, gamesB: 1, gameDraws: 0 })),
  };
  const before = JSON.stringify(tied.matches);
  const resolution = resolveFinalTies(tied, {
    randomInt: () => 0,
    now: () => '2026-12-10T12:00:00Z',
  });
  assert.equal(new Set(resolution.tieOrder).size, 4);
  assert.equal(JSON.stringify(tied.matches), before);
  const saved = { ...tied, ...resolution };
  assert.ok(swissStandings(saved).every((p) => !p.tied));
  assert.throws(() => resolveFinalTies(saved));
});
test('Gundam usa MW sem byes, OMW e encerramento anunciado com único invicto', () => {
  const e = {
    ...fixture(),
    game: 'gundam',
    format: 'Construído',
    roundMinutes: 30,
    stopAtUndefeated: true,
    players: fixture().players.slice(0, 4),
    matches: [
      { round: 1, table: 1, a: 'p0', b: 'p1', result: 'a' },
      { round: 1, table: 2, a: 'p2', b: 'p3', result: 'a' },
      { round: 2, table: 1, a: 'p0', b: 'p2', result: 'a' },
      { round: 2, table: 2, a: 'p1', b: 'p3', result: 'a' },
    ],
  };
  validateEvent(e);
  assert.equal(swissComplete(e), true);
  assert.throws(() => nextSwissRound(e), /invicto/);
  assert.equal(swissComplete({ ...e, stopAtUndefeated: false }), false);
  const leader = swissStandings(e)[0];
  approx(leader.mw, 1);
  approx(leader.omw, 0.5);
  const bye = {
    ...e,
    players: e.players.slice(0, 3),
    matches: [
      { round: 1, table: 1, a: 'p0', b: null, result: 'bye' },
      { round: 1, table: 2, a: 'p1', b: 'p2', result: 'a' },
    ],
  };
  approx(swissStandings(bye).find((p) => p.id === 'p0').mw, 0.33);
  assert.deepEqual(recommendedCut('gundam', 32), { rounds: 5, size: 4 });
});
