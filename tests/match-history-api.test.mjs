import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { getMatchHistory } from '../lib/match-history-service.js';
test('Histórico API: exige conta, isola loja e valida filtros', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(
    'CREATE TABLE store_members(store TEXT,user TEXT,role TEXT); CREATE TABLE tournaments(owner_id TEXT,id TEXT,event_date TEXT,data TEXT);',
  );
  sqlite.prepare('INSERT INTO store_members VALUES(?,?,?)').run('loja', 'owner', 'owner');
  const event = {
    id: 'copa',
    date: '2026-11-01',
    name: 'Copa',
    game: 'pokemon',
    players: [
      { id: '1', name: 'Ana', rankingId: 'A' },
      { id: '2', name: 'Bruno', rankingId: 'B' },
    ],
    matches: [{ round: 1, table: 1, a: '1', b: '2', result: 'a' }],
  };
  sqlite
    .prepare('INSERT INTO tournaments VALUES(?,?,?,?)')
    .run('loja', event.id, event.date, JSON.stringify(event));
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async all() {
              return { results: sqlite.prepare(sql).all(...args) };
            },
            async first() {
              return sqlite.prepare(sql).get(...args);
            },
          };
        },
      };
    },
  };
  const req = (user = 'owner', query = 'store=loja&game=pokemon&player=A&opponent=B') =>
    new Request('https://avalon.test/api/match-history?' + query, {
      headers: user ? { 'oai-authenticated-user-id': user } : {},
    });
  assert.equal((await getMatchHistory(db, req(''))).status, 401);
  assert.equal((await getMatchHistory(db, req('stranger'))).status, 403);
  const result = await getMatchHistory(db, req());
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal((await result.json()).summary.wins, 1);
  assert.equal(
    (await (await getMatchHistory(db, req('owner', 'game=pokemon'))).json()).total,
    0,
  );
  for (const query of [
    'store=loja&game=bad',
    'store=loja&page=0',
    'store=loja&pageSize=101',
    'store=loja&game=pokemon&player=A&opponent=A',
  ])
    assert.equal((await getMatchHistory(db, req('owner', query))).status, 400);
  sqlite.close();
});
