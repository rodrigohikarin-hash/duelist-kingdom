import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headToHead, historyPlayerKey } from '../lib/head-to-head.mjs';
const event = (id, date, result, reverse = false, extra = {}) => ({
  id,
  date,
  name: 'Copa ' + id,
  game: 'pokemon',
  players: [
    { id: 'a', name: 'Ana', rankingId: ' A-1 ' },
    { id: 'b', name: 'Bruno', rankingId: 'B-1' },
  ],
  matches: [
    { round: 1, table: 1, a: reverse ? 'b' : 'a', b: reverse ? 'a' : 'b', result },
  ],
  ...extra,
});
test('Confrontos: todos os meses, lados invertidos, liderança e Top Cut', () => {
  const events = [
    event('jan', '2026-01-10', 'a'),
    event('fev', '2026-02-01', 'b', true),
    event('mar', '2026-03-01', 'b'),
    event('abr', '2026-04-01', 'draw'),
    event('cut', '2026-04-02', 'a', false, {
      matches: [
        {
          round: 6,
          table: 1,
          phase: 'cut',
          a: 'a',
          b: 'b',
          result: 'a',
          gamesA: 2,
          gamesB: 1,
          gameDraws: 0,
        },
      ],
    }),
  ];
  const result = headToHead(events, { game: 'pokemon', player: 'a-1', opponent: 'B-1' });
  assert.deepEqual(result.summary, {
    total: 5,
    wins: 3,
    losses: 1,
    draws: 1,
    doubleLosses: 0,
    leader: 'player',
  });
  assert.equal(result.players.length, 2);
  assert.equal(result.matches[0].phase, 'cut');
  assert.equal(result.matches[0].gamesFor, 2);
  assert.equal(result.opponents[0].total, 5);
  const reverse = headToHead(events, { game: 'pokemon', player: 'B-1', opponent: 'A-1' });
  assert.equal(reverse.summary.wins, 1);
  assert.equal(reverse.summary.losses, 3);
  assert.equal(reverse.summary.leader, 'opponent');
  assert.equal(reverse.matches[0].gamesFor, 1);
});
test('Confrontos: pendências, bye, mesas vazias e outros jogos não contam; derrota dupla não é empate', () => {
  const source = event('yugi', '2026-01-01', 'double', false, { game: 'yugioh' });
  source.matches.push(
    { round: 2, table: 1, a: 'a', b: null, result: 'bye' },
    { round: 3, table: 1, a: 'a', b: 'b', result: '' },
    { round: 4, table: 1, a: null, b: null, result: 'void' },
    { round: 5, table: 1, a: 'a', b: 'b', result: 'a', inProgress: true },
  );
  const data = headToHead([source, event('pokemon', '2026-01-01', 'a')], {
    player: 'A-1',
    opponent: 'B-1',
  });
  assert.deepEqual(data.summary, {
    total: 1,
    wins: 0,
    losses: 0,
    draws: 0,
    doubleLosses: 1,
    leader: 'tied',
  });
});
test('Identidades: homônimos e jogadores sem ID ficam separados; mesmo ID reúne nomes alterados', () => {
  const a = event('a', '2026-01-01', 'a'),
    b = event('b', '2026-02-01', 'b');
  for (const e of [a, b])
    for (const p of e.players) {
      p.name = 'Mesmo nome';
      delete p.rankingId;
    }
  const data = headToHead([a, b], { game: 'pokemon' });
  assert.equal(data.players.length, 4);
  const who = historyPlayerKey(a, a.players[0]);
  assert.equal(headToHead([a, b], { game: 'pokemon', player: who }).summary.total, 1);
  const newer = event('new', '2026-03-01', 'a');
  newer.players[0].name = 'Ana atualizada';
  assert.equal(
    headToHead([event('old', '2026-01-01', 'a'), newer], {
      game: 'pokemon',
      player: 'A-1',
    }).player.name,
    'Ana atualizada',
  );
});
test('Confrontos: correções e repetição do mesmo ID não duplicam; paginação e validação', () => {
  const original = event('same', '2026-01-01', 'a'),
    corrected = event('same', '2026-01-01', 'b');
  const data = headToHead([original, corrected], {
    game: 'pokemon',
    player: 'A-1',
    opponent: 'B-1',
  });
  assert.equal(data.summary.total, 1);
  assert.equal(data.summary.losses, 1);
  const many = Array.from({ length: 31 }, (_, i) =>
    event('e' + i, '2026-01-' + String(i + 1).padStart(2, '0'), 'a'),
  );
  const paged = headToHead(many, {
    game: 'pokemon',
    player: 'A-1',
    page: 2,
    pageSize: 25,
  });
  assert.equal(paged.total, 31);
  assert.equal(paged.matches.length, 6);
  assert.equal(paged.pages, 2);
  assert.equal(headToHead(many, { game: 'pokemon', player: 'A-1', page: 999 }).page, 2);
  assert.throws(() =>
    headToHead(many, { game: 'pokemon', player: 'A-1', opponent: 'A-1' }),
  );
  assert.throws(() => headToHead(many, { game: 'invalid' }));
  assert.throws(() => headToHead(many, { game: 'pokemon', player: 'missing' }));
  assert.throws(() => headToHead(many, { game: 'pokemon', pageSize: 101 }));
});
